import { debounce } from "lodash";
import { saveExploration } from "./exploration";

export const SAVE_EXPLORATION_DEBOUNCE_MS = 2000;
export const SAVE_EXPLORATION_MAX_WAIT_MS = 8000;

/** @typedef {{ debounced: ReturnType<typeof debounce>, args: unknown[] | null, inFlight: Promise<void> | null }} ScheduleEntry */

/** @type {Map<string, ScheduleEntry>} */
const pending = new Map();

function scheduleKey(game, moveNumber) {
  return `${game.id}#${moveNumber}`;
}

/**
 * @param {string} key
 * @returns {Promise<void>}
 */
function runFlush(key) {
  const entry = pending.get(key);
  if (!entry?.args) {
    return Promise.resolve();
  }
  const args = entry.args;
  entry.args = null;
  const promise = Promise.resolve(saveExploration(...args)).finally(() => {
    if (entry.inFlight === promise) {
      entry.inFlight = null;
    }
  });
  entry.inFlight = promise;
  return promise;
}

/**
 * @param {string} key
 * @returns {ScheduleEntry}
 */
function getOrCreateEntry(key) {
  let entry = pending.get(key);
  if (!entry) {
    const debounced = debounce(
      () => {
        void runFlush(key);
      },
      SAVE_EXPLORATION_DEBOUNCE_MS,
      { trailing: true, maxWait: SAVE_EXPLORATION_MAX_WAIT_MS }
    );
    entry = { debounced, args: null, inFlight: null };
    pending.set(key, entry);
  }
  return entry;
}

/** Same argument list as {@link saveExploration}. */
export function scheduleSaveExploration(
  exploration,
  moveNumber,
  game,
  me,
  explorer,
  errorSetter,
  errorMessageRef,
  focus = undefined,
  navigate = undefined,
  commentJustAdded = false
) {
  if (!game?.id) {
    return;
  }
  const key = scheduleKey(game, moveNumber);
  const entry = getOrCreateEntry(key);
  entry.args = [
    exploration,
    moveNumber,
    game,
    me,
    explorer,
    errorSetter,
    errorMessageRef,
    focus,
    navigate,
    commentJustAdded,
  ];
  entry.debounced();
}

/**
 * Run pending debounced saves now. When `gameId` is set, only that game's keys flush.
 * @param {string | undefined} [gameId]
 */
export async function flushSaveExploration(gameId) {
  const keys = gameId
    ? [...pending.keys()].filter((k) => k.startsWith(`${gameId}#`))
    : [...pending.keys()];
  const promises = [];
  for (const key of keys) {
    const entry = pending.get(key);
    if (!entry) {
      continue;
    }
    entry.debounced.cancel();
    if (entry.args) {
      promises.push(runFlush(key));
    }
    if (entry.inFlight) {
      promises.push(entry.inFlight);
    }
  }
  await Promise.allSettled(promises);
}

/**
 * Flush then drop scheduler state (session unmount / game change).
 * @param {string | undefined} [gameId]
 */
export async function cancelSaveExplorationScheduler(gameId) {
  await flushSaveExploration(gameId);
  if (gameId) {
    for (const key of [...pending.keys()]) {
      if (key.startsWith(`${gameId}#`)) {
        const entry = pending.get(key);
        entry?.debounced.cancel();
        pending.delete(key);
      }
    }
  } else {
    for (const entry of pending.values()) {
      entry.debounced.cancel();
    }
    pending.clear();
  }
}

/** @internal Test-only reset */
export function resetSaveExplorationSchedulerForTests() {
  for (const entry of pending.values()) {
    entry.debounced.cancel();
  }
  pending.clear();
}