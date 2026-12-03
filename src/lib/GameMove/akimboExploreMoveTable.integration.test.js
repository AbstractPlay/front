/**
 * Prod replay from feedback ca3a57d7 (DynamoDB game d4774ae1…, Gatsby exploration).
 */
import { describe, expect, it } from "vitest";
import { GameFactory } from "@abstractplay/gameslib";
import { GameNode } from "../../components/GameMove/GameTree";
import { applyPlayerSessionFields } from "./gameStuff";
import { mergeExploration } from "./exploration";
import {
  filterPathCellsForSeat,
  resolveMoveTablePlayerSeats,
} from "./moveTablePathCells";
import { resolveMoveTableLayout } from "./moveTableLayout";
import { isIdleMainlineExplorationTip, moveCellsFromVariationChoices, collectVariationChoices } from "./moveTreeVariations";
import { assertGameMoveReplayBundle } from "./replay/bundleFormat";
import akimboCa3a57d from "./fixtures/replays/akimbo-ca3a57d.json";

const GATSBY_ID = "6b518a3f-7f63-47b8-b92b-a04792fba8e7";
const TIP_MOVE = 80;

function buildMainLineGameNodes(metaGame, stateStr) {
  const tmpEngine = GameFactory(metaGame, stateStr);
  const history = [];
  while (true) {
    history.unshift(
      new GameNode(
        null,
        tmpEngine.lastmove ?? "",
        null,
        tmpEngine.gameover ? "" : tmpEngine.currplayer - 1,
      ),
    );
    tmpEngine.stack.pop();
    tmpEngine.gameover = false;
    tmpEngine.winner = [];
    if (tmpEngine.stack.length === 0) break;
    tmpEngine.load();
  }
  for (let i = 0; i < history.length; i++) {
    const eng = GameFactory(metaGame, stateStr);
    eng.stack = eng.stack.slice(0, i + 1);
    eng.load();
    history[i].state = eng.cheapSerialize();
  }
  return history;
}

function buildPathAtTip(exploration, focus, gameOver) {
  const path = [];
  if (isIdleMainlineExplorationTip(focus, exploration, gameOver)) {
    return path;
  }
  for (
    let i = 1;
    i <=
    (exploration[focus.moveNumber].children.length > 0
      ? focus.moveNumber
      : exploration.length - 1);
    i++
  ) {
    path.push([
      {
        move: exploration[i].move,
        path: { moveNumber: i, exPath: [] },
      },
    ]);
  }
  let node = exploration[focus.moveNumber];
  let exPath = [...(focus.exPath ?? [])];
  while (node && node.children.length > 0) {
    const next = [];
    for (let k = 0; k < node.children.length; k++) {
      const c = node.children[k];
      next.push({
        move: c.move,
        premove: c.premove,
        path: { moveNumber: focus.moveNumber, exPath: exPath.concat(k) },
      });
    }
    exPath = exPath.concat(0);
    path.push(next);
    if (next.length !== 1) break;
    node = node.children[0];
  }
  return path;
}

/** Game snapshot at DDB exploration anchor (80 plies on stack). */
function gameAtExplorationTip(bundle) {
  const eng = GameFactory(bundle.game.metaGame, bundle.game.state);
  eng.stack = eng.stack.slice(0, TIP_MOVE);
  eng.load();
  eng.gameover = false;
  eng.winner = [];
  const parsed = JSON.parse(eng.cheapSerialize());
  parsed.gameover = false;
  parsed.winner = [];
  for (const frame of parsed.stack ?? []) {
    frame.gameover = false;
    if (frame.winner) frame.winner = [];
  }
  return {
    ...bundle.game,
    state: JSON.stringify(parsed),
    gameOver: false,
    toMove: String(eng.currplayer - 1),
    winner: [],
  };
}

describe("akimbo ca3a57d prod replay", () => {
  it("parses committed fixture from feedback game id", () => {
    const bundle = assertGameMoveReplayBundle(akimboCa3a57d);
    expect(bundle.route.gameID).toBe("d4774ae1-2a6e-4968-9324-03f09cc7e211");
    expect(bundle.viewAs.playerId).toBe(GATSBY_ID);
    expect(bundle.explorationRows[0]?.move).toBe(TIP_MOVE);
    expect(
      bundle.explorationRows[0]?.tree.some((n) => n.move === "g11"),
    ).toBe(true);
  });

  it("ddb move-80 tip branches render on seat 1 (g11, h1)", () => {
    const bundle = assertGameMoveReplayBundle(akimboCa3a57d);
    const game = gameAtExplorationTip(bundle);
    const me = {
      id: GATSBY_ID,
      settings: bundle.viewAs.settings,
    };
    applyPlayerSessionFields(game, me, false);

    const exploration = buildMainLineGameNodes(game.metaGame, game.state);
    mergeExploration(
      game,
      exploration,
      [bundle.explorationRows[0]],
      me,
      () => {},
      { current: "" },
    );

    const tipNode = exploration.at(-1);
    expect(tipNode.children.map((c) => c.move).sort()).toEqual(
      ["g11", "h1"].sort(),
    );

    const focus = { moveNumber: exploration.length - 1, exPath: [] };
    const path = buildPathAtTip(exploration, focus, false);
    const layout = resolveMoveTableLayout({
      game: { numPlayers: game.numPlayers, simultaneous: false },
    });
    const seats = resolveMoveTablePlayerSeats(
      { players: game.players, toMove: game.toMove },
      me,
    );

    const tipIdx = path.length - 1;
    const branchRow = path[tipIdx];
    expect(branchRow.map((c) => c.move).sort()).toEqual(["g11", "h1"].sort());

    expect(
      filterPathCellsForSeat(branchRow, {
        seatIdx: 0,
        movenum: tipIdx,
        layout,
        playerSeat: seats.playerSeat,
        toMoveSeat: seats.toMoveSeat,
      }),
    ).toHaveLength(0);
    expect(
      filterPathCellsForSeat(branchRow, {
        seatIdx: 1,
        movenum: tipIdx,
        layout,
        playerSeat: seats.playerSeat,
        toMoveSeat: seats.toMoveSeat,
      })
        .map((c) => c.move)
        .sort(),
    ).toEqual(["g11", "h1"].sort());
  });

  it("includes focused line in variation substitution (g4 blank follow-up class)", () => {
    const exploration = [
      { move: "" },
      { move: "a" },
      { move: "b", children: [] },
    ];
    exploration[2].children = [{ move: "c" }, { move: "d" }];
    const focus = { moveNumber: 2, exPath: [0] };
    const { choices } = collectVariationChoices(focus, exploration, {
      gameOver: false,
    });
    const cells = moveCellsFromVariationChoices(
      exploration,
      choices,
      focus,
      ({ movePath, isFocus }) => (isFocus ? "focus" : "alt"),
    );
    expect(cells.some((c) => c.move === "c")).toBe(true);
  });
});