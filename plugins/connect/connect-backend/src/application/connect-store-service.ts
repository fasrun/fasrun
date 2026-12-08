// Core-side persistence service and internal HTTP endpoints (/internal/connect/v1/*) (SF-5 T007, D-7).
// Mounted ONLY on fasrun-core-svc; persists opaque ciphertext envelopes and never sees plaintext or master keys.
import type { AuditService, DataRefService, EventsService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import {
  CONNECT_EVENT_TOPICS,
  type InternalCreateIntegrationRequest,
  type InternalInboxSubmitRequest,
  type InternalInboxSubmitResult,
  type NormalizedConnectDomainEvent,
} from '@fasrun/plugin-connect-common';
import type { ConnectIntegrationService } from '@fasrun/plugin-connect-node';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { ConnectInboxRepository } from '../infrastructure/connect-inbox-repository.js';
import type { ConnectStoreRepository } from '../infrastructure/connect-store-repository.js';
import { CONNECT_INTERNAL_TOKEN_HEADER, verifyInternalToken } from './internal-auth.js';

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

/** Registers `/internal/connect/v1/*` routes on fasrun-core-svc's Fastify instance (D-7, D-8). */
export function registerConnectStoreInternalRoutes(
  server: FastifyInstance,
  options: {
    readonly repository: ConnectStoreRepository;
    readonly inboxRepository?: ConnectInboxRepository;
    readonly dataRef?: DataRefService;
    readonly events?: EventsService;
    readonly audit: AuditService;
    readonly internalToken: string;
    readonly clock?: () => Date;
  },
): void {
  const clock = options.clock ?? (() => new Date());

  server.post('/internal/connect/v1/integrations', { config: INTERNAL_ROUTE_AUTH_CONFIG }, async (request, reply) => {
    verifyInternalToken(options.internalToken, readInternalHeader(request));
    const body = request.body as InternalCreateIntegrationRequest;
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

  // Atomic webhook inbox deduplication, untrusted data-ref persistence, and domain event dispatch (D-8, R-connect-002).
  server.post('/internal/connect/v1/inbox', { config: INTERNAL_ROUTE_AUTH_CONFIG }, async (request, reply) => {
    verifyInternalToken(options.internalToken, readInternalHeader(request));
    if (!options.inboxRepository || !options.dataRef?.write || !options.events) {
      throw new FasrunError(
        ErrorCodes.SERVICE_NOT_IMPLEMENTED,
        'Connect inbox ingestion requires inboxRepository, dataRef.write, and events services',
        { problemCode: 'connect.inbox_not_configured' },
      );
    }
    const body = request.body as InternalInboxSubmitRequest;
    const inboxRes = await options.inboxRepository.tryInsertInboxDelivery({
      orgId: body.orgId,
      integrationId: body.integrationId,
      provider: body.provider,
      deliveryId: body.deliveryId,
      eventType: body.eventType,
      payloadSummary: body.payloadSummary,
      createdBy: 'connect-gateway',
    });

    if (!inboxRes.inserted) {
      const duplicateResult: InternalInboxSubmitResult = {
        inserted: false,
        duplicate: true,
        eventsEmitted: 0,
      };
      return reply.status(200).send(duplicateResult);
    }

    let workItemId: string | undefined;
    let discussionId: string | undefined;
    let messageId: string | undefined;
    let primaryBodyDataRef: string | undefined;
    let eventsEmitted = 0;

    if (body.workItem) {
      // Every external issue/PR body is stored strictly as an untrusted data reference (R-connect-002.S2).
      const storedBody = await options.dataRef.write({
        orgId: body.orgId,
        plugin: 'connect',
        kind: `${body.workItem.kind}_body`,
        content: body.workItem.bodyText,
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
        assignees: body.workItem.assignees,
        labels: body.workItem.labels,
        headBranch: body.workItem.headBranch ?? null,
        baseBranch: body.workItem.baseBranch ?? null,
        createdBy: 'connect-gateway',
      });
      workItemId = upsertedItem.id;

      if (body.message) {
        const storedMsg = await options.dataRef.write({
          orgId: body.orgId,
          plugin: 'connect',
          kind: `${body.message.messageKind}_body`,
          content: body.message.bodyText,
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
          discussionId: upsertedDiscussion.id,
          messageId: upsertedMsg.id,
          reviewState: upsertedMsg.reviewState,
        };
        await options.events.publish(topic, domainEvent, {
          eventId: `evt:${body.deliveryId}:${topic}`,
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
        };
        await options.events.publish(CONNECT_EVENT_TOPICS.WORK_ITEM_UPSERTED, domainEvent, {
          eventId: `evt:${body.deliveryId}:${CONNECT_EVENT_TOPICS.WORK_ITEM_UPSERTED}`,
          orgId: body.orgId,
        });
        eventsEmitted += 1;
      }
    }

    await options.inboxRepository.markInboxProcessed(body.orgId, inboxRes.inboxId, clock());

    const result: InternalInboxSubmitResult = {
      inserted: true,
      duplicate: false,
      inboxId: inboxRes.inboxId,
      ...(workItemId ? { workItemId } : {}),
      ...(discussionId ? { discussionId } : {}),
      ...(messageId ? { messageId } : {}),
      ...(primaryBodyDataRef ? { bodyDataRef: primaryBodyDataRef } : {}),
      eventsEmitted,
    };
    return reply.status(200).send(result);
  });
}
