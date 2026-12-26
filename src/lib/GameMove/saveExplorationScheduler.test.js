import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SAVE_EXPLORATION_DEBOUNCE_MS,
  SAVE_EXPLORATION_MAX_WAIT_MS,
  flushSaveExploration,
  resetSaveExplorationSchedulerForTests,
  scheduleSaveExploration,
} from "./saveExplorationScheduler";

vi.mock("./exploration", () => ({
  saveExploration: vi.fn(() => Promise.resolve()),
}));

import { saveExploration } from "./exploration";

const gameA = { id: "game-a", metaGame: "hex", gameOver: false };
const gameB = { id: "game-b", metaGame: "hex", gameOver: false };
const noop = () => {};
const errRef = { current: "" };

function scheduleOnGame(game, moveNumber = 2) {
  scheduleSaveExploration(
    [],
    moveNumber,
    game,
    { id: "u1" },
    true,
    noop,
    errRef
  );
}

describe("saveExplorationScheduler", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetSaveExplorationSchedulerForTests();
    saveExploration.mockClear();
  });

  afterEach(() => {
    resetSaveExplorationSchedulerForTests();
    vi.useRealTimers();
  });

  it("coalesces rapid schedules for the same game and move into one save", async () => {
    for (let i = 0; i < 10; i += 1) {
      scheduleOnGame(gameA);
    }
    await vi.advanceTimersByTimeAsync(SAVE_EXPLORATION_DEBOUNCE_MS);
    expect(saveExploration).toHaveBeenCalledTimes(1);
  });

  it("flushes immediately on flushSaveExploration without waiting full debounce", async () => {
    scheduleOnGame(gameA);
    const flushPromise = flushSaveExploration("game-a");
    await flushPromise;
    expect(saveExploration).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(SAVE_EXPLORATION_DEBOUNCE_MS);
    expect(saveExploration).toHaveBeenCalledTimes(1);
  });

  it("does not coalesce different games or move numbers", async () => {
    scheduleOnGame(gameA, 2);
    scheduleOnGame(gameB, 2);
    scheduleOnGame(gameA, 3);
    await flushSaveExploration();
    expect(saveExploration).toHaveBeenCalledTimes(3);
  });

  it("forces flush under continuous scheduling via maxWait", async () => {
    const tick = SAVE_EXPLORATION_DEBOUNCE_MS - 100;
    let elapsed = 0;
    while (elapsed < SAVE_EXPLORATION_MAX_WAIT_MS + SAVE_EXPLORATION_DEBOUNCE_MS) {
      scheduleOnGame(gameA);
      await vi.advanceTimersByTimeAsync(tick);
      elapsed += tick;
    }
    expect(saveExploration.mock.calls.length).toBeGreaterThanOrEqual(1);
  });

  it("uses latest args at flush time", async () => {
    const exploration = [{ n: 1 }];
    scheduleSaveExploration(
      exploration,
      2,
      gameA,
      { id: "u1" },
      true,
      noop,
      errRef
    );
    exploration.push({ n: 2 });
    await flushSaveExploration("game-a");
    expect(saveExploration).toHaveBeenCalledTimes(1);
    expect(saveExploration.mock.calls[0][0]).toBe(exploration);
    expect(saveExploration.mock.calls[0][0]).toHaveLength(2);
  });
});