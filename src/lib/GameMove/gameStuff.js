import { GameFactory, gameinfo } from "@abstractplay/gameslib";
import {
  applyEffectiveFlags,
  blocksExplorationAutomoveForPieEven,
  sessionExplorationAllowed,
} from "../effectiveGameFlags";
import {
  isExplorer,
  canExploreMove,
  setCanPublish,
  setURL,
  getFocusNode,
  createEngineAtFocus,
  invalidateExplorationSpineStates,
  fixMoveOutcomes,
} from "./exploration";
import { scheduleSaveExploration } from "./saveExplorationScheduler";
import {
  explorationMoveContext,
  explorationEngineMoveOpts,
  isPartialExplorationMove,
} from "./explorationMoves";
import { apPerfRun } from "../apPerf.js";
import { resolveRenderLabels, setStatus } from "./misc";
import { GameNode } from "../../components/GameMove/GameTree";
import { cloneDeep } from "lodash";
import { toast } from "react-toastify";
import { useStore } from "../../stores";
import { formatPlayerDisplayName } from "../../components/Bots/botUtils";
import { buildEngineMoveResults } from "../engineMoveResults";
import { applyArenaSiteFieldsToGameRecord } from "../arena/arenaGameRecord.js";
import { buildRenderDisplayOpts } from "../displaySettings.js";
import { stackExpandingForRender } from "../renderOutput.js";
import { buildGameMoveRenderExtras } from "./renderExtras.js";
import {
  applyLivePartialPreview,
  partialMoveSeatFragment,
  shouldApplyLivePartialPreview,
} from "./livePartialMove.js";

/** Engine at tree focus; applies server partialMove at live tip when appropriate. */
export function buildLivePlayViewEngine(game, exploration, focus) {
  const engine = createEngineAtFocus(game, exploration, focus);
  let appliedPartial = false;
  if (shouldApplyLivePartialPreview(game, exploration, focus)) {
    appliedPartial = applyLivePartialPreview(
      engine,
      game.partialMove,
      game.numPlayers
    );
  }
  return { engine, appliedPartial };
}

/** me / canSubmit / canExplore from API game + logged-in user (no engine). */
export function applyPlayerSessionFields(game0, me, explorer) {
  game0.me = game0.players.findIndex((p) => me && p.id === me.id);
  if (game0.simultaneous) {
    game0.canSubmit =
      game0.toMove === "" || game0.me < 0 ? false : game0.toMove[game0.me];
    game0.canExplore = false;
  } else {
    game0.canSubmit =
      game0.toMove !== "" && me && game0.players[game0.toMove].id === me.id;
    game0.canExplore =
      sessionExplorationAllowed(game0) && isExplorer(explorer, me);
  }
  applyTeachingReviewPlayLocks(game0);
  if (game0.teachingMode === true) {
    game0.canPie = false;
  }
}

/** During teaching undo review, only keep/undo RPCs — hide move/pie/resign affordances. */
export function applyTeachingReviewPlayLocks(game0) {
  if (!game0?.teachingUndo) {
    return;
  }
  game0.canSubmit = false;
  game0.canExplore = false;
  game0.canPie = false;
}

export function populateMovesRefIfNeeded(game, movesRef, engineRef) {
  if (game.teachingUndo) {
    movesRef.current = null;
    return;
  }
  if (
    game.noMoves ||
    !(game.canSubmit || (!game.simultaneous && game.numPlayers === 2))
  ) {
    return;
  }
  const engine = engineRef.current;
  if (!engine) return;
  if (game.simultaneous) movesRef.current = engine.moves(game.me + 1);
  else movesRef.current = engine.moves();
}

/** True when API payload represents a completed game (not just clock metadata). */
export function isFinishedGameSnapshot(game) {
  if (!game) {
    return false;
  }
  return game.toMove === "" || game.gameEnded !== undefined;
}

/**
 * After a clock/metadata dbgame refresh, re-merge session fields without
 * rebuilding the exploration tree (fixes move UI when globalMe arrives late).
 */
export function syncGameSessionFromApi({
  game,
  priorGame,
  me,
  explorer,
  explorationRef,
  focusRef,
  focusSetter,
  movesRef,
  engineRef,
  gameRef,
}) {
  const merged = { ...game };
  merged.teachingMode = game.teachingMode;
  merged.teachingUndo = game.teachingUndo;
  merged.teachingPlyStart = game.teachingPlyStart;
  if (priorGame?.colors !== undefined) merged.colors = priorGame.colors;
  if (priorGame) {
    merged.canPie = priorGame.canPie;
    merged.stackExpanding = priorGame.stackExpanding;
    merged.seatNames = priorGame.seatNames;
    merged.moveResults = priorGame.moveResults;
    merged.variants = priorGame.variants;
    merged.name = priorGame.name;
    merged.hasNewChat = priorGame.hasNewChat;
    const incomingFinished =
      game.toMove === "" || game.gameEnded !== undefined;
    if (
      priorGame.gameOver !== undefined
      && !incomingFinished
    ) {
      merged.gameOver = priorGame.gameOver;
    }
  }
  if (game.toMove === "" || game.gameEnded !== undefined) {
    if (merged.gameEnded !== undefined) {
      merged.gameOver = true;
    } else if (merged.toMove === "") {
      const engine = GameFactory(merged.metaGame, merged.state);
      merged.gameOver = Boolean(engine?.gameover);
    }
  }
  applyPlayerSessionFields(merged, me, explorer);
  gameRef.current = merged;

  if (isFinishedGameSnapshot(merged) && merged.gameOver && focusRef.current && explorationRef.current?.nodes) {
    invalidateExplorationSpineStates(explorationRef.current.nodes);
    fixMoveOutcomes(explorationRef.current.nodes, focusRef.current.moveNumber);
  }

  const focus = focusRef.current;
  const nodes = explorationRef.current?.nodes;
  if (!focus || !nodes) return;

  const nextCanExplore = canExploreMove(merged, nodes, focus);
  const identityChanged =
    merged.me !== priorGame?.me || merged.canSubmit !== priorGame?.canSubmit;

  if (priorGame?.state !== game.state && nodes) {
    invalidateExplorationSpineStates(nodes);
  }

  if (identityChanged || nextCanExplore !== focus.canExplore) {
    const nextFocus = cloneDeep(focus);
    nextFocus.canExplore = nextCanExplore;
    focusSetter(nextFocus);
    populateMovesRefIfNeeded(merged, movesRef, engineRef);
  }
}

/**
 * Match Lab: render from the engine at move-tree focus (not the pre-setup session engine).
 */
export function syncPlayRenderToFocus(
  game,
  exploration,
  focus,
  {
    partialMoveRenderRef,
    engineRef,
    renderrepSetter,
    movesRef,
    statusRef,
    display,
    moveSetter,
    isPartialSimMove = false,
    loadMoves = true,
    updateMoveEntry = false,
  }
) {
  const users = useStore.getState().users;
  const { engine, appliedPartial } = buildLivePlayViewEngine(
    game,
    exploration,
    focus
  );
  partialMoveRenderRef.current = appliedPartial;
  engineRef.current = engine;

  const render = resolveRenderLabels(
    engine.render(
      buildRenderDisplayOpts(
        game.metaGame,
        display,
        buildGameMoveRenderExtras(game)
      )
    ),
    game.players,
    users
  );
  renderrepSetter(render);

  game.stackExpanding = stackExpandingForRender(
    game.metaGame,
    engine,
    render,
  );

  if (loadMoves && focus.canExplore && !game.noMoves) {
    if (game.simultaneous) {
      movesRef.current = engine.moves(game.me + 1);
    } else {
      movesRef.current = engine.moves();
    }
  }

  const statusPartialWire = appliedPartial
    ? partialMoveSeatFragment(game.partialMove, game.me, game.numPlayers)
    : "";
  setStatus(
    engine,
    game,
    appliedPartial || isPartialSimMove,
    statusPartialWire,
    statusRef.current
  );

  if (appliedPartial) {
    game.moveResults = buildEngineMoveResults(
      engine,
      game.players.map((p) => formatPlayerDisplayName(p, users))
    );
  }

  if (updateMoveEntry && moveSetter) {
    if (game.simultaneous) {
      moveSetter({
        ...engine.validateMove("", game.me + 1),
        rendered: "",
        move: "",
      });
    } else {
      moveSetter({ ...engine.validateMove(""), rendered: "", move: "" });
    }
  }

  return render;
}

export function setupGame(
  game0,
  gameRef,
  me,
  explorer,
  partialMoveRenderRef,
  renderrepSetter,
  engineRef,
  statusRef,
  movesRef,
  focusSetter,
  explorationRef,
  moveSetter,
  gameRecSetter,
  publishSetter,
  display,
  navigate
) {
  if (game0.state === undefined)
    throw new Error("Why no state? This shouldn't happen no more!");
  const engine = GameFactory(game0.metaGame, game0.state);
  const users = useStore.getState().users;
  const info = gameinfo.get(game0.metaGame);
  game0.name = info.name;
  applyEffectiveFlags(game0, engine, game0.metaGame);
  let newchat = false;
  if (me !== undefined && me !== null) {
    if (
      me.games !== undefined &&
      me.games !== null &&
      Array.isArray(me.games)
    ) {
      const meGame = me.games.find((g) => g.id === game0.id);
      if (meGame !== undefined) {
        newchat = (meGame.lastChat || 0) > (meGame.seen || 0);
      }
    }
  }
  game0.hasNewChat = newchat;
  if (game0.simultaneous) {
    moveSetter({
      ...engine.validateMove("", gameRef.current?.me + 1),
      rendered: "",
      move: "",
    });
  } else {
    moveSetter({ ...engine.validateMove(""), rendered: "", move: "" });
  }
  // eslint-disable-next-line no-prototype-builtins
  game0.canPie =
    game0.pie &&
    ((typeof engine.isPieTurn === "function" && engine.isPieTurn()) ||
      (typeof engine.isPieTurn !== "function" && engine.stack.length === 2)) &&
    // eslint-disable-next-line no-prototype-builtins
    (!game0.hasOwnProperty("pieInvoked") || game0.pieInvoked === false);
  game0.variants = engine.getVariants();

  if (game0.simultaneous && game0.toMove !== "") {
    applyLivePartialPreview(engine, game0.partialMove, game0.numPlayers);
  }
  // Must match engine before sessionExplorationAllowed (challenge noExplore is in-game only).
  game0.gameOver = engine.gameover;
  applyPlayerSessionFields(game0, me, explorer);
  if (game0.sharedPieces) {
    game0.seatNames = [];
    if (typeof engine.player2seat === "function") {
      for (let i = 1; i <= game0.numPlayers; i++) {
        game0.seatNames.push(engine.player2seat(i));
      }
    } else {
      for (let i = 1; i <= game0.numPlayers; i++) {
        game0.seatNames.push("P" + i.toString());
      }
    }
  }
  game0.moveResults = buildEngineMoveResults(
    engine,
    game0.players.map((p) => formatPlayerDisplayName(p, users)),
  );
  if (game0.moveResults.length === 0) {
    console.log("No chatlog function");
  }
  if (gameRef.current !== null && gameRef.current.colors !== undefined)
    game0.colors = gameRef.current.colors; // gets used when you submit a move.
  gameRef.current = game0;
  partialMoveRenderRef.current = false;

  // If the game is over, generate the game record
  // TODO: Add "event" and "round" should those ever be implemented.
  if (engine.gameover && engine.stack.length >= engine.numplayers) {
    gameRecSetter(
      applyArenaSiteFieldsToGameRecord(
        engine.genRecord({
          uid: game0.id,
          players: game0.players.map((p) => {
            return {
              name: p.name,
              uid: p.id,
            };
          }),
          unrated: !game0.rated,
          pied:
            "pieInvoked" in game0 && game0.pieInvoked
              ? game0.pieInvoked
              : undefined,
        }),
        game0
      )
    );
  }

  let history = [];
  // The following is no longer destructive.
  const tmpEngine = GameFactory(game0.metaGame, game0.state);
  game0.gameOver = tmpEngine.gameover || Boolean(game0.gameEnded);
  const winner = tmpEngine.winner;

  // If the game is over and gameEnded is not set, calculate it from the last move's timestamp
  if (game0.gameOver && !game0.gameEnded && tmpEngine.stack.length > 0) {
    const lastMove = tmpEngine.stack[tmpEngine.stack.length - 1];
    if (lastMove && lastMove._timestamp) {
      game0.gameEnded = new Date(lastMove._timestamp).getTime();
    }
  }
  while (true) {
    history.unshift(
      // state to be filled in on demand
      new GameNode(
        null,
        tmpEngine.lastmove,
        null,
        tmpEngine.gameover ? "" : tmpEngine.currplayer - 1
      )
    );
    if (
      game0.gameOver &&
      winner.length === 1 &&
      !game0.simultaneous &&
      game0.numPlayers === 2
    ) {
      history[0].outcome = winner[0] - 1;
    }
    tmpEngine.stack.pop();
    tmpEngine.gameover = false;
    tmpEngine.winner = [];
    if (tmpEngine.stack.length === 0) break;
    tmpEngine.load();
  }
  explorationRef.current = { gameID: game0.id, nodes: history };
  let focus0 = { moveNumber: history.length - 1, exPath: [] };
  focus0.canExplore = canExploreMove(
    gameRef.current,
    explorationRef.current.nodes,
    focus0
  );
  setCanPublish(game0, explorer, me, publishSetter);
  focusSetter(focus0);
  console.log(`(setupGame) ABOUT TO RERENDER! Display setting: ${display}`);
  syncPlayRenderToFocus(game0, explorationRef.current.nodes, focus0, {
    partialMoveRenderRef,
    engineRef,
    renderrepSetter,
    movesRef,
    statusRef,
    display,
    isPartialSimMove: game0.simultaneous && !game0.canSubmit,
    loadMoves:
      !game0.noMoves &&
      (game0.canSubmit || (!game0.simultaneous && game0.numPlayers === 2)),
  });
  setURL(explorationRef.current.nodes, focus0, game0, navigate);
}

function doView(
  me,
  game,
  move,
  explorer,
  exploration,
  focus,
  errorMessageRef,
  errorSetter,
  focusSetter,
  moveSetter,
  partialMoveRenderRef,
  renderrepSetter,
  engineRef,
  movesRef,
  statusRef,
  settings,
  navigate,
  t
) {
  let gameEngineTmp = apPerfRun("explore.doView.createEngine", () =>
    createEngineAtFocus(game, exploration, focus)
  );
  let node = getFocusNode(exploration, game, focus);
  let simMove = false;
  let m = move.move || "";
  if (game.simultaneous) {
    simMove = true;
    m = game.players.map((p) => (p.id === me.id ? m : "")).join(",");
  }
  const moveContext = explorationMoveContext(game);
  const partialMove = isPartialExplorationMove(gameEngineTmp, m, {
    userCompleted: move.complete === 1,
    ...moveContext,
  });
  const exploringPartial = partialMove || (simMove && move.complete !== 1);
  let newfocus = cloneDeep(focus);
  let moves;
  try {
    apPerfRun("explore.doView.engineMove", () => {
      gameEngineTmp.move(m, explorationEngineMoveOpts(exploringPartial || simMove));
      if (!exploringPartial && focus.canExplore && !game.noMoves) {
        moves = gameEngineTmp.moves();
      }
      if (
        !exploringPartial &&
        focus.canExplore &&
        (game.automove || game.autopass) &&
        isExplorer(explorer, me)
      ) {
        let automoved = false;
        while (
          moves.length === 1 &&
          (game.automove || moves[0] === "pass") &&
          !blocksExplorationAutomoveForPieEven(game, gameEngineTmp) &&
          !gameEngineTmp.__noAutomove
        ) {
          automoved = true;
          if (
            !game.gameOver ||
            !gameEngineTmp.sameMove(m, exploration[newfocus.moveNumber + 1].move)
          ) {
            const pos = node.AddChild(m, gameEngineTmp);
            newfocus.exPath.push(pos);
            node = node.children[pos];
          } else {
            newfocus = { moveNumber: newfocus.moveNumber + 1, exPath: [] };
            node = getFocusNode(exploration, game, newfocus);
          }
          m = moves[0];
          gameEngineTmp.move(
            m,
            explorationEngineMoveOpts(exploringPartial || simMove)
          );
          moves = gameEngineTmp.moves();
        }
        if (automoved) {
          toast(t("AutoMoveToast"));
        }
      }
    });
  } catch (err) {
    if (err.name === "UserFacingError") {
      errorMessageRef.current = `doView UserFacingError error with error ${err.client}`;
    } else {
      errorMessageRef.current = `doView error with error ${err.message}`;
    }
    errorSetter(true);
    return;
  }
  move.rendered = m;
  setStatus(
    gameEngineTmp,
    game,
    exploringPartial || simMove,
    simMove ? move.move : m,
    statusRef.current
  );
  if (!exploringPartial && m.length > 0) {
    apPerfRun("explore.doView.treeAndFocus", () => {
      if (
        !game.gameOver ||
        !(
          newfocus.exPath.length === 0 &&
          gameEngineTmp.sameMove(m, exploration[newfocus.moveNumber + 1].move)
        )
      ) {
        const pos = node.AddChild(simMove ? move.move : m, gameEngineTmp);
        if (game.gameOver) fixMoveOutcomes(exploration, newfocus.moveNumber + 1);
        newfocus.exPath.push(pos);
        scheduleSaveExploration(
          exploration,
          newfocus.moveNumber + 1,
          game,
          me,
          explorer,
          errorSetter,
          errorMessageRef,
          newfocus,
          navigate
        );
      } else {
        newfocus = { moveNumber: newfocus.moveNumber + 1, exPath: [] };
      }
      newfocus.canExplore = canExploreMove(game, exploration, newfocus);
      focusSetter(newfocus);
    });
    if (game.simultaneous) {
      moveSetter({
        ...gameEngineTmp.validateMove("", game.me + 1),
        rendered: "",
        move: "",
      });
    } else {
      moveSetter({ ...gameEngineTmp.validateMove(""), rendered: "", move: "" });
    }

    if (newfocus.canExplore && !game.noMoves) {
      movesRef.current = moves;
    }
  } else {
    moveSetter(move);
  }
  partialMoveRenderRef.current = exploringPartial;
  // console.log('setting renderrep 1');
  engineRef.current = gameEngineTmp;
  console.log(
    `(doView) ABOUT TO RERENDER! Display setting: ${settings?.display}`
  );
  const rawRep = apPerfRun("explore.doView.gameslibRender", () =>
    gameEngineTmp.render(
      buildRenderDisplayOpts(game.metaGame, settings?.display, {
        ...buildGameMoveRenderExtras(game),
        ...move.opts,
      })
    )
  );
  renderrepSetter(
    apPerfRun("explore.doView.resolveLabels", () =>
      resolveRenderLabels(rawRep, game.players, useStore.getState().users)
    )
  );
  setURL(exploration, newfocus, game, navigate);
}

export function processNewMove(
  newmove,
  explorer,
  me,
  focus,
  gameRef,
  movesRef,
  statusRef,
  exploration,
  errorMessageRef,
  partialMoveRenderRef,
  renderrepSetter,
  engineRef,
  errorSetter,
  focusSetter,
  moveSetter,
  settings,
  navigate,
  t
) {
  if (gameRef.current?.teachingUndo) {
    return;
  }
  // if the move is complete, partial and renderable, or a UI-only update (e.g. scrollbar)
  if (
    (newmove.valid && newmove.complete > 0 && newmove.move !== "") ||
    (newmove.canrender === true &&
      (newmove.move !== "" || newmove.opts !== undefined))
  ) {
    doView(
      me,
      gameRef.current,
      newmove,
      explorer,
      exploration,
      focus,
      errorMessageRef,
      errorSetter,
      focusSetter,
      moveSetter,
      partialMoveRenderRef,
      renderrepSetter,
      engineRef,
      movesRef,
      statusRef,
      settings,
      navigate,
      t
    );
  }
  // if the user is starting a new move attempt, it isn't yet renderable and the current render is for a partial move, go back to showing the current position
  else if (
    partialMoveRenderRef.current &&
    newmove.move !== undefined &&
    !newmove.move.startsWith(newmove.rendered)
  ) {
    let gameEngineTmp = createEngineAtFocus(
      gameRef.current,
      exploration,
      focus
    );
    partialMoveRenderRef.current = false;
    setStatus(gameEngineTmp, gameRef.current, false, "", statusRef.current);
    if (focus.canExplore && !gameRef.current.noMoves)
      movesRef.current = gameEngineTmp.moves();
    engineRef.current = gameEngineTmp;
    console.log(
      `(processNewMove) ABOUT TO RERENDER! Display setting: ${settings?.display}`
    );
    renderrepSetter(
      resolveRenderLabels(
        gameEngineTmp.render(
          buildRenderDisplayOpts(
            gameRef.current.metaGame,
            settings?.display,
            buildGameMoveRenderExtras(gameRef.current)
          )
        ),
        gameRef.current.players,
        useStore.getState().users
      )
    );
    newmove.rendered = "";
    moveSetter(newmove);
  } else {
    moveSetter(newmove); // not renderable yet
  }
}

export const populateChecked = (gameRef, engineRef, t, setter) => {
  const hideSpoilers =
    useStore.getState().globalMe?.settings?.all?.hideSpoilers;
  if (hideSpoilers && !gameRef.current?.gameOver) {
    setter("");
    return;
  }
  if (gameRef.current?.canCheck) {
    const inCheckArr = engineRef.current.inCheck();
    if (inCheckArr.length > 0) {
      let newstr = "";
      for (const n of inCheckArr) {
        newstr +=
          "<p>" +
          t("InCheck", {
            player: formatPlayerDisplayName(
              gameRef.current.players[n - 1],
              useStore.getState().users
            ),
          }) +
          "</p>";
      }
      setter(newstr);
    } else {
      setter("");
    }
  } else {
    setter("");
  }
};
