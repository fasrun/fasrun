// gRPC bidirectional streaming protocol definition and X.509 mTLS fingerprint helpers (SF-6 T002, D-2, R-environment-002).
import { X509Certificate } from 'node:crypto';
import type { PeerCertificate } from 'node:tls';
import { NodeStreamFrameSchema, type NodeStreamFrame } from '@fasrun/plugin-environment-common';
import type * as grpc from '@grpc/grpc-js';

export const NODE_CONTROL_SERVICE_PATH = '/fasrun.environment.v1.NodeControlService/ConnectNode';
export const GRPC_ORG_ID_METADATA_KEY = 'x-fasrun-org-id';

export function serializeNodeStreamFrame(frame: NodeStreamFrame): Buffer {
  return Buffer.from(JSON.stringify(frame), 'utf8');
}

export function deserializeNodeStreamFrame(buffer: Buffer): NodeStreamFrame {
  const parsed: unknown = JSON.parse(buffer.toString('utf8'));
  return NodeStreamFrameSchema.parse(parsed);
}

export const nodeControlServiceDefinition: grpc.ServiceDefinition<{
  connectNode: grpc.MethodDefinition<NodeStreamFrame, NodeStreamFrame>;
}> = {
  connectNode: {
    path: NODE_CONTROL_SERVICE_PATH,
    requestStream: true,
    responseStream: true,
    requestSerialize: serializeNodeStreamFrame,
    requestDeserialize: deserializeNodeStreamFrame,
    responseSerialize: serializeNodeStreamFrame,
    responseDeserialize: deserializeNodeStreamFrame,
  },
};

/** Normalizes a TLS PeerCertificate, X509Certificate, or SHA-256 hex string into `sha256:<64-lowercase-hex>`. */
export function normalizeCertFingerprint256(cert: PeerCertificate | X509Certificate | string): string {
  const raw = typeof cert === 'string' ? cert : cert.fingerprint256;
  const hex = raw
    .replace(/^sha256:/i, '')
    .replace(/:/g, '')
    .toLowerCase()
    .trim();
  return `sha256:${hex}`;
}

/** Computes canonical `sha256:<64-lowercase-hex>` fingerprint from a PEM/DER X.509 certificate. */
export function computePemCertFingerprint256(certPem: string | Buffer): string {
  return normalizeCertFingerprint256(new X509Certificate(certPem));
}

export function toBuffer(value: string | Buffer): Buffer {
  return Buffer.isBuffer(value) ? value : Buffer.from(value, 'utf8');
}
