/**
 * Deterministic state machine for CoverFlow's strict single-clean-take recording cycle.
 * Pure TypeScript so it is 100% unit-testable and immune to React re-render races.
 */

export type TransportPhase =
  | 'IDLE'
  | 'PREPARING'
  | 'COUNTDOWN'
  | 'RECORDING'
  | 'STOPPED'
  | 'RESTARTING'
  | 'SAVING'
  | 'DONE';

export interface TransportState {
  phase: TransportPhase;
  /** Monotonically incremented on every start/restart/stop to cancel stale async ticks */
  cycleId: number;
  countInTotal: number;
  countInRemaining: number;
  takeNumber: number;
  lastError?: string;
  restartsInSession: number;
}

export type TransportEvent =
  | { type: 'PREPARE' }
  | { type: 'PREPARE_OK' }
  | { type: 'PREPARE_FAIL'; error: string }
  | { type: 'START_COUNTDOWN'; beats: number }
  | { type: 'COUNTDOWN_TICK'; cycleId: number }
  | { type: 'RECORD_STARTED'; cycleId: number }
  | { type: 'STOP' }
  | { type: 'RESTART'; beats: number }
  | { type: 'RESTART_BRIDGE_DONE'; cycleId: number; beats: number }
  | { type: 'RESTART_BRIDGE_FAIL'; cycleId: number; error: string }
  | { type: 'FINISH_TAKE' }
  | { type: 'FINISH_OK'; cycleId: number }
  | { type: 'FINISH_FAIL'; cycleId: number; error: string }
  | { type: 'RESET_IDLE' };

export function clampCountInBeats(beats: number): number {
  if (!Number.isFinite(beats)) return 3;
  return Math.max(1, Math.min(16, Math.round(beats)));
}

export function createInitialTransportState(countInBeats = 3, takeNumber = 1): TransportState {
  const safe = clampCountInBeats(countInBeats);
  return {
    phase: 'IDLE',
    cycleId: 0,
    countInTotal: safe,
    countInRemaining: 0,
    takeNumber: Math.max(1, takeNumber),
    restartsInSession: 0,
  };
}

export function transitionTransport(state: TransportState, event: TransportEvent): TransportState {
  switch (event.type) {
    case 'PREPARE':
      return {
        ...state,
        phase: 'PREPARING',
        cycleId: state.cycleId + 1,
        countInRemaining: 0,
        lastError: undefined,
      };

    case 'PREPARE_OK':
      if (state.phase !== 'PREPARING') return state;
      return { ...state, phase: 'IDLE', lastError: undefined };

    case 'PREPARE_FAIL':
      if (state.phase !== 'PREPARING') return state;
      return { ...state, phase: 'IDLE', lastError: event.error };

    case 'START_COUNTDOWN': {
      const beats = clampCountInBeats(event.beats);
      return {
        ...state,
        phase: 'COUNTDOWN',
        cycleId: state.cycleId + 1,
        countInTotal: beats,
        countInRemaining: beats,
        lastError: undefined,
      };
    }

    case 'COUNTDOWN_TICK': {
      // Ignore stale ticks from canceled countdown cycles
      if (state.phase !== 'COUNTDOWN' || event.cycleId !== state.cycleId) {
        return state;
      }
      const next = Math.max(0, state.countInRemaining - 1);
      return { ...state, countInRemaining: next };
    }

    case 'RECORD_STARTED': {
      if (event.cycleId !== state.cycleId) return state;
      if (state.phase !== 'COUNTDOWN' && state.phase !== 'IDLE' && state.phase !== 'STOPPED') {
        return state;
      }
      return {
        ...state,
        phase: 'RECORDING',
        countInRemaining: 0,
        lastError: undefined,
      };
    }

    case 'STOP': {
      if (state.phase === 'SAVING' || state.phase === 'DONE') return state;
      return {
        ...state,
        phase: 'STOPPED',
        cycleId: state.cycleId + 1,
        countInRemaining: 0,
      };
    }

    case 'RESTART': {
      const beats = clampCountInBeats(event.beats);
      // Coalesce rapid restarts safely: always bump cycleId so previous timers/bridges abort
      return {
        ...state,
        phase: 'RESTARTING',
        cycleId: state.cycleId + 1,
        countInTotal: beats,
        countInRemaining: 0,
        restartsInSession: state.restartsInSession + 1,
        lastError: undefined,
      };
    }

    case 'RESTART_BRIDGE_DONE': {
      if (state.phase !== 'RESTARTING' || event.cycleId !== state.cycleId) {
        return state;
      }
      const beats = clampCountInBeats(event.beats);
      return {
        ...state,
        phase: 'COUNTDOWN',
        countInTotal: beats,
        countInRemaining: beats,
        lastError: undefined,
      };
    }

    case 'RESTART_BRIDGE_FAIL': {
      if (state.phase !== 'RESTARTING' || event.cycleId !== state.cycleId) {
        return state;
      }
      return {
        ...state,
        phase: 'STOPPED',
        countInRemaining: 0,
        lastError: event.error,
      };
    }

    case 'FINISH_TAKE': {
      if (state.phase === 'SAVING' || state.phase === 'DONE') return state;
      return {
        ...state,
        phase: 'SAVING',
        cycleId: state.cycleId + 1,
        countInRemaining: 0,
        lastError: undefined,
      };
    }

    case 'FINISH_OK': {
      if (state.phase !== 'SAVING' || event.cycleId !== state.cycleId) {
        return state;
      }
      return {
        ...state,
        phase: 'DONE',
        takeNumber: state.takeNumber + 1,
        countInRemaining: 0,
      };
    }

    case 'FINISH_FAIL': {
      if (state.phase !== 'SAVING' || event.cycleId !== state.cycleId) {
        return state;
      }
      return {
        ...state,
        phase: 'STOPPED',
        lastError: event.error,
      };
    }

    case 'RESET_IDLE':
      return {
        ...state,
        phase: 'IDLE',
        cycleId: state.cycleId + 1,
        countInRemaining: 0,
        lastError: undefined,
      };

    default:
      return state;
  }
}
