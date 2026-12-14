import { vi, describe, it, expect } from "vitest";
import { GameFactory, gameinfo } from "@abstractplay/gameslib";
import { GameNode } from "../../components/Lab/GameTree";
import { processNewMove } from "./gameStuff";

vi.mock("react-toastify", () => ({ toast: vi.fn() }));

vi.mock("../../stores", () => ({
  useStore: { getState: () => ({ users: {} }) },
}));

vi.mock("./exploration", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    saveLabExploration: vi.fn(),
  };
});

vi.mock("./misc", () => ({
  resolveRenderLabels: (render) => render,
  setStatus: vi.fn(),
}));

vi.mock("../engineMoveResults", () => ({
  buildEngineMoveResults: vi.fn(() => []),
}));

const game = {
  metaGame: "residuel",
  simultaneous: false,
  noMoves: false,
  canExplore: true,
  gameOver: false,
  players: [
    { id: "lab-p0", name: "P1" },
    { id: "lab-p1", name: "P2" },
  ],
};

function firstFootprint(engine) {
  const mv = engine.moves().find((m) => m !== "pass");
  if (!mv) throw new Error("no footprint");
  return mv;
}

function coordsForCell(engine, cell) {
  const [col, row] = engine.algebraic2coords(cell);
  return { row, col };
}

describe.skipIf(!gameinfo.has("residuel"))("residuel lab first-move variation", () => {
  it("commits a sibling opening after a partial selection on another hex", () => {
    const rootState = GameFactory("residuel").serialize();
    const root = new GameNode(null, "", rootState, 0);
    const mainEngine = GameFactory("residuel", rootState);
    const mainMove = firstFootprint(mainEngine);
    mainEngine.move(mainMove);
    const exploration = [root, new GameNode(null, mainMove, mainEngine.serialize(), 1)];

    const focus = { moveNumber: 0, exPath: [], canExplore: true };
    const partialMoveRenderRef = { current: false };
    const gameRef = { current: { ...game, state: mainEngine.serialize() } };
    const movesRef = { current: [] };
    const statusRef = { current: {} };
    const errorMessageRef = { current: "" };
    const engineRef = { current: GameFactory("residuel", rootState) };

    const options = GameFactory("residuel", rootState)
      .moves()
      .filter((m) => m !== "pass");
    const altMove = options.find((m) => m !== mainMove);
    if (!altMove) throw new Error("need two distinct opening footprints");
    const altFirstCell = altMove.split(",")[0];

    const moveSetter = vi.fn();

    const atRoot = GameFactory("residuel", rootState);
    const { row, col } = coordsForCell(atRoot, altFirstCell);
    const partialClick = atRoot.handleClick("", row, col);

    processNewMove(
      { ...partialClick, rendered: "" },
      focus,
      gameRef,
      movesRef,
      statusRef,
      exploration,
      errorMessageRef,
      partialMoveRenderRef,
      vi.fn(),
      engineRef,
      vi.fn(),
      vi.fn(),
      moveSetter,
      null,
      (k) => k
    );

    expect(moveSetter).toHaveBeenCalled();
    expect(partialMoveRenderRef.current).toBe(true);
    expect(exploration[0].children).toHaveLength(0);

    const fullValidate = GameFactory("residuel", rootState).validateMove(altMove);
    processNewMove(
      {
        valid: fullValidate.valid,
        complete: fullValidate.complete,
        move: altMove,
        rendered: partialClick.move,
      },
      focus,
      gameRef,
      movesRef,
      statusRef,
      exploration,
      errorMessageRef,
      partialMoveRenderRef,
      vi.fn(),
      engineRef,
      vi.fn(),
      vi.fn(),
      moveSetter,
      null,
      (k) => k
    );

    expect(exploration[0].children).toHaveLength(1);
    expect(exploration[0].children[0].move).toBeTruthy();
    expect(partialMoveRenderRef.current).toBe(false);
  });
});