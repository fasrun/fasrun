// Control-plane mTLS gRPC bidirectional streaming server for FASRUN-NODE-SVC (SF-6 T002, D-2, R-environment-002).
import type { AuditService } from '@fasrun/backend-plugin-api';
import {
  ExecutionNodeDeclarationSchema,
  type ExecutionRunRecord,
  type NodeCertificateRevocationRecord,
  type NodeStreamFrame,
} from '@fasrun/plugin-environment-common';
import type { NodeRegistryService } from '@fasrun/plugin-environment-node';
import * as grpc from '@grpc/grpc-js';
import { assertNoLocalCredentialFields } from '../application/scheduler-policy.js';
import { SequenceStreamBuffer, type OutboundFrameInput } from '../application/stream-sequence.js';
import type { EnvironmentRepository } from './environment-repository.js';
import {
  GRPC_ORG_ID_METADATA_KEY,
  nodeControlServiceDefinition,
  normalizeCertFingerprint256,
  toBuffer,
} from './grpc-protocol.js';

export const DEFAULT_HEARTBEAT_TIMEOUT_MS = 45_000;
export const DEFAULT_HEARTBEAT_SCAN_INTERVAL_MS = 5_000;
export const DEFAULT_MAX_INFRA_RETRIES = 3;

export interface NodeGrpcServerTlsConfig {
  readonly caCertPem: Buffer | string;
  readonly serverCertPem: Buffer | string;
  readonly serverKeyPem: Buffer | string;
}

export interface NodeFrameEvent {
  readonly orgId: string;
  readonly nodeId: string;
  readonly certFingerprint: string;
  readonly frame: NodeStreamFrame;
}

export interface InfraRetryEvent {
  readonly orgId: string;
  readonly nodeId: string;
  readonly run: ExecutionRunRecord;
  readonly exhausted: boolean;
  readonly reason: 'heartbeat_timeout' | 'certificate_revoked';
}

export interface HeartbeatScanResult {
  readonly timedOutNodeIds: readonly string[];
  readonly retriedRuns: readonly InfraRetryEvent[];
}

export interface NodeGrpcServerOptions {
  /** Only for isolated test clients using unregistered test certificates. */
  readonly allowUnenrolledCerts?: boolean;
  readonly isOrganizationActive?: (orgId: string) => Promise<boolean>;

  readonly additionalHost?: string;
  readonly host?: string;
  readonly port?: number;
  readonly tls: NodeGrpcServerTlsConfig;
  readonly repository: EnvironmentRepository;
  readonly registry: NodeRegistryService;
  readonly audit?: AuditService;
  readonly heartbeatTimeoutMs?: number;
  readonly heartbeatScanIntervalMs?: number;
  readonly maxInfraRetries?: number;
  readonly clock?: () => Date;
  readonly onFrameReceived?: (event: NodeFrameEvent) => void | Promise<void>;
  readonly onNodeConnected?: (event: {
    readonly orgId: string;
    readonly nodeId: string;
    readonly certFingerprint: string;
  }) => void;
  readonly onNodeDisconnected?: (event: {
    readonly orgId: string;
    readonly nodeId: string;
    readonly reason: string;
  }) => void;
  readonly onInfraRetryScheduled?: (event: InfraRetryEvent) => void | Promise<void>;
}

interface NodeSession {
  offlineSpoolPendingCount?: number;
  readonly orgId: string;
  readonly nodeId: string;
  readonly certFingerprint: string;
  readonly bootId: string | undefined;
  readonly buffer: SequenceStreamBuffer;
  lastSeenAt: Date;
  online: boolean;
  activeCall: grpc.ServerDuplexStream<NodeStreamFrame, NodeStreamFrame> | undefined;
}

export interface NodeGrpcServer {
  start(): Promise<{ readonly host: string; readonly port: number }>;
  stop(): Promise<void>;
  getBoundPort(): number | undefined;
  isNodeConnected(nodeId: string): boolean;
  nodeTelemetry(
    orgId: string,
    nodeId: string,
  ): { lastAckSeq: number; offlineSpoolPendingCount: number | null } | undefined;
  disconnectRevoked(nodeId: string): void;
  getConnectedNodeIds(): readonly string[];
  sendToNode(nodeId: string, frame: Omit<OutboundFrameInput, 'nodeId'>): NodeStreamFrame;
  revokeNode(input: {
    readonly orgId: string;
    readonly nodeId: string;
    readonly reason: string;
    readonly actorId: string;
    readonly requestId: string;
    readonly clearTeamIds?: boolean;
  }): Promise<NodeCertificateRevocationRecord>;
  scanHeartbeats(nowOverride?: Date): Promise<HeartbeatScanResult>;
}

function makeServiceError(code: grpc.status, message: string): grpc.ServiceError {
  const err = new Error(message) as grpc.ServiceError;
  err.code = code;
  err.details = message;
  err.metadata = new grpc.Metadata();
  return err;
}

function safeWrite(
  call: grpc.ServerDuplexStream<NodeStreamFrame, NodeStreamFrame> | undefined,
  frame: NodeStreamFrame,
): boolean {
  if (!call || call.destroyed || call.writableEnded) {
    return false;
  }
  try {
    call.write(frame);
    return true;
  } catch {
    return false;
  }
}

export function createNodeGrpcServer(options: NodeGrpcServerOptions): NodeGrpcServer {
  const host = options.host ?? '127.0.0.1';
  const requestedPort = options.port ?? 0;
  const heartbeatTimeoutMs = options.heartbeatTimeoutMs ?? DEFAULT_HEARTBEAT_TIMEOUT_MS;
  const heartbeatScanIntervalMs = options.heartbeatScanIntervalMs ?? DEFAULT_HEARTBEAT_SCAN_INTERVAL_MS;
  const maxInfraRetries = options.maxInfraRetries ?? DEFAULT_MAX_INFRA_RETRIES;
  const clock = options.clock ?? (() => new Date());

  const server = new grpc.Server({ 'grpc.max_receive_message_length': 12 * 1024 * 1024 });
  const sessions = new Map<string, NodeSession>();
  const activeCalls = new Set<grpc.ServerDuplexStream<NodeStreamFrame, NodeStreamFrame>>();
  let boundPort: number | undefined;
  let scanTimer: ReturnType<typeof setInterval> | undefined;
  let stopped = false;

  const terminateCall = (
    call: grpc.ServerDuplexStream<NodeStreamFrame, NodeStreamFrame>,
    code: grpc.status,
    message: string,
  ): void => {
    activeCalls.delete(call);
    if (!call.destroyed && !call.writableEnded) {
      call.emit('error', makeServiceError(code, message));
    }
  };

  const triggerInfraRetriesForNode = async (
    orgId: string,
    nodeId: string,
    reason: 'heartbeat_timeout' | 'certificate_revoked',
    now: Date,
  ): Promise<InfraRetryEvent[]> => {
    const activeRuns = await options.repository.listActiveRunsForNode(orgId, nodeId);
    const events: InfraRetryEvent[] = [];
    for (const run of activeRuns) {
      const res = await options.repository.markRunInfraRetry({
        orgId,
        runId: run.id,
        maxInfraRetries,
        now,
      });
      if (!res) continue;
      const evt: InfraRetryEvent = {
        orgId,
        nodeId,
        run: res.run,
        exhausted: res.exhausted,
        reason,
      };
      events.push(evt);
      if (options.onInfraRetryScheduled) {
        await options.onInfraRetryScheduled(evt);
      }
    }
    return events;
  };

  const handleConnectNode = (call: grpc.ServerDuplexStream<NodeStreamFrame, NodeStreamFrame>): void => {
    activeCalls.add(call);

    const authContext = call.getAuthContext();
    if (!authContext.sslPeerCertificate) {
      terminateCall(call, grpc.status.UNAUTHENTICATED, 'Client mTLS certificate is required');
      return;
    }

    const certFingerprint = normalizeCertFingerprint256(authContext.sslPeerCertificate);
    const certExpiresAt = new Date(authContext.sslPeerCertificate.valid_to);
    const certificateOrg = authContext.sslPeerCertificate.subject.OU;
    const orgHeaderValues = call.metadata.get(GRPC_ORG_ID_METADATA_KEY);
    const metadataOrgId = typeof orgHeaderValues[0] === 'string' ? orgHeaderValues[0] : undefined;

    let session: NodeSession | undefined;
    let closed = false;
    let queue: Promise<void> = Promise.resolve();

    const detachStream = (reason: string): void => {
      if (closed) return;
      closed = true;
      activeCalls.delete(call);
      if (session && session.activeCall === call) {
        session.activeCall = undefined;
        options.onNodeDisconnected?.({ orgId: session.orgId, nodeId: session.nodeId, reason });
      }
    };

    // Immediately verify revocation on handshake when org metadata is provided.
    if (metadataOrgId) {
      queue = queue.then(async () => {
        if (closed) return;
        const revoked = await options.repository.isCertificateRevoked(metadataOrgId, certFingerprint);
        if (revoked) {
          if (options.audit) {
            await options.audit.record(
              { orgId: metadataOrgId, actorId: 'system:grpc-mtls', requestId: `grpc-handshake-${Date.now()}` },
              'environment.node.rejected_revoked_certificate',
              { certFingerprint, stage: 'handshake' },
            );
          }
          detachStream('certificate_revoked');
          terminateCall(call, grpc.status.PERMISSION_DENIED, 'Node certificate has been revoked');
        }
      });
    }

    const processFrame = async (frame: NodeStreamFrame): Promise<void> => {
      if (closed) return;

      if (!session) {
        if (frame.kind !== 'hello') {
          detachStream('missing_hello');
          terminateCall(call, grpc.status.INVALID_ARGUMENT, 'First stream frame must be hello');
          return;
        }

        const payload = frame.payload;
        const orgId = typeof payload['orgId'] === 'string' ? payload['orgId'] : metadataOrgId;
        if (!orgId) {
          detachStream('missing_org_id');
          terminateCall(call, grpc.status.INVALID_ARGUMENT, 'hello frame must include orgId');
          return;
        }

        if (
          metadataOrgId !== orgId ||
          orgHeaderValues.length !== 1 ||
          (certificateOrg !== undefined && certificateOrg !== orgId) ||
          (options.isOrganizationActive && !(await options.isOrganizationActive(orgId)))
        ) {
          detachStream('invalid_org');
          terminateCall(call, grpc.status.PERMISSION_DENIED, 'Invalid node organization');
          return;
        }
        const parsedDecl = ExecutionNodeDeclarationSchema.safeParse(payload['declaration']);
        if (!parsedDecl.success) {
          detachStream('invalid_declaration');
          terminateCall(call, grpc.status.INVALID_ARGUMENT, 'Invalid node declaration in hello frame');
          return;
        }

        if (parsedDecl.data.certFingerprint !== certFingerprint) {
          if (options.audit) {
            await options.audit.record(
              { orgId, actorId: parsedDecl.data.ownerMemberId, requestId: `grpc-hello-${Date.now()}` },
              'environment.node.rejected_cert_mismatch',
              { declaredFingerprint: parsedDecl.data.certFingerprint, peerFingerprint: certFingerprint },
            );
          }
          detachStream('cert_mismatch');
          terminateCall(
            call,
            grpc.status.PERMISSION_DENIED,
            'Declared certFingerprint does not match mTLS client certificate',
          );
          return;
        }

        const revoked = await options.repository.isCertificateRevoked(orgId, certFingerprint);
        if (revoked) {
          if (options.audit) {
            await options.audit.record(
              { orgId, actorId: parsedDecl.data.ownerMemberId, requestId: `grpc-hello-${Date.now()}` },
              'environment.node.rejected_revoked_certificate',
              { certFingerprint, nodeName: parsedDecl.data.name, stage: 'hello' },
            );
          }
          detachStream('certificate_revoked');
          terminateCall(call, grpc.status.PERMISSION_DENIED, 'Node certificate has been revoked');
          return;
        }

        // The issuer records the authorized tenant, owner, teams and modes before returning the certificate.
        if (!options.allowUnenrolledCerts) {
          const bound = await options.repository.findNodeByCertFingerprint(orgId, certFingerprint);
          if (
            !bound ||
            bound.ownerMemberId !== parsedDecl.data.ownerMemberId ||
            bound.certRevokedAt ||
            bound.orgId !== orgId ||
            bound.status === 'revoked'
          ) {
            detachStream('invalid_enrollment');
            terminateCall(call, grpc.status.PERMISSION_DENIED, 'Certificate enrollment does not match this node');
            return;
          }
          parsedDecl.data.teamIds = [...bound.teamIds];
          parsedDecl.data.enabledCallModes = [...bound.enabledCallModes];
        }
        const reg = await options.registry.registerOrUpdateNode({
          orgId,
          declaration: parsedDecl.data,
          certExpiresAt,
          actorId: parsedDecl.data.ownerMemberId,
          requestId: `grpc-hello-${Date.now()}`,
        });

        // Revocation may race the lookup; registration reads the node under a row lock.
        if (reg.node.certRevokedAt || reg.node.status === 'revoked') {
          detachStream('revoked');
          terminateCall(call, grpc.status.PERMISSION_DENIED, 'Node certificate revoked');
          return;
        }
        if (!reg.accepted) {
          const hint = reg.versionCheck.compatible ? 'Unsupported node version' : reg.versionCheck.upgradeHint;
          detachStream('version_incompatible');
          terminateCall(call, grpc.status.FAILED_PRECONDITION, hint);
          return;
        }

        if (closed) return;
        const existing = sessions.get(reg.node.id);
        const bootId = typeof payload['bootId'] === 'string' && payload['bootId'] ? payload['bootId'] : undefined;
        // Legacy clients omit bootId. Only an explicit change starts a new sequence space.
        const restarted = existing && bootId !== undefined && bootId !== existing.bootId;
        if (existing?.activeCall) {
          const previous = existing.activeCall;
          existing.activeCall = undefined;
          previous.end();
        }
        const now = clock();
        session = {
          orgId,
          nodeId: reg.node.id,
          certFingerprint,
          bootId: bootId ?? existing?.bootId,
          buffer: existing && !restarted ? existing.buffer : new SequenceStreamBuffer(),
          lastSeenAt: now,
          online: true,
          activeCall: call,
        };
        sessions.set(reg.node.id, session);

        const clientLastAckedSeq =
          !restarted && typeof payload['lastAckedSeq'] === 'number' && Number.isSafeInteger(payload['lastAckedSeq'])
            ? payload['lastAckedSeq']
            : 0;

        // Reply with server hello carrying server's last processed inbound seq.
        const serverHello: NodeStreamFrame = {
          seq: 0,
          kind: 'hello',
          nodeId: session.nodeId,
          timestamp: now.toISOString(),
          payload: {
            accepted: true,
            nodeId: session.nodeId,
            ...(reg.node.nodeCode ? { nodeCode: reg.node.nodeCode } : {}),
            lastAckedSeq: session.buffer.getState().inboundLastProcessedSeq,
          },
        };
        safeWrite(call, serverHello);

        // Replay every unacked server->node frame with seq > clientLastAckedSeq.
        const replayFrames = session.buffer.getReplayFrames(clientLastAckedSeq);
        for (const replay of replayFrames) {
          safeWrite(call, replay);
        }

        options.onNodeConnected?.({
          orgId: session.orgId,
          nodeId: session.nodeId,
          certFingerprint: session.certFingerprint,
        });
        return;
      }

      if (session.activeCall !== call) return;
      // Refresh heartbeat liveness on EVERY frame received from the node.
      const now = clock();
      session.lastSeenAt = now;
      let executors;
      if (
        frame.kind === 'heartbeat' &&
        frame.seq > session.buffer.getState().inboundLastProcessedSeq &&
        frame.payload['executors'] !== undefined
      ) {
        const parsed = ExecutionNodeDeclarationSchema.shape.executors.max(3).safeParse(frame.payload['executors']);
        if (!parsed.success) return;
        try {
          assertNoLocalCredentialFields(parsed.data);
        } catch {
          return;
        }
        executors = parsed.data;
      }
      await options.repository.touchNodeHeartbeat(session.orgId, session.nodeId, now, executors);
      if (session.activeCall !== call) return;

      if (frame.kind === 'ack') {
        if (typeof frame.ackSeq === 'number') {
          session.buffer.ackOutbound(frame.ackSeq);
        }
        return;
      }

      const accepted = session.buffer.acceptInbound(frame);

      // Always acknowledge the highest processed seq so a dropped ack recovers on replay.
      const ackFrame: NodeStreamFrame = {
        seq: 0,
        ackSeq: accepted.lastProcessedSeq,
        kind: 'ack',
        nodeId: session.nodeId,
        ...(frame.runId ? { runId: frame.runId } : {}),
        timestamp: now.toISOString(),
        payload: {},
      };
      safeWrite(call, ackFrame);

      if (accepted.duplicate) {
        return;
      }

      if (frame.kind === 'heartbeat') {
        const count = frame.payload['offlineSpoolPendingCount'];
        if (typeof count === 'number' && Number.isSafeInteger(count) && count >= 0)
          session.offlineSpoolPendingCount = count;
      }
      if (frame.runId) {
        const owner = await options.repository.findRunById(session.orgId, frame.runId);
        if (!owner || owner.nodeId !== session.nodeId) return;
        await options.repository.updateRunAckSeq(session.orgId, frame.runId, frame.seq, now);
      }

      if (options.onFrameReceived) {
        await options.onFrameReceived({
          orgId: session.orgId,
          nodeId: session.nodeId,
          certFingerprint: session.certFingerprint,
          frame,
        });
      }
    };

    call.on('data', (frame: NodeStreamFrame) => {
      queue = queue
        .then(() => processFrame(frame))
        .catch((err: unknown) => {
          const message = err instanceof Error ? err.message : String(err);
          detachStream('handler_error');
          terminateCall(call, grpc.status.INTERNAL, message);
        });
    });

    call.on('end', () => {
      detachStream('client_end');
      if (!call.destroyed && !call.writableEnded) {
        call.end();
      }
    });

    call.on('cancelled', () => {
      detachStream('cancelled');
    });

    call.on('error', () => {
      detachStream('stream_error');
    });
  };

  server.addService(nodeControlServiceDefinition, {
    connectNode: handleConnectNode,
  });

  const scanHeartbeats = async (nowOverride?: Date): Promise<HeartbeatScanResult> => {
    const now = nowOverride ?? clock();
    const timedOutNodeIds: string[] = [];
    const retriedRuns: InfraRetryEvent[] = [];

    for (const session of sessions.values()) {
      if (!session.online) continue;
      const elapsedMs = now.getTime() - session.lastSeenAt.getTime();
      if (elapsedMs <= heartbeatTimeoutMs) continue;

      session.online = false;
      const staleCall = session.activeCall;
      session.activeCall = undefined;
      if (staleCall) {
        terminateCall(staleCall, grpc.status.DEADLINE_EXCEEDED, 'Node heartbeat timeout exceeded');
      }

      await options.repository.updateNodeStatus(session.orgId, session.nodeId, 'offline', now);
      const retries = await triggerInfraRetriesForNode(session.orgId, session.nodeId, 'heartbeat_timeout', now);
      retriedRuns.push(...retries);
      timedOutNodeIds.push(session.nodeId);

      if (options.audit) {
        await options.audit.record(
          { orgId: session.orgId, actorId: 'system:heartbeat-watchdog', requestId: `hb-timeout-${session.nodeId}` },
          'environment.node.heartbeat_timeout',
          {
            nodeId: session.nodeId,
            elapsedMs,
            heartbeatTimeoutMs,
            retriedRunIds: retries.map((r) => r.run.id),
          },
        );
      }

      options.onNodeDisconnected?.({
        orgId: session.orgId,
        nodeId: session.nodeId,
        reason: 'heartbeat_timeout',
      });
    }

    return { timedOutNodeIds, retriedRuns };
  };

  return {
    async start() {
      const credentials = grpc.ServerCredentials.createSsl(
        toBuffer(options.tls.caCertPem),
        [
          {
            private_key: toBuffer(options.tls.serverKeyPem),
            cert_chain: toBuffer(options.tls.serverCertPem),
          },
        ],
        true, // Strictly require & verify client certificates (mTLS)
      );

      const bind = (address: string, port: number) =>
        new Promise<number>((resolve, reject) => {
          server.bindAsync(address + ':' + port, credentials, (err, bound) => (err ? reject(err) : resolve(bound)));
        });
      const port = await bind(host, requestedPort);
      if (options.additionalHost && options.additionalHost !== host) {
        try {
          await bind(options.additionalHost, port);
        } catch (error) {
          server.forceShutdown();
          throw error;
        }
      }
      boundPort = port;
      if (heartbeatScanIntervalMs > 0 && !stopped) {
        scanTimer = setInterval(() => {
          void scanHeartbeats();
        }, heartbeatScanIntervalMs);
        scanTimer.unref();
      }
      return { host, port };
    },

    async stop() {
      stopped = true;
      if (scanTimer) {
        clearInterval(scanTimer);
        scanTimer = undefined;
      }
      for (const call of [...activeCalls]) {
        if (!call.destroyed && !call.writableEnded) {
          call.end();
        }
      }
      activeCalls.clear();
      await new Promise<void>((resolve) => {
        const fallback = setTimeout(() => {
          server.forceShutdown();
          resolve();
        }, 2000);
        fallback.unref();
        server.tryShutdown(() => {
          clearTimeout(fallback);
          resolve();
        });
      });
    },

    getBoundPort() {
      return boundPort;
    },

    nodeTelemetry(orgId, nodeId) {
      const session = sessions.get(nodeId);
      if (!session || session.orgId !== orgId) return undefined;
      return {
        lastAckSeq: session.buffer.getState().inboundLastProcessedSeq,
        offlineSpoolPendingCount: session.offlineSpoolPendingCount ?? null,
      };
    },
    disconnectRevoked(nodeId) {
      const session = sessions.get(nodeId);
      if (!session) return;
      session.online = false;
      sessions.delete(nodeId);
      if (session.activeCall)
        terminateCall(session.activeCall, grpc.status.PERMISSION_DENIED, 'Node certificate revoked');
    },
    isNodeConnected(nodeId) {
      const session = sessions.get(nodeId);
      return Boolean(session && session.online && session.activeCall && !session.activeCall.destroyed);
    },

    getConnectedNodeIds() {
      return [...sessions.values()]
        .filter((s) => s.online && s.activeCall && !s.activeCall.destroyed)
        .map((s) => s.nodeId);
    },

    sendToNode(nodeId, frameInput) {
      const session = sessions.get(nodeId);
      if (!session) {
        throw new Error(`No session registered for execution node "${nodeId}"`);
      }
      const frame = session.buffer.nextOutbound(
        {
          ...frameInput,
          nodeId,
        },
        clock(),
      );
      safeWrite(session.activeCall, frame);
      return frame;
    },

    async revokeNode(input) {
      const revocation = await options.registry.revokeNodeCertificate(input);
      const session = sessions.get(input.nodeId);
      if (session) {
        session.online = false;
        const call = session.activeCall;
        session.activeCall = undefined;
        if (call) {
          terminateCall(call, grpc.status.PERMISSION_DENIED, `Node certificate revoked: ${input.reason}`);
        }
        await triggerInfraRetriesForNode(input.orgId, input.nodeId, 'certificate_revoked', clock());
        sessions.delete(input.nodeId);
      }
      return revocation;
    },

    scanHeartbeats,
  };
}
