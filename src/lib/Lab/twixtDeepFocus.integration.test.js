import { describe, expect, it } from "vitest";
import { GameFactory } from "@abstractplay/gameslib";
import { GameNode } from "../../components/Lab/GameTree";
import playgroundFixture from "./fixtures/twixt-ca3a57d-playground.json";
import {
  getFocusNode,
  materializeFocusPathStates,
  normalizeSessionExploration,
  restoreSessionExploration,
} from "./exploration";

function buildMainLineHistory(metaGame, stateStr, gameOver, winner) {
  const tmpEngine = GameFactory(metaGame, stateStr);
  const history = [];
  while (true) {
    history.unshift(
      new GameNode(
        null,
        tmpEngine.lastmove ?? "",
        null,
        tmpEngine.gameover ? "" : tmpEngine.currplayer - 1
      )
    );
    if (gameOver && winner.length === 1) {
      history[0].outcome = winner[0] - 1;
    }
    tmpEngine.stack.pop();
    tmpEngine.gameover = false;
    tmpEngine.winner = [];
    if (tmpEngine.stack.length === 0) break;
    tmpEngine.load();
  }
  return history;
}

function walkExplorationPath(nodes, focus) {
  let cur = nodes[focus.moveNumber];
  const chain = [cur];
  for (const idx of focus.exPath) {
    cur = cur?.children?.[idx];
    if (!cur) break;
    chain.push(cur);
  }
  return chain;
}

describe("twixt deep playground focus (Lab)", () => {
  it("materializes a 36-step branch focus after lazy branch snapshots", () => {
    const { metaGame, state, exploration, focus } = playgroundFixture;
    const engine = GameFactory(metaGame, state);
    const game = {
      metaGame,
      state,
      simultaneous: false,
      gameOver: engine.gameover,
    };
    const history = buildMainLineHistory(
      metaGame,
      state,
      game.gameOver,
      engine.winner
    );
    const normalized = normalizeSessionExploration(history, exploration);
    restoreSessionExploration(history, metaGame, game, normalized);

    const chain = walkExplorationPath(history, focus);
    expect(chain).toHaveLength(focus.exPath.length + 1);
    for (const node of chain.slice(1)) {
      node.state = null;
    }

    expect(materializeFocusPathStates(history, game, focus)).toBe(true);
    const focusNode = getFocusNode(history, game, focus);
    expect(focusNode?.state).toBeTruthy();
    expect(() => GameFactory(metaGame, focusNode.state)).not.toThrow();
    expect(focusNode.move).toBe("d13");
  });
});