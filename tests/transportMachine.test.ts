import { describe, expect, it } from 'vitest';
import {
  clampCountInBeats,
  createInitialTransportState,
  transitionTransport,
} from '../shared/transportMachine';

describe('transportMachine', () => {
  it('runs a clean single-take recording cycle from IDLE -> COUNTDOWN -> RECORDING -> DONE', () => {
    let st = createInitialTransportState(3, 1);
    st = transitionTransport(st, { type: 'START_COUNTDOWN', beats: 3 });
    expect(st.phase).toBe('COUNTDOWN');
    expect(st.countInRemaining).toBe(3);

    const cid = st.cycleId;
    st = transitionTransport(st, { type: 'COUNTDOWN_TICK', cycleId: cid });
    expect(st.countInRemaining).toBe(2);

    st = transitionTransport(st, { type: 'RECORD_STARTED', cycleId: cid });
    expect(st.phase).toBe('RECORDING');

    st = transitionTransport(st, { type: 'FINISH_TAKE' });
    expect(st.phase).toBe('SAVING');
    st = transitionTransport(st, { type: 'FINISH_OK', cycleId: st.cycleId });
    expect(st.phase).toBe('DONE');
    expect(st.takeNumber).toBe(2);
  });

  it('ignores stale countdown ticks and coalesces rapid repeated RESTARTs safely', () => {
    let st = createInitialTransportState(5, 1);
    st = transitionTransport(st, { type: 'START_COUNTDOWN', beats: 5 });
    const oldCycle = st.cycleId;

    // Rapid restart #1
    st = transitionTransport(st, { type: 'RESTART', beats: 5 });
    const r1Cycle = st.cycleId;
    expect(st.phase).toBe('RESTARTING');

    // Old countdown tick arrives late -> must be ignored
    const afterStaleTick = transitionTransport(st, { type: 'COUNTDOWN_TICK', cycleId: oldCycle });
    expect(afterStaleTick).toEqual(st);

    // Rapid restart #2 before bridge finishes #1
    st = transitionTransport(st, { type: 'RESTART', beats: 3 });
    const r2Cycle = st.cycleId;
    expect(r2Cycle).toBeGreaterThan(r1Cycle);
    expect(st.restartsInSession).toBe(2);

    // Late bridge ack for #1 must be ignored
    const afterStaleAck = transitionTransport(st, {
      type: 'RESTART_BRIDGE_DONE',
      cycleId: r1Cycle,
      beats: 5,
    });
    expect(afterStaleAck.phase).toBe('RESTARTING');

    // Current bridge ack for #2 transitions cleanly to COUNTDOWN(3)
    st = transitionTransport(st, {
      type: 'RESTART_BRIDGE_DONE',
      cycleId: r2Cycle,
      beats: 3,
    });
    expect(st.phase).toBe('COUNTDOWN');
    expect(st.countInTotal).toBe(3);
    expect(st.countInRemaining).toBe(3);
  });

  it('clamps custom count-in beats between 1 and 16', () => {
    expect(clampCountInBeats(0)).toBe(1);
    expect(clampCountInBeats(50)).toBe(16);
    expect(clampCountInBeats(5.4)).toBe(5);
    expect(clampCountInBeats(NaN)).toBe(3);
  });
});
