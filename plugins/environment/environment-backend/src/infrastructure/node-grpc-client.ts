// Node-side outbound mTLS gRPC client for FASRUN-NODE-SVC (SF-6 T002, D-2, R-environment-002).
// Strictly zero database dependency: connects outbound to FASRUN-CORE-SVC with client certificate mTLS, sequence resume, and periodic heartbeats.
import { randomUUID } from 'node:crypto';
import type { ExecutionNodeDeclaration, NodeStreamFrame } from '@fasrun/plugin-environment-common';
import * as grpc from '@grpc/grpc-js';
import { SequenceStreamBuffer, type OutboundFrameInput } from '../application/stream-sequence.js';
import { GRPC_ORG_ID_METADATA_KEY, nodeControlServiceDefinition, toBuffer } from './grpc-protocol.js';

export const DEFAULT_HEARTBEAT_INTERVAL_MS = 15_000;
export const DEFAULT_RECONNECT_INITIAL_DELAY_MS = 150;
export const DEFAULT_RECONNECT_MAX_DELAY_MS = 5_000;

export interface NodeGrpcClientTlsConfig {
  readonly caCertPem: Buffer | string;
  readonly clientCertPem: Buffer | string;
  readonly clientKeyPem: Buffer | string;
  readonly serverNameOverride?: string;
}

export interface NodeGrpcClientOptions {
  readonly target: string;
  readonly orgId: string;
  readonly declaration: ExecutionNodeDeclaration;
  readonly refreshDeclaration?: () => Promise<ExecutionNodeDeclaration>;
  readonly tls: NodeGrpcClientTlsConfig;
  readonly readSpoolPendingCount?: () => number;
  readonly heartbeatIntervalMs?: number;
  readonly reconnectInitialDelayMs?: number;
  readonly reconnectMaxDelayMs?: number;
  readonly autoReconnect?: boolean;
  readonly clock?: () => Date;
  readonly onConnected?: (event: {
    readonly nodeId: string;
    readonly nodeCode?: string;
    readonly reconnectCount: number;
  }) => void;
  readonly onFrameReceived?: (frame: NodeStreamFrame) => void | Promise<void>;
  readonly onTerminalError?: (error: grpc.ServiceError) => void;
}

export interface NodeGrpcClient {
  start(): Promise<void>;
  stop(): Promise<void>;
  waitForConnected(timeoutMs?: number): Promise<string>;
  isConnected(): boolean;
  getNodeId(): string | undefined;
  getTerminalError(): grpc.ServiceError | undefined;
  sendFrame(frame: Omit<OutboundFrameInput, 'nodeId'>): NodeStreamFrame;
  /** Test/fault-injection helper: simulates an abrupt mid-flight stream disconnect without stopping auto-reconnect. */
  forceDropStream(): void;
  /** Test/fault-injection helper: drops the next `count` outbound ack frames to verify replay deduplication. */
  setDropNextAcks(count: number): void;
  /** Test/fault-injection helper: pauses or resumes automatic heartbeat frames. */
  setHeartbeatPaused(paused: boolean): void;
  getBufferState(): {
    readonly outboundSeq: number;
    readonly inboundLastProcessedSeq: number;
    readonly unackedCount: number;
  };
}

interface NodeControlGrpcClientInstance extends grpc.Client {
  connectNode(metadata: grpc.Metadata): grpc.ClientDuplexStream<NodeStreamFrame, NodeStreamFrame>;
}

const NodeControlGrpcClientCtor = grpc.makeGenericClientConstructor(
  nodeControlServiceDefinition,
  'NodeControlService',
) as unknown as new (
  address: string,
  credentials: grpc.ChannelCredentials,
  options?: grpc.ChannelOptions,
) => NodeControlGrpcClientInstance;

function isTerminalGrpcCode(code: grpc.status | undefined): boolean {
  return (
    code === grpc.status.PERMISSION_DENIED ||
    code === grpc.status.FAILED_PRECONDITION ||
    code === grpc.status.UNAUTHENTICATED ||
    code === grpc.status.INVALID_ARGUMENT
  );
}

export function createNodeGrpcClient(options: NodeGrpcClientOptions): NodeGrpcClient {
  const heartbeatIntervalMs = options.heartbeatIntervalMs ?? DEFAULT_HEARTBEAT_INTERVAL_MS;
  const reconnectInitialDelayMs = options.reconnectInitialDelayMs ?? DEFAULT_RECONNECT_INITIAL_DELAY_MS;
  const reconnectMaxDelayMs = options.reconnectMaxDelayMs ?? DEFAULT_RECONNECT_MAX_DELAY_MS;
  const autoReconnect = options.autoReconnect ?? true;
  const clock = options.clock ?? (() => new Date());

  const credentials = grpc.credentials.createSsl(
    toBuffer(options.tls.caCertPem),
    toBuffer(options.tls.clientKeyPem),
    toBuffer(options.tls.clientCertPem),
  );
  const channelOptions: grpc.ChannelOptions = options.tls.serverNameOverride
    ? {
        'grpc.ssl_target_name_override': options.tls.serverNameOverride,
        'grpc.default_authority': options.tls.serverNameOverride,
      }
    : {};

  // Base (64 MiB) and review (8 MiB) bundles, base64 encoded plus dispatch metadata.
  const grpcClient = new NodeControlGrpcClientCtor(options.target, credentials, {
    ...channelOptions,
    'grpc.max_receive_message_length': 100 * 1024 * 1024,
  });
  const bootId = randomUUID();
  const buffer = new SequenceStreamBuffer();

  let stream: grpc.ClientDuplexStream<NodeStreamFrame, NodeStreamFrame> | undefined;
  let nodeId: string | undefined;
  let connected = false;
  let stopped = false;
  let reconnectCount = 0;
  let retryAttempt = 0;
  let dropNextAcks = 0;
  let heartbeatPaused = false;
  let terminalError: grpc.ServiceError | undefined;
  let heartbeatTimer: ReturnType<typeof setInterval> | undefined;
  let reconnectTimer: ReturnType<typeof setTimeout> | undefined;

  const connectedWaiters: Array<{
    resolve: (id: string) => void;
    reject: (err: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  }> = [];

  const flushWaitersResolve = (id: string): void => {
    for (const w of connectedWaiters.splice(0)) {
      clearTimeout(w.timer);
      w.resolve(id);
    }
  };

  const flushWaitersReject = (err: Error): void => {
    for (const w of connectedWaiters.splice(0)) {
      clearTimeout(w.timer);
      w.reject(err);
    }
  };

  const clearTimers = (): void => {
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = undefined;
    }
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = undefined;
    }
  };

  const safeWrite = (frame: NodeStreamFrame): boolean => {
    if (!stream || stream.destroyed || stream.writableEnded) return false;
    try {
      stream.write(frame);
      return true;
    } catch {
      return false;
    }
  };

  const sendSequenced = (input: Omit<OutboundFrameInput, 'nodeId'>): NodeStreamFrame => {
    const frame = buffer.nextOutbound(
      {
        ...input,
        nodeId: nodeId ?? 'pending',
      },
      clock(),
    );
    if (connected) {
      safeWrite(frame);
    }
    return frame;
  };

  const startHeartbeat = (): void => {
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    if (heartbeatIntervalMs <= 0) return;
    heartbeatTimer = setInterval(() => {
      if (!connected || heartbeatPaused || stopped) return;
      sendSequenced({
        kind: 'heartbeat',
        payload: { ts: clock().toISOString(), offlineSpoolPendingCount: options.readSpoolPendingCount?.() },
      });
    }, heartbeatIntervalMs);
    heartbeatTimer.unref();
  };

  const scheduleReconnect = (): void => {
    if (stopped || !autoReconnect || terminalError) return;
    if (reconnectTimer) return;
    const delay = Math.min(reconnectInitialDelayMs * 2 ** retryAttempt, reconnectMaxDelayMs);
    retryAttempt += 1;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = undefined;
      if (!stopped && !terminalError) {
        void openStream().catch(scheduleReconnect);
      }
    }, delay);
    reconnectTimer.unref();
  };

  const openStream = async (): Promise<void> => {
    const declaration = options.refreshDeclaration ? await options.refreshDeclaration() : options.declaration;
    if (stopped || terminalError) return;
    const metadata = new grpc.Metadata();
    metadata.set(GRPC_ORG_ID_METADATA_KEY, options.orgId);

    const active = grpcClient.connectNode(metadata);
    stream = active;
    let streamClosed = false;

    const handleDisconnect = (err?: grpc.ServiceError): void => {
      if (streamClosed) return;
      streamClosed = true;
      if (stream === active) {
        stream = undefined;
      }
      connected = false;
      if (heartbeatTimer) {
        clearInterval(heartbeatTimer);
        heartbeatTimer = undefined;
      }

      if (err && isTerminalGrpcCode(err.code)) {
        terminalError = err;
        flushWaitersReject(err);
        options.onTerminalError?.(err);
        return;
      }

      scheduleReconnect();
    };

    active.on('data', (frame: NodeStreamFrame) => {
      if (streamClosed) return;

      if (frame.kind === 'hello') {
        const assignedNodeId = typeof frame.payload['nodeId'] === 'string' ? frame.payload['nodeId'] : frame.nodeId;
        const serverLastAckedSeq =
          typeof frame.payload['lastAckedSeq'] === 'number' && Number.isSafeInteger(frame.payload['lastAckedSeq'])
            ? frame.payload['lastAckedSeq']
            : 0;
        nodeId = assignedNodeId;
        connected = true;
        retryAttempt = 0;

        // Replay all unacked client->server frames with seq > serverLastAckedSeq.
        const replayFrames = buffer.getReplayFrames(serverLastAckedSeq);
        for (const replay of replayFrames) {
          safeWrite({ ...replay, nodeId: assignedNodeId });
        }

        startHeartbeat();
        const currentReconnect = reconnectCount;
        reconnectCount += 1;
        flushWaitersResolve(assignedNodeId);
        options.onConnected?.({
          nodeId: assignedNodeId,
          ...(typeof frame.payload['nodeCode'] === 'string' ? { nodeCode: frame.payload['nodeCode'] } : {}),
          reconnectCount: currentReconnect,
        });
        return;
      }

      if (frame.kind === 'ack') {
        if (typeof frame.ackSeq === 'number') {
          buffer.ackOutbound(frame.ackSeq);
        }
        return;
      }

      const accepted = buffer.acceptInbound(frame);

      if (dropNextAcks > 0) {
        dropNextAcks -= 1;
      } else {
        const ackFrame: NodeStreamFrame = {
          seq: 0,
          ackSeq: accepted.lastProcessedSeq,
          kind: 'ack',
          nodeId: nodeId ?? frame.nodeId,
          ...(frame.runId ? { runId: frame.runId } : {}),
          timestamp: clock().toISOString(),
          payload: {},
        };
        safeWrite(ackFrame);
      }

      if (!accepted.duplicate && options.onFrameReceived) {
        void options.onFrameReceived(frame);
      }
    });

    active.on('error', (err: grpc.ServiceError) => {
      handleDisconnect(err);
    });

    active.on('end', () => {
      handleDisconnect();
    });

    // Send hello handshake frame carrying orgId, declaration, and client's lastProcessedSeq.
    const helloFrame: NodeStreamFrame = {
      seq: 0,
      kind: 'hello',
      nodeId: nodeId ?? 'pending',
      timestamp: clock().toISOString(),
      payload: {
        orgId: options.orgId,
        declaration,
        bootId,
        lastAckedSeq: buffer.getState().inboundLastProcessedSeq,
      },
    };
    safeWrite(helloFrame);
  };

  return {
    async start() {
      stopped = false;
      terminalError = undefined;
      await openStream();
      await Promise.resolve();
    },

    async stop() {
      stopped = true;
      connected = false;
      clearTimers();
      flushWaitersReject(new Error('Node gRPC client stopped'));
      if (stream) {
        try {
          stream.cancel();
        } catch {
          // ignore close race
        }
        stream = undefined;
      }
      grpcClient.close();
      await Promise.resolve();
    },

    waitForConnected(timeoutMs = 10_000) {
      if (connected && nodeId) return Promise.resolve(nodeId);
      if (terminalError) return Promise.reject(terminalError);
      return new Promise<string>((resolve, reject) => {
        const timer = setTimeout(() => {
          const idx = connectedWaiters.findIndex((w) => w.resolve === resolve);
          if (idx >= 0) connectedWaiters.splice(idx, 1);
          reject(new Error(`Timed out waiting for node gRPC connection after ${timeoutMs}ms`));
        }, timeoutMs);
        timer.unref();
        connectedWaiters.push({ resolve, reject, timer });
      });
    },

    isConnected() {
      return connected;
    },

    getNodeId() {
      return nodeId;
    },

    getTerminalError() {
      return terminalError;
    },

    sendFrame(frame) {
      return sendSequenced(frame);
    },

    forceDropStream() {
      if (stream) {
        connected = false;
        stream.cancel();
      }
    },

    setDropNextAcks(count) {
      dropNextAcks = count;
    },

    setHeartbeatPaused(paused) {
      heartbeatPaused = paused;
    },

    getBufferState() {
      return buffer.getState();
    },
  };
}
