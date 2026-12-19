export interface CommentsProgressState {
  phase: string;
  current: number;
  total: number;
  logs: string[];
  running: boolean;
}

let state: CommentsProgressState = {
  phase: "idle",
  current: 0,
  total: 0,
  logs: [],
  running: false,
};

let startedAt = 0;

export function resetCommentsProgress() {
  startedAt = Date.now();
  state = { phase: "idle", current: 0, total: 0, logs: [], running: true };
}

export function getCommentsProgress(): CommentsProgressState {
  return { ...state, logs: [...state.logs] };
}

export function setCommentsProgress(
  phase: string,
  current?: number,
  total?: number
) {
  state.phase = phase;
  if (current !== undefined) state.current = current;
  if (total !== undefined) state.total = total;
}

export function addCommentsLog(msg: string) {
  const elapsed = Math.max(0, Math.round((Date.now() - startedAt) / 1000));
  state.logs.push(`[+${elapsed}s] ${msg}`);
  if (state.logs.length > 300) state.logs = state.logs.slice(-300);
}

export function finishCommentsProgress() {
  state.running = false;
  state.phase = "done";
}
