// Bidirectional monotonic sequence buffer for reconnect resume with zero duplicates and zero loss (SF-6 T002, D-2, R-environment-002.S1, TC-ENVIRONMENT-003).
import type { NodeStreamFrame, NodeStreamFrameKind } from '@fasrun/plugin-environment-common';

export interface OutboundFrameInput {
  readonly kind: Exclude<NodeStreamFrameKind, 'hello' | 'ack'>;
  readonly nodeId: string;
  readonly runId?: string;
  readonly timestamp?: string;
  readonly payload?: Record<string, unknown>;
}

export interface InboundAcceptResult {
  readonly accepted: boolean;
  readonly duplicate: boolean;
  readonly lastProcessedSeq: number;
}

export interface SequenceBufferState {
  readonly outboundSeq: number;
  readonly inboundLastProcessedSeq: number;
  readonly unackedCount: number;
}

export class SequenceStreamBuffer {
  private outboundSeq = 0;
  private inboundLastProcessedSeq = 0;
  private readonly unacked = new Map<number, NodeStreamFrame>();

  /** Allocates the next monotonic outbound sequence number and buffers the frame until acked. */
  nextOutbound(input: OutboundFrameInput, now = new Date()): NodeStreamFrame {
    const seq = ++this.outboundSeq;
    const frame: NodeStreamFrame = {
      seq,
      kind: input.kind,
      nodeId: input.nodeId,
      ...(input.runId !== undefined ? { runId: input.runId } : {}),
      timestamp: input.timestamp ?? now.toISOString(),
      payload: input.payload ?? {},
    };
    this.unacked.set(seq, frame);
    return frame;
  }

  /** Acknowledges all buffered outbound frames with `seq <= ackSeq`. */
  ackOutbound(ackSeq: number): number {
    let cleared = 0;
    for (const seq of this.unacked.keys()) {
      if (seq <= ackSeq) {
        this.unacked.delete(seq);
        cleared += 1;
      }
    }
    return cleared;
  }

  /** Returns all unacknowledged outbound frames with `seq > remoteLastAckedSeq` in ascending order. */
  getReplayFrames(remoteLastAckedSeq: number): readonly NodeStreamFrame[] {
    // A peer may retain a higher cursor after local sequence state was lost. It
    // cannot have acknowledged this buffer, so keep any locally queued frames.
    if (remoteLastAckedSeq > this.outboundSeq) {
      const pending = [...this.unacked.values()];
      this.unacked.clear();
      this.outboundSeq = remoteLastAckedSeq;
      for (const frame of pending) {
        const seq = ++this.outboundSeq;
        this.unacked.set(seq, { ...frame, seq });
      }
    }
    this.ackOutbound(remoteLastAckedSeq);
    return [...this.unacked.values()].filter((frame) => frame.seq > remoteLastAckedSeq).sort((a, b) => a.seq - b.seq);
  }

  /** Accepts an inbound sequenced frame idempotently, deduplicating any `seq <= lastProcessedSeq`. */
  acceptInbound(frame: NodeStreamFrame): InboundAcceptResult {
    if (frame.seq <= this.inboundLastProcessedSeq) {
      return {
        accepted: false,
        duplicate: true,
        lastProcessedSeq: this.inboundLastProcessedSeq,
      };
    }
    this.inboundLastProcessedSeq = frame.seq;
    return {
      accepted: true,
      duplicate: false,
      lastProcessedSeq: this.inboundLastProcessedSeq,
    };
  }

  getState(): SequenceBufferState {
    return {
      outboundSeq: this.outboundSeq,
      inboundLastProcessedSeq: this.inboundLastProcessedSeq,
      unackedCount: this.unacked.size,
    };
  }
}
