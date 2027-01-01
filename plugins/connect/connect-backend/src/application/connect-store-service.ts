import { createHash, hkdfSync } from 'node:crypto';
import { encryptSecretEnvelope, decryptSecretEnvelope } from './envelope-crypto.js';
// Core-side persistence service and internal HTTP endpoints (/internal/connect/v1/*) (SF-5 T007, D-7).
// Mounted ONLY on fasrun-core-svc; persists opaque ciphertext envelopes and never sees plaintext or master keys.
import type { AuditService, DataRefService, EventsService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import {
  CONNECT_EVENT_TOPICS,
  type ExecuteWritebackRequest,
  type ExecuteWritebackResult,
  type InternalCreateIntegrationRequest,
  type InternalInboxSubmitRequest,
  type InternalInboxSubmitResult,
  type MediaAttachmentDataRef,
  type NormalizedConnectDomainEvent,
  type ReconcileRepositoryRequest,
  type ReconcileRepositoryResult,
  type ReconciliationRunStatus,
  type WritebackActionKind,
} from '@fasrun/plugin-connect-common';
import type { ConnectIntegrationService, ConnectWritebackService } from '@fasrun/plugin-connect-node';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { ConnectInboxRepository } from '../infrastructure/connect-inbox-repository.js';
import type { ConnectStoreRepository } from '../infrastructure/connect-store-repository.js';
import type { ConnectWritebackRepository } from '../infrastructure/connect-writeback-repository.js';
import type { ModelCallRepository } from '../infrastructure/model-call-repository.js';
import { CONNECT_INTERNAL_TOKEN_HEADER, verifyInternalToken } from './internal-auth.js';
import { persistRichMediaAttachments } from './rich-media-isolation.js';

export function createConnectIntegrationService(options: {
  readonly repository: ConnectStoreRepository;
  readonly audit: AuditService;
  readonly clock?: () => Date;
}): ConnectIntegrationService {
  const clock = options.clock ?? (() => new Date());

  return {
    getIntegration(orgId, integrationId) {
      return options.repository.findIntegrationById(orgId, integrationId);
    },

    listIntegrations(orgId) {
      return options.repository.listIntegrations(orgId);
    },

    async disableIntegration(input) {
      const disabled = await options.repository.disableIntegration(input.orgId, input.integrationId, clock());
      if (!disabled) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `External integration "${input.integrationId}" not found`, {
          integrationId: input.integrationId,
          problemCode: 'connect.integration_not_found',
        });
      }
      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'connect.integration_disabled',
        { integrationId: disabled.id, provider: disabled.provider, name: disabled.name },
      );
      return disabled;
    },
  };
}

function readInternalHeader(request: FastifyRequest): string | undefined {
  const value = request.headers[CONNECT_INTERNAL_TOKEN_HEADER];
  return Array.isArray(value) ? value[0] : value;
}

const INTERNAL_ROUTE_AUTH_CONFIG = {
  fasrunAuth: {
    // Internal token verification runs explicitly inside each handler (timingSafeEqual); never exposed to public internet.
    permission: 'public',
    risk: { readOnly: false, destructive: false, idempotent: false },
    summary: 'Internal core-store connect persistence endpoint protected by X-Fasrun-Internal-Token',
  },
} as const;

/** Registers `/internal/connect/v1/*` routes on fasrun-core-svc's Fastify instance (D-7, D-8, D-9). */
export function registerConnectStoreInternalRoutes(
  server: FastifyInstance,
  options: {
    readonly repository: ConnectStoreRepository;
    isOrganizationActive?: (orgId: string) => Promise<boolean>;
    onPullRequest?: (body: InternalInboxSubmitRequest) => Promise<void>;
    onIssue?: (
      body: InternalInboxSubmitRequest,
      discussionId: string,
    ) => Promise<NonNullable<InternalInboxSubmitResult['intake']>>;
    readonly inboxRepository?: ConnectInboxRepository;
    readonly writebackRepository?: ConnectWritebackRepository;
    readonly modelCallRepository?: ModelCallRepository;
    readonly dataRef?: DataRefService;
    readonly events?: EventsService;
    readonly audit: AuditService;
    installReplay?: (fn: (orgId: string, id: string) => Promise<boolean>) => void;
    readonly internalToken: string;
    readonly clock?: () => Date;
  },
): void {
  const clock = options.clock ?? (() => new Date());

  server.post('/internal/connect/v1/integrations', { config: INTERNAL_ROUTE_AUTH_CONFIG }, async (request, reply) => {
    verifyInternalToken(options.internalToken, readInternalHeader(request));
    const body = request.body as InternalCreateIntegrationRequest;
    if (body.config?.kind === 'plugin_secret') throw new FasrunError(ErrorCodes.FORBIDDEN, '请通过插件凭据接口登记');
    const created = await options.repository.createIntegrationWithEnvelopes({
      orgId: body.orgId,
      provider: body.provider,
      name: body.name,
      scope: body.scope,
      config: body.config,
      healthStatus: body.healthStatus,
      envelopes: body.envelopes,
      createdBy: body.actorId,
    });
    await options.audit.record(
      { orgId: body.orgId, actorId: body.actorId, requestId: request.id },
      'connect.integration_registered',
      {
        integrationId: created.id,
        provider: created.provider,
        name: created.name,
        scope: created.scope,
        secretKinds: body.envelopes.map((e) => e.secretKind),
        keyFingerprint: created.keyFingerprint,
      },
    );
    return reply.status(201).send(created);
  });

  server.get('/internal/connect/v1/integrations', { config: INTERNAL_ROUTE_AUTH_CONFIG }, async (request, reply) => {
    verifyInternalToken(options.internalToken, readInternalHeader(request));
    const query = request.query as { orgId?: string };
    if (!query.orgId) {
      throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'Query parameter orgId is required', {
        problemCode: 'connect.org_id_required',
      });
    }
    const items = await options.repository.listIntegrations(query.orgId);
    return reply.send({ items });
  });

  server.get(
    '/internal/connect/v1/integrations/:id',
    { config: INTERNAL_ROUTE_AUTH_CONFIG },
    async (request, reply) => {
      verifyInternalToken(options.internalToken, readInternalHeader(request));
      const params = request.params as { id: string };
      const query = request.query as { orgId?: string };
      if (!query.orgId) {
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'Query parameter orgId is required', {
          problemCode: 'connect.org_id_required',
        });
      }
      const item = await options.repository.findIntegrationById(query.orgId, params.id);
      if (
        item?.provider === 'feishu' &&
        options.isOrganizationActive &&
        !(await options.isOrganizationActive(query.orgId))
      )
        return reply.code(403).send({ error: '组织已停用' });
      if (!item) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `External integration "${params.id}" not found`, {
          integrationId: params.id,
          problemCode: 'connect.integration_not_found',
        });
      }
      return reply.send(item);
    },
  );

  server.post(
    '/internal/connect/v1/integrations/:id/disable',
    { config: INTERNAL_ROUTE_AUTH_CONFIG },
    async (request, reply) => {
      verifyInternalToken(options.internalToken, readInternalHeader(request));
      const params = request.params as { id: string };
      const body = request.body as { orgId?: string; actorId?: string };
      if (!body.orgId || !body.actorId) {
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'orgId and actorId are required', {
          problemCode: 'connect.validation_failed',
        });
      }
      const disabled = await options.repository.disableIntegration(body.orgId, params.id, clock());
      if (!disabled) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `External integration "${params.id}" not found`, {
          integrationId: params.id,
          problemCode: 'connect.integration_not_found',
        });
      }
      await options.audit.record(
        { orgId: body.orgId, actorId: body.actorId, requestId: request.id },
        'connect.integration_disabled',
        { integrationId: disabled.id, provider: disabled.provider, name: disabled.name },
      );
      return reply.send(disabled);
    },
  );

  server.get(
    '/internal/connect/v1/integrations/:id/envelopes',
    { config: INTERNAL_ROUTE_AUTH_CONFIG },
    async (request, reply) => {
      verifyInternalToken(options.internalToken, readInternalHeader(request));
      const params = request.params as { id: string };
      const query = request.query as { orgId?: string };
      if (!query.orgId) {
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'Query parameter orgId is required', {
          problemCode: 'connect.org_id_required',
        });
      }
      const envelopes = await options.repository.listEnvelopes(query.orgId, params.id);
      return reply.send({ envelopes });
    },
  );

  server.post(
    '/internal/connect/v1/inbox/release-feishu',
    { config: INTERNAL_ROUTE_AUTH_CONFIG },
    async (request, reply) => {
      verifyInternalToken(options.internalToken, readInternalHeader(request));
      const { orgId, integrationId, inboxId } = request.body as {
        orgId: string;
        integrationId: string;
        inboxId: string;
      };
      if (!orgId || !integrationId || !inboxId || !options.inboxRepository) return reply.code(400).send();
      await options.inboxRepository.releaseFeishuClaim(orgId, integrationId, inboxId);
      return { ok: true };
    },
  );

  // Atomic webhook inbox deduplication, untrusted data-ref persistence, and domain event dispatch (D-8, R-connect-002).
  // A failed delivery must survive a restart. Keep its encrypted retry input separate from the public summary.
  const replayKey = (org: string, id: string) => ({
    activeKeyId: 'inbox',
    keys: new Map([['inbox', Buffer.from(hkdfSync('sha256', options.internalToken, org, 'connect.inbox:' + id, 32))]]),
  });
  options.installReplay?.(async (org, id) => {
    const inbox = options.inboxRepository;
    const row = await inbox?.claimFailed?.(org, id);
    if (!row) return false;
    try {
      const integration = await options.repository.findIntegrationById(org, row.integrationId);
      if (
        !integration ||
        integration.disabledAt ||
        integration.orgId !== org ||
        (options.isOrganizationActive && !(await options.isOrganizationActive(org)))
      )
        throw Error();
      const body = JSON.parse(
        decryptSecretEnvelope(
          replayKey(org, id),
          row.payloadSummary.replayEnvelope as Parameters<typeof decryptSecretEnvelope>[1],
        ),
      ) as InternalInboxSubmitRequest;
      if (
        body.orgId !== org ||
        body.integrationId !== row.integrationId ||
        body.deliveryId !== row.deliveryId ||
        body.provider !== row.provider
      )
        throw Error();
      await ingest(body, id);
      return true;
    } catch {
      await inbox?.markFailed?.(org, id);
      throw new FasrunError(ErrorCodes.UPSTREAM_UNAVAILABLE, '入站事件重放失败');
    }
  });
  server.post('/internal/connect/v1/inbox', { config: INTERNAL_ROUTE_AUTH_CONFIG }, async (request, reply) => {
    verifyInternalToken(options.internalToken, readInternalHeader(request));
    return reply.send(await ingest(request.body as InternalInboxSubmitRequest));
  });
  async function ingest(body: InternalInboxSubmitRequest, claimed?: string): Promise<InternalInboxSubmitResult> {
    if (!options.inboxRepository || !options.dataRef?.write || !options.events) {
      throw new FasrunError(
        ErrorCodes.SERVICE_NOT_IMPLEMENTED,
        'Connect inbox ingestion requires inboxRepository, dataRef.write, and events services',
        { problemCode: 'connect.inbox_not_configured' },
      );
    }
    // A delivery ID is only unique inside one integration. Keep retry URLs within the router parameter limit.
    const eventId = (topic: string) =>
      'evt:' +
      createHash('sha256')
        .update(JSON.stringify([body.orgId, body.integrationId, body.deliveryId, topic]))
        .digest('hex');
    const inboxRes = claimed
      ? { inserted: true as const, inboxId: claimed }
      : await options.inboxRepository.tryInsertInboxDelivery({
          orgId: body.orgId,
          integrationId: body.integrationId,
          provider: body.provider,
          deliveryId: body.deliveryId,
          eventType: body.eventType,
          payloadSummary: body.payloadSummary,
          createdBy: 'connect-gateway',
        });

    try {
      const signal =
        body.payloadSummary.proactiveSignal === true &&
        ((body.provider === 'github' &&
          ['workflow_run', 'check_run', 'dependabot_alert', 'code_scanning_alert'].includes(body.eventType)) ||
          (body.provider === 'custom' && body.eventType === 'alert'));
      const issue =
        body.workItem?.kind === 'issue' &&
        body.workItem.state === 'open' &&
        ((body.provider === 'github' &&
          ((body.eventType === 'issues' && ['opened', 'reopened', 'labeled', 'assigned'].includes(body.action ?? '')) ||
            (body.eventType === 'issue_comment' &&
              body.action === 'created' &&
              /(?:^|\s)@fasrun(?:-bot)?\b/i.test(body.message?.bodyText ?? '')))) ||
          (body.provider === 'jira' && ['jira:issue_created', 'jira:issue_updated'].includes(body.eventType)));
      if (!inboxRes.inserted) {
        const pending = inboxRes.pending;
        if (pending && (issue || signal) && options.onIssue) {
          const intake = await options.onIssue(body, pending.discussionId);
          if (intake !== 'pending')
            await options.inboxRepository.markInboxProcessed(body.orgId, pending.inboxId, clock(), {
              intake,
              discussionId: pending.discussionId,
            });
          return { inserted: false, duplicate: true, intake, eventsEmitted: 0 };
        }
        const duplicateResult: InternalInboxSubmitResult = {
          inserted: false,
          duplicate: true,
          eventsEmitted: 0,
        };
        return duplicateResult;
      }

      let workItemId: string | undefined;
      let discussionId: string | undefined;
      let messageId: string | undefined;
      let primaryBodyDataRef: string | undefined;
      let mediaAttachmentRefs: MediaAttachmentDataRef[] = [];
      let eventsEmitted = 0;

      // check_run contains only a branch/number stub. Refresh the linked PR below
      // without overwriting its author, title or body with placeholder fields.
      if (body.workItem && !(body.provider === 'github' && body.eventType === 'check_run')) {
        // Extract and isolate rich-media attachments (images/videos) into immutable `media_attachment` DataRefs (R-connect-009.S1).
        const isolatedBody = await persistRichMediaAttachments({
          orgId: body.orgId,
          provider: body.provider,
          eventType: body.eventType,
          text: body.workItem.bodyText,
          explicitAttachments: body.workItem.mediaAttachments,
          dataRefService: options.dataRef,
          createdBy: 'connect-gateway',
        });
        mediaAttachmentRefs = [...isolatedBody.mediaAttachmentRefs];

        // Every external issue/PR body is stored strictly as an untrusted data reference (R-connect-002.S2).
        const storedBody = await options.dataRef.write({
          orgId: body.orgId,
          plugin: 'connect',
          kind: `${body.workItem.kind}_body`,
          content: isolatedBody.sanitizedText,
          labels: {
            trust: 'untrusted',
            source: `${body.provider}:webhook:${body.eventType}`,
            excluded: false,
          },
          createdBy: 'connect-gateway',
        });
        primaryBodyDataRef = storedBody.ref;

        const upsertedItem = await options.inboxRepository.upsertWorkItem({
          orgId: body.orgId,
          integrationId: body.integrationId,
          provider: body.provider,
          repo: body.workItem.repo,
          externalId: body.workItem.externalId,
          externalNumber: body.workItem.externalNumber,
          kind: body.workItem.kind,
          title: body.workItem.title,
          bodyDataRef: storedBody.ref,
          authorExternalId: body.workItem.authorExternalId,
          state: body.workItem.state,
          ...(body.provider === 'jira' || body.provider === 'github'
            ? {
                metadata: {
                  ...(typeof body.payloadSummary.jiraStatus === 'string'
                    ? { jiraStatus: body.payloadSummary.jiraStatus.slice(0, 100) }
                    : {}),
                  ...(typeof body.payloadSummary.viewId === 'string'
                    ? { viewId: body.payloadSummary.viewId.slice(0, 256) }
                    : {}),
                },
              }
            : {}),
          assignees: body.workItem.assignees,
          labels: body.workItem.labels,
          headBranch: body.workItem.headBranch ?? null,
          baseBranch: body.workItem.baseBranch ?? null,
          createdBy: 'connect-gateway',
        });
        workItemId = upsertedItem.id;

        if (body.message) {
          const isolatedMsg = await persistRichMediaAttachments({
            orgId: body.orgId,
            provider: body.provider,
            eventType: body.eventType,
            text: body.message.bodyText,
            explicitAttachments: body.message.mediaAttachments,
            dataRefService: options.dataRef,
            createdBy: 'connect-gateway',
          });
          mediaAttachmentRefs = [...mediaAttachmentRefs, ...isolatedMsg.mediaAttachmentRefs];

          const storedMsg = await options.dataRef.write({
            orgId: body.orgId,
            plugin: 'connect',
            kind: `${body.message.messageKind}_body`,
            content: isolatedMsg.sanitizedText,
            labels: {
              trust: 'untrusted',
              source: `${body.provider}:webhook:${body.eventType}`,
              excluded: false,
            },
            createdBy: 'connect-gateway',
          });
          primaryBodyDataRef = storedMsg.ref;

          const upsertedDiscussion = await options.inboxRepository.upsertDiscussion({
            orgId: body.orgId,
            integrationId: body.integrationId,
            workItemId: upsertedItem.id,
            externalThreadId: body.message.externalThreadId,
            topic: body.message.topic,
            createdBy: 'connect-gateway',
          });
          discussionId = upsertedDiscussion.id;

          const upsertedMsg = await options.inboxRepository.upsertDiscussionMessage({
            orgId: body.orgId,
            discussionId: upsertedDiscussion.id,
            externalMessageId: body.message.externalMessageId,
            authorExternalId: body.message.authorExternalId,
            messageKind: body.message.messageKind,
            reviewState: body.message.reviewState ?? null,
            bodyDataRef: storedMsg.ref,
            createdBy: 'connect-gateway',
          });
          messageId = upsertedMsg.id;

          const topic =
            body.message.messageKind === 'review'
              ? CONNECT_EVENT_TOPICS.PR_REVIEW_SUBMITTED
              : CONNECT_EVENT_TOPICS.DISCUSSION_MESSAGE_CREATED;

          const domainEvent: NormalizedConnectDomainEvent = {
            orgId: body.orgId,
            integrationId: body.integrationId,
            provider: body.provider,
            deliveryId: body.deliveryId,
            eventType: body.eventType,
            ...(body.action ? { action: body.action } : {}),
            repo: upsertedItem.repo,
            workItemId: upsertedItem.id,
            externalNumber: upsertedItem.externalNumber,
            kind: upsertedItem.kind,
            authorExternalId: upsertedMsg.authorExternalId,
            assignees: upsertedItem.assignees,
            bodyDataRef: storedMsg.ref,
            ...(mediaAttachmentRefs.length > 0 ? { mediaAttachmentRefs } : {}),
            discussionId: upsertedDiscussion.id,
            messageId: upsertedMsg.id,
            reviewState: upsertedMsg.reviewState,
          };
          await options.events.publish(topic, domainEvent, {
            eventId: eventId(topic),
            orgId: body.orgId,
          });
          eventsEmitted += 1;
        } else {
          const domainEvent: NormalizedConnectDomainEvent = {
            orgId: body.orgId,
            integrationId: body.integrationId,
            provider: body.provider,
            deliveryId: body.deliveryId,
            eventType: body.eventType,
            ...(body.action ? { action: body.action } : {}),
            repo: upsertedItem.repo,
            workItemId: upsertedItem.id,
            externalNumber: upsertedItem.externalNumber,
            kind: upsertedItem.kind,
            authorExternalId: upsertedItem.authorExternalId,
            assignees: upsertedItem.assignees,
            bodyDataRef: storedBody.ref,
            ...(mediaAttachmentRefs.length > 0 ? { mediaAttachmentRefs } : {}),
          };
          await options.events.publish(CONNECT_EVENT_TOPICS.WORK_ITEM_UPSERTED, domainEvent, {
            eventId: eventId(CONNECT_EVENT_TOPICS.WORK_ITEM_UPSERTED),
            orgId: body.orgId,
          });
          eventsEmitted += 1;
        }
      }

      if (body.provider === 'github' && body.workItem?.kind === 'pull_request') await options.onPullRequest?.(body);
      let intake: InternalInboxSubmitResult['intake'];
      if (signal && options.onIssue) {
        if (!claimed)
          await options.inboxRepository.markInboxProcessed(body.orgId, inboxRes.inboxId, clock(), {
            intake: 'pending',
            discussionId: '',
          });
        intake = await options.onIssue(body, '');
      }
      if (issue && body.workItem && workItemId && options.onIssue) {
        discussionId = (
          await options.inboxRepository.upsertDiscussion({
            orgId: body.orgId,
            integrationId: body.integrationId,
            workItemId,
            externalThreadId: body.workItem.externalId,
            topic: body.workItem.title,
            createdBy: 'connect-gateway',
          })
        ).id;
        // A failed admission can be resumed without republishing the normalized discussion.
        if (!claimed)
          await options.inboxRepository.markInboxProcessed(body.orgId, inboxRes.inboxId, clock(), {
            discussionId,
            intake: 'pending',
          });
        intake = await options.onIssue(body, discussionId);
      }
      if (claimed || intake !== 'pending')
        await options.inboxRepository.markInboxProcessed(
          body.orgId,
          inboxRes.inboxId,
          clock(),
          intake ? { discussionId: discussionId ?? '', intake } : undefined,
        );

      const result: InternalInboxSubmitResult = {
        ...(intake ? { intake } : {}),
        inserted: true,
        duplicate: false,
        inboxId: inboxRes.inboxId,
        ...(workItemId ? { workItemId } : {}),
        ...(discussionId ? { discussionId } : {}),
        ...(messageId ? { messageId } : {}),
        ...(primaryBodyDataRef ? { bodyDataRef: primaryBodyDataRef } : {}),
        ...(mediaAttachmentRefs.length > 0 ? { mediaAttachmentRefs } : {}),
        eventsEmitted,
      };
      return result;
    } catch (error) {
      const id = inboxRes.inserted ? inboxRes.inboxId : inboxRes.pending?.inboxId;
      if (!claimed && id)
        await options.inboxRepository.markFailed?.(
          body.orgId,
          id,
          encryptSecretEnvelope(replayKey(body.orgId, id), 'app_secret', JSON.stringify(body)),
        );
      throw error;
    }
  }

  // Outbound writeback receipt persistence & lookup (D-9, R-connect-003).
  server.get(
    '/internal/connect/v1/writebacks/by-key',
    { config: INTERNAL_ROUTE_AUTH_CONFIG },
    async (request, reply) => {
      verifyInternalToken(options.internalToken, readInternalHeader(request));
      if (!options.writebackRepository) {
        throw new FasrunError(ErrorCodes.SERVICE_NOT_IMPLEMENTED, 'Writeback repository not configured');
      }
      const query = request.query as { orgId?: string; idempotencyKey?: string };
      if (!query.orgId || !query.idempotencyKey) {
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'orgId and idempotencyKey are required');
      }
      const receipt = await options.writebackRepository.findWritebackByIdempotencyKey(
        query.orgId,
        query.idempotencyKey,
      );
      if (!receipt) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, 'Writeback receipt not found', {
          problemCode: 'connect.writeback_not_found',
        });
      }
      return reply.send(receipt);
    },
  );

  server.post('/internal/connect/v1/writebacks', { config: INTERNAL_ROUTE_AUTH_CONFIG }, async (request, reply) => {
    verifyInternalToken(options.internalToken, readInternalHeader(request));
    if (!options.writebackRepository) {
      throw new FasrunError(ErrorCodes.SERVICE_NOT_IMPLEMENTED, 'Writeback repository not configured');
    }
    const body = request.body as {
      orgId: string;
      integrationId: string;
      idempotencyKey: string;
      actionKind: WritebackActionKind;
      repo: string;
      externalObjectId: string;
      externalNumber?: number | null;
      responseSummary: Record<string, unknown>;
      actorId: string;
    };
    const receipt = await options.writebackRepository.insertWritebackReceipt({
      orgId: body.orgId,
      integrationId: body.integrationId,
      idempotencyKey: body.idempotencyKey,
      actionKind: body.actionKind,
      repo: body.repo,
      externalObjectId: body.externalObjectId,
      externalNumber: body.externalNumber ?? null,
      responseSummary: body.responseSummary,
      createdBy: body.actorId,
    });
    await options.audit.record(
      { orgId: body.orgId, actorId: body.actorId, requestId: request.id },
      'connect.writeback_recorded',
      {
        receiptId: receipt.id,
        integrationId: receipt.integrationId,
        idempotencyKey: receipt.idempotencyKey,
        actionKind: receipt.actionKind,
        repo: receipt.repo,
        externalObjectId: receipt.externalObjectId,
      },
    );
    return reply.status(201).send(receipt);
  });

  // Reconciliation cursor lookup & update (D-9, R-connect-004).
  server.get(
    '/internal/connect/v1/reconciliation/cursor',
    { config: INTERNAL_ROUTE_AUTH_CONFIG },
    async (request, reply) => {
      verifyInternalToken(options.internalToken, readInternalHeader(request));
      if (!options.writebackRepository) {
        throw new FasrunError(ErrorCodes.SERVICE_NOT_IMPLEMENTED, 'Writeback repository not configured');
      }
      const query = request.query as { orgId?: string; integrationId?: string; repo?: string };
      if (!query.orgId || !query.integrationId || !query.repo) {
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'orgId, integrationId, and repo are required');
      }
      const cursor = await options.writebackRepository.getReconciliationCursor(
        query.orgId,
        query.integrationId,
        query.repo,
      );
      if (!cursor) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, 'Reconciliation cursor not found', {
          problemCode: 'connect.cursor_not_found',
        });
      }
      return reply.send(cursor);
    },
  );

  server.put(
    '/internal/connect/v1/reconciliation/cursor',
    { config: INTERNAL_ROUTE_AUTH_CONFIG },
    async (request, reply) => {
      verifyInternalToken(options.internalToken, readInternalHeader(request));
      if (!options.writebackRepository) {
        throw new FasrunError(ErrorCodes.SERVICE_NOT_IMPLEMENTED, 'Writeback repository not configured');
      }
      const body = request.body as {
        orgId: string;
        integrationId: string;
        repo: string;
        lastSyncedAt: string;
        lastRunStatus: ReconciliationRunStatus;
        lastRunEventsEmitted: number;
        actorId?: string;
      };
      const updated = await options.writebackRepository.upsertReconciliationCursor({
        orgId: body.orgId,
        integrationId: body.integrationId,
        repo: body.repo,
        lastSyncedAt: new Date(body.lastSyncedAt),
        lastRunStatus: body.lastRunStatus,
        lastRunEventsEmitted: body.lastRunEventsEmitted,
        createdBy: body.actorId ?? 'connect-reconciler',
      });
      return reply.send(updated);
    },
  );

  // Model call record persistence routes for fasrun-connect-svc TokenHub adapter (SF-6 T006, D-7).
  server.post('/internal/connect/v1/model-calls', { config: INTERNAL_ROUTE_AUTH_CONFIG }, async (request, reply) => {
    verifyInternalToken(options.internalToken, readInternalHeader(request));
    if (!options.modelCallRepository) {
      throw new FasrunError(ErrorCodes.SERVICE_NOT_IMPLEMENTED, 'Model call repository not configured');
    }
    const body = request.body as {
      orgId: string;
      workId: string;
      executionRunId: string;
      provider: string;
      model: string;
      scopedKeyId: string | null;
      status: 'active' | 'rejected';
      actorId: string;
    };
    const created = await options.modelCallRepository.createRecord({
      orgId: body.orgId,
      workId: body.workId,
      executionRunId: body.executionRunId,
      provider: body.provider,
      model: body.model,
      scopedKeyId: body.scopedKeyId,
      status: body.status,
      createdBy: body.actorId,
      now: clock(),
    });
    return reply.status(201).send(created);
  });

  server.patch(
    '/internal/connect/v1/model-calls/:id/finalize',
    { config: INTERNAL_ROUTE_AUTH_CONFIG },
    async (request, reply) => {
      verifyInternalToken(options.internalToken, readInternalHeader(request));
      if (!options.modelCallRepository) {
        throw new FasrunError(ErrorCodes.SERVICE_NOT_IMPLEMENTED, 'Model call repository not configured');
      }
      const params = request.params as { id: string };
      const body = request.body as {
        orgId: string;
        status: 'completed' | 'revoked';
        revokedAt: string;
        promptTokens: number;
        completionTokens: number;
        estimatedCostCents: number;
      };
      const updated = await options.modelCallRepository.finalizeRecord({
        orgId: body.orgId,
        recordId: params.id,
        status: body.status,
        revokedAt: new Date(body.revokedAt),
        promptTokens: body.promptTokens,
        completionTokens: body.completionTokens,
        estimatedCostCents: body.estimatedCostCents,
        now: clock(),
      });
      if (!updated) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Model call record "${params.id}" not found`);
      }
      return reply.send(updated);
    },
  );

  server.get('/internal/connect/v1/model-calls', { config: INTERNAL_ROUTE_AUTH_CONFIG }, async (request, reply) => {
    verifyInternalToken(options.internalToken, readInternalHeader(request));
    if (!options.modelCallRepository) {
      throw new FasrunError(ErrorCodes.SERVICE_NOT_IMPLEMENTED, 'Model call repository not configured');
    }
    const query = request.query as { orgId?: string; workId?: string };
    if (!query.orgId) {
      throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'orgId query parameter is required');
    }
    const items = await options.modelCallRepository.listRecords(query.orgId, query.workId);
    return reply.send({ items });
  });
}

/** Control-plane HTTP client forwarding ConnectWritebackService calls from fasrun-core-svc to fasrun-connect-svc (D-9). */
export function createCoreConnectWritebackService(options: {
  readonly connectGatewayUrl: string;
  readonly internalToken: string;
  readonly fetchFn?: typeof fetch;
}): ConnectWritebackService {
  const baseUrl = options.connectGatewayUrl.replace(/\/+$/, '');
  const fetchImpl = options.fetchFn ?? fetch;

  async function postGateway<T>(path: string, body: unknown): Promise<T> {
    const res = await fetchImpl(`${baseUrl}${path}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        [CONNECT_INTERNAL_TOKEN_HEADER]: options.internalToken,
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new FasrunError(
        res.status === 401 ? ErrorCodes.UNAUTHORIZED : ErrorCodes.VALIDATION_FAILED,
        `Connect gateway returned HTTP ${String(res.status)}: ${text}`,
        { problemCode: 'connect.gateway_writeback_failed', status: res.status },
      );
    }
    return (await res.json()) as T;
  }

  return {
    executeWriteback(request: ExecuteWritebackRequest) {
      return postGateway<ExecuteWritebackResult>('/internal/connect/v1/writebacks/execute', request);
    },
    reconcileRepository(request: ReconcileRepositoryRequest) {
      return postGateway<ReconcileRepositoryResult>('/internal/connect/v1/reconcile/execute', request);
    },
  };
}
