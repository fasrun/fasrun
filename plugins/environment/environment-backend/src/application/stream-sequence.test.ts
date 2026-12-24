// Unit tests for SequenceStreamBuffer reconnect replay and deduplication (SF-6 T002, D-2, TC-ENVIRONMENT-003).
import { describe, expect, it } from 'vitest';
import { SequenceStreamBuffer } from './stream-sequence.js';

describe('SequenceStreamBuffer (D-2, TC-ENVIRONMENT-003)', () => {
  it('TC-ENVIRONMENT-003 resumes above a higher peer cursor without dropping locally queued frames', () => {
    const sender = new SequenceStreamBuffer();
    sender.nextOutbound({ kind: 'status', nodeId: 'nod_1' });
    sender.nextOutbound({ kind: 'log', nodeId: 'nod_1' });
    expect(sender.getReplayFrames(42)).toMatchObject([
      { kind: 'status', seq: 43 },
      { kind: 'log', seq: 44 },
    ]);
    expect(sender.getReplayFrames(43)).toMatchObject([{ kind: 'log', seq: 44 }]);
    expect(sender.nextOutbound({ kind: 'question', nodeId: 'nod_1' }).seq).toBe(45);
  });

  it('assigns monotonic outbound seq, replays unacked frames after remoteLastAckedSeq, and deduplicates inbound frames', () => {
    const sender = new SequenceStreamBuffer();
    const receiver = new SequenceStreamBuffer();

    const f1 = sender.nextOutbound({ kind: 'dispatch', nodeId: 'nod_1', payload: { n: 1 } });
    const f2 = sender.nextOutbound({ kind: 'log', nodeId: 'nod_1', payload: { n: 2 } });
    const f3 = sender.nextOutbound({ kind: 'status', nodeId: 'nod_1', payload: { n: 3 } });

    expect([f1.seq, f2.seq, f3.seq]).toEqual([1, 2, 3]);
    expect(sender.getState().unackedCount).toBe(3);

    // Receiver processes f1 and f2, then disconnects before its ack(2) reaches sender (only ack(1) arrived)
    expect(receiver.acceptInbound(f1)).toEqual({ accepted: true, duplicate: false, lastProcessedSeq: 1 });
    expect(receiver.acceptInbound(f2)).toEqual({ accepted: true, duplicate: false, lastProcessedSeq: 2 });
    sender.ackOutbound(1);
    expect(sender.getState().unackedCount).toBe(2);

    // On reconnect, receiver reports lastProcessedSeq=2 -> sender replays ONLY f3 (and clears f2)
    const replay = sender.getReplayFrames(receiver.getState().inboundLastProcessedSeq);
    expect(replay.map((f) => f.seq)).toEqual([3]);
    expect(sender.getState().unackedCount).toBe(1);

    // If f2 were ever re-delivered, receiver idempotently drops it as duplicate
    expect(receiver.acceptInbound(f2)).toEqual({ accepted: false, duplicate: true, lastProcessedSeq: 2 });
    expect(receiver.acceptInbound(f3)).toEqual({ accepted: true, duplicate: false, lastProcessedSeq: 3 });

    sender.ackOutbound(3);
    expect(sender.getState().unackedCount).toBe(0);
  });
});
