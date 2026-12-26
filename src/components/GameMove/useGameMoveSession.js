import { useEffect, useState, useRef, useCallback, useMemo } from "react";
import { useViewportWidth } from "../../hooks/useViewportWidth";
import { useParams, useNavigate, useLocation, Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { render } from "@abstractplay/renderer";
import { cloneDeep, debounce } from "lodash";
import { API_ENDPOINT_OPEN } from "../../config";
import { apPerfRun } from "../../lib/apPerf.js";
import { callAuthApi, postAuthQueryKeepalive } from "../../lib/api";
import { anyOnClockPlayerTimedOut } from "../../lib/gameClockDisplay";
import {
  participantTimelossPollIntervalMs,
  shouldParticipantCallTimelossCheck,
  shouldParticipantPollTimeloss,
  shouldArenaTimelossBackupCall,
} from "../../lib/GameMove/participantTimelossPoll";
import { parseAuthResponse } from "../../lib/parseAuthResponse";
import { tournamentDetailPathFromGameRef } from "../../lib/tournamentRoutes";
import { ladderDetailPathFromGameRef } from "../../lib/ladderRoutes";
import { arenaLandingPath } from "../../lib/arena/arenaRoutes";
import { isArenaGame, resolveSubmitMoveQuery } from "../../lib/arena/arenaGame";
import { isArenaLaunchSyncWindow } from "../../lib/arena/arenaLaunchSync";
import { mergeArenaClockSync, resolveArenaClockStartAt, normalizeArenaClientGame, arenaSyncedNow } from "../../lib/arena/applyArenaClockSync";
import { submitNewChallenge } from "../../lib/submitNewChallenge";
import {
  maybeSyncInProgressCommentedFlag,
  runCheckTimeQuery,
} from "../../lib/GameMove/spectatorHousekeeping";
import { isUserChatComment } from "../../lib/GameMove/userChatComments";
import { gameinfo, GameFactory } from "@abstractplay/gameslib";
import {
  effectiveFlags,
  flagSetIncludes,
  sessionExplorationAllowed,
} from "../../lib/effectiveGameFlags";
import { Buffer } from "buffer";
import { getDisplayedRenderRepJson } from "../../lib/displayRenderRepJson";
import {
  exportBoardGif,
  exportCurrentBoardPng,
} from "../../lib/boardExport/exportBoard";
import {
  buildPathFrameOptions,
  getPathToFocus,
  MAX_GIF_FRAMES,
} from "../../lib/boardExport/enumeratePathFrames";
import { STATUS } from "react-joyride";
import { useStorageState } from "react-use-storage-state";
import { useGameCustomCss } from "../../hooks/useGameCustomCss";
import { toast } from "react-toastify";
import { nanoid } from "nanoid";
import { useStore } from "../../stores";
import { useMoveEntryDraft } from "../../lib/GameMove/useMoveEntryDraft";
import { completePartialMoveFromDraft } from "../../lib/GameMove/completePartialMove";
import { appendMovePartToDraft } from "../../lib/GameMove/moveEntryDraft";

// import helpers
import {
  isInterestingComment,
  resolveRenderLabels,
  setStatus,
} from "../../lib/GameMove/misc";
import {
  applyPlayerSessionFields,
  setupGame,
  syncGameSessionFromApi,
  syncPlayRenderToFocus,
  populateChecked,
  processNewMove,
  isFinishedGameSnapshot,
} from "../../lib/GameMove/gameStuff";
import { shouldCommitBoardRender } from "../../lib/GameMove/boardRenderCommit";
import {
  mergeExistingExploration,
  mergeExploration,
  mergePublicExploration,
  fixMoveOutcomes,
  analyzeExplorationForCommentedFlag,
  getFocusNode,
  createEngineAtFocus,
  isExplorer,
  canExploreMove,
  setURL,
  saveExploration,
  setCanPublish,
  mergePrivateExploration,
  getAllNodeComments,
  explorationTreeForSave,
} from "../../lib/GameMove/exploration";
import {
  cancelSaveExplorationScheduler,
  flushSaveExploration,
  scheduleSaveExploration,
} from "../../lib/GameMove/saveExplorationScheduler";
import {
  processNewSettings,
  setupColors,
  resolveDisplay,
} from "../../lib/GameMove/settings";
import {
  getAltDisplaysForMetaGame,
  nextDisplayOption,
} from "../../lib/Lab/settings";
import {
  readSessionDisplayOverride,
  writeSessionDisplayOverride,
  clearSessionDisplayOverride,
  markGameMovePageReload,
  isGameMovePageReload,
} from "../../lib/GameMove/sessionDisplay";
import { setRendererColourOpts } from "../../lib/setRendererColourOpts";
import { setGlyphMapOpt } from "../../lib/setGlyphMapOpt";
import {
  isCompositeRenderRep,
  primaryRenderRepForUi,
  stackExpandingForRender,
} from "../../lib/renderOutput";
import { renderLiveBoardLayers } from "../../lib/renderLiveBoardLayers";
import {
  buildRenderDisplayOpts,
  canCycleBoardDisplay,
  displaySettingEqual,
  normalizeDisplaySetting,
} from "../../lib/displaySettings.js";
import { buildGameMoveRenderExtras } from "../../lib/GameMove/renderExtras.js";
import { resolveInputMode } from "../../lib/inputModeSettings.js";
import { isLabSupportedGame } from "../../lib/Lab/buildGame";
import { launchLabFromExport } from "../../lib/Lab/storage";
import { serializeSessionExploration } from "../../lib/Lab/exploration";
import { buildStartPositionFromGameMoveSession } from "../../lib/challengeStartPosition";
import { getEffectiveColourContext } from "../../lib/effectiveColourContext";
import {
  isParticipant,
  isGameCompleted,
  isWatched,
  isHighlighted,
  isRecommended,
  recommendCountForMeta,
  toggleWatch,
  toggleHighlight,
  toggleRecommend,
} from "../../lib/playerGameMarks";
import { gameUpdateMatchesGame } from "../../lib/watchGames";
import { resolvePlayUiToMove } from "../../lib/GameMove/playUiToMove.js";
import {
  parseMoveNumberMismatch,
  submitMoveMismatchLooksApplied,
} from "../../lib/GameMove/submitMoveErrorRecovery.js";
import { submitMoveOpponentId } from "../../lib/GameMove/submitMoveOpponentId.js";
import { useGameMoveKeyboardNav } from "./useGameMoveKeyboardNav";
import {
  applyReplayBundleExploration,
  getEffectiveSessionMe,
  isReplayActive,
  maybeReplayOpenQuery,
  shouldIgnoreGameRefreshForReplay,
} from "../../lib/GameMove/replay/shimEntry.js";

import { PLAY_MOBILE_CHUNK_ORDER_DEFAULT } from "../../lib/GameMove/playMobileOrder";

export const defaultChunkOrder = PLAY_MOBILE_CHUNK_ORDER_DEFAULT;

/** True when setupGame must rebuild history (new move, state change, etc.). */
export function gamePlayfieldChanged(prev, next) {
  if (!prev || prev.id !== next.id) return true;
  if (prev.numMoves !== next.numMoves) return true;
  if (prev.toMove !== next.toMove) return true;
  if (prev.state !== next.state) return true;
  if (prev.partialMove !== next.partialMove) return true;
  if (prev.gameOver !== next.gameOver) return true;
  if (prev.gameEnded !== next.gameEnded) return true;
  if (prev.pieInvoked !== next.pieInvoked) return true;
  return false;
}

export function useGameMoveSession(props) {
  const moveBasePath = props.moveBasePath ?? "/move";
  const submitMoveQuery = props.submitMoveQuery ?? "submit_move";
  const arenaLiveClock = props.arenaLiveClock === true;
  const replayReady = props.replayReady !== false;
  const [dbgame, dbgameSetter] = useState(null);
  const [renderrep, renderrepSetter] = useState(null);
  const [rendered, setRendered] = useState([]);
  const [boardRenderIndex, setBoardRenderIndex] = useState(0);
  // The place in the tree the display is currently showing. If history, just the move number. If exploration, the move from which we are exploring and then the path through the tree.
  const [focus, focusSetter] = useState(null);
  const [move, moveSetter] = useState({
    move: "",
    valid: true,
    message: "",
    complete: 0,
    rendered: "",
  });
  const {
    moveDraftRef,
    moveDraft,
    setMoveDraft,
    textareaMode,
    setTextareaMode: setTextareaModeBase,
  } = useMoveEntryDraft(move);
  const [refresh, setRefresh] = useState(0);
  /** Display-only clock tick for arena Fischer countdown (must not trigger get_game). */
  const [liveClockNow, setLiveClockNow] = useState(() => Date.now());
  const [watchCount, watchCountSetter] = useState(0);
  const [marksBusy, marksBusySetter] = useState(false);
  const [locked, setLocked] = useState(false);
  const [error, errorSetter] = useState(false);
  const [tourState, tourStateSetter] = useState([]);
  const [showTour, showTourSetter] = useStorageState("joyride-play-show", true);
  const [startTour, startTourSetter] = useState(false);
  const [showSettings, showSettingsSetter] = useState(false);
  const [showMoveConfirm, showMoveConfirmSetter] = useState(false);
  const [showResignConfirm, showResignConfirmSetter] = useState(false);
  const [showPieConfirm, showPieConfirmSetter] = useState(false);
  const [showDeleteSubtreeConfirm, showDeleteSubtreeConfirmSetter] =
    useState(false);
  const [showPremoveConfirm, showPremoveConfirmSetter] = useState(false);
  const [pendingPremoveAction, pendingPremoveActionSetter] = useState(null); // { node, isChange }
  const [showTimeoutConfirm, showTimeoutConfirmSetter] = useState(false);
  const [showGameDetails, showGameDetailsSetter] = useState(false);
  const [showGameDump, showGameDumpSetter] = useState(false);
  const [showGameNote, showGameNoteSetter] = useState(false);
  const [playerPersonalNoteSubjectId, playerPersonalNoteSubjectIdSetter] =
    useState(null);
  const openPlayerPersonalNote = useCallback((subjectId) => {
    if (subjectId) {
      playerPersonalNoteSubjectIdSetter(subjectId);
    }
  }, []);
  const [showInject, showInjectSetter] = useState(false);
  const [injectedState, injectedStateSetter] = useState("");
  const [userSettings, userSettingsSetter] = useState();
  const [gameSettings, gameSettingsSetter] = useState();
  const [settings, settingsSetter] = useState(null);
  const [sessionDisplayOverride, sessionDisplayOverrideSetter] = useState(null);
  const sessionGameIDRef = useRef(null);
  const [rotIncrement, rotIncrementSetter] = useState(0);
  const [comments, commentsSetter] = useState([]);
  const [commentsTooLong, commentsTooLongSetter] = useState(false);
  const [submitting, submittingSetter] = useState(false);
  const [teachingBusy, teachingBusySetter] = useState(false);
  const [explorationFetched, explorationFetchedSetter] = useState(false);
  const globalMe = useStore((state) => state.globalMe);
  const sessionMe = useMemo(
    () => getEffectiveSessionMe(globalMe),
    [globalMe]
  );
  const [gameRec, gameRecSetter] = useState(undefined);
  const [showCustomCSS, showCustomCSSSetter] = useState(false);
  const [customCSS, customCSSSetter] = useStorageState("custom-css", {});
  const [newCSS, newCSSSetter] = useState("");
  const [cssActive, cssActiveSetter] = useState(true);
  const [gameNote, gameNoteSetter] = useState(null);
  const [interimNote, interimNoteSetter] = useState("");
  const screenWidth = useViewportWidth();
  const [mobileOrder, mobileOrderSetter] = useStorageState(
    "play-mobile-order",
    [...defaultChunkOrder]
  );
  const [verticalLayout, verticalLayoutSetter] = useStorageState(
    "play-vertical-layout",
    false
  );
  const [explorer, explorerSetter] = useState(false); // just whether the user clicked on the explore button. Also see isExplorer.
  const [parenthetical, parentheticalSetter] = useState([]); // any description after the game name (e.g., "unrated", "exploration disabled")
  // pieInvoked is used to trigger the game reload after the function is called
  const [pieInvoked, pieInvokedSetter] = useState(false);
  // used to construct the localized string of players in check
  const [inCheck, inCheckSetter] = useState("");
  const [drawMessage, drawMessageSetter] = useState("");
  const [canPublish, canPublishSetter] = useState("no");
  const [boardKey, boardKeySetter] = useState(nanoid()); // used to trigger board redrawing
  const errorMessageRef = useRef("");
  const submitMoveInFlightRef = useRef(false);
  const movesRef = useRef(null);
  const statusRef = useRef({});
  // whether user has entered a partial move that can be rendered
  const partialMoveRenderRef = useRef(false);
  const focusRef = useRef();
  focusRef.current = focus;
  const focusExPathKey = focus?.exPath?.join(",") ?? "";
  const focusReady = focus !== null;
  const explorerRef = useRef();
  const globalMeRef = useRef();
  const sessionMeRef = useRef();
  const navigateRef = useRef();
  const displaySettingsRef = useRef();
  const tRef = useRef();
  const publishGameColorsRef = useRef();
  const boardClickHandlerRef = useRef();
  const moveEntryHandlersRef = useRef({});
  const handleGameMoveClickRef = useRef();
  const initialMoveFromUrlAppliedRef = useRef(false);
  const boardRenderGenerationRef = useRef(0);
  const clickBoardContextRef = useRef(undefined);
  const renderrepRef = useRef(renderrep);
  renderrepRef.current = renderrep;
  // Revisit this moveRef variable. It works, but is it really needed? It was changed to deal with missing dependency warnings on the useEffect that updates the svg board. Is that really needed?
  // Does it have to be a Ref, or can it just be a regular variable? Or even just the state variable?
  const moveRef = useRef();
  moveRef.current = move;
  const boardImage = useRef();
  const stackImage = useRef();
  const gameRef = useRef(null);
  const arenaPlayReadySentRef = useRef(null);
  const arenaClockStartAtRef = useRef(undefined);
  const arenaCountdownCompleteRef = useRef(false);
  const arenaServerOffsetRef = useRef(0);
  const [arenaSyncRevision, setArenaSyncRevision] = useState(0);
  // gameID and nodes, an array of GameNodes at each move. For games that are not complete the node at the current move (last entry in the array) holds the tree of explored moves.
  // for completed games every node might hold a tree of explored moves.
  const explorationRef = useRef({ gameID: null, nodes: null });
  const explorationFetchingRef = useRef(false);
  // This is used for hover effects. Has the currently rendered engine state with partial moves, if any, applied.
  const engineRef = useRef(null);
  const myMove = useStore((state) => state.myMove);
  const setMyMove = useStore((state) => state.setMyMove);
  const params = new URLSearchParams(useLocation().search);
  const [moveNumberParam] = useState(params.get("move"));
  const [nodeidParam] = useState(params.get("nodeid"));
  const navigate = useNavigate();
  const colourContext = useStore((state) => state.colourContext);
  const [colorMode] = useStorageState("color-mode", "light");
  const [, bumpGameColorsRevision] = useState(0);
  const [explorationVersion, bumpExplorationVersion] = useState(0);
  const bumpExploration = () => bumpExplorationVersion((v) => v + 1);

  const { t, i18n } = useTranslation();
  // State is passed as a prop from GameMoveWrapper
  const state = props.routerState;

  const { metaGame, cbits: cbitsParam, gameID } = useParams();
  const cbits = cbitsParam ?? "0";
  const effectiveCustomCss = useGameCustomCss(metaGame, globalMe, customCSS);
  const cbit = parseInt(cbits, 10);

  const mergeIncomingArenaGame = useCallback((game0, prev) => {
    if (!isArenaGame(game0)) {
      return game0;
    }
    const startAt =
      game0.arenaClockStartAt ??
      prev?.arenaClockStartAt ??
      arenaClockStartAtRef.current;
    if (startAt !== undefined && startAt !== null) {
      arenaClockStartAtRef.current = startAt;
    }
    return normalizeArenaClientGame(
      {
        ...game0,
        ...(startAt !== undefined && startAt !== null
          ? { arenaClockStartAt: startAt }
          : {}),
      },
      prev,
    );
  }, []);

  const applyArenaClockSync = useCallback((arenaClockStartAt, serverTime) => {
    if (arenaClockStartAt === undefined || arenaClockStartAt === null) {
      return;
    }
    arenaClockStartAtRef.current = arenaClockStartAt;
    if (serverTime !== undefined && serverTime !== null) {
      arenaServerOffsetRef.current = serverTime - Date.now();
    }
    setArenaSyncRevision((v) => v + 1);
    dbgameSetter((prev) => {
      if (!prev || prev.id !== gameID) {
        return prev;
      }
      return mergeIncomingArenaGame(
        mergeArenaClockSync(prev, { arenaClockStartAt, serverTime }),
        prev,
      );
    });
    if (gameRef.current?.id === gameID) {
      gameRef.current = mergeIncomingArenaGame(
        mergeArenaClockSync(gameRef.current, {
          arenaClockStartAt,
          serverTime,
        }),
        gameRef.current,
      );
    }
  }, [dbgameSetter, gameID, mergeIncomingArenaGame]);

  const resolvedArenaClockStartAt = useMemo(
    () => resolveArenaClockStartAt(dbgame, arenaClockStartAtRef.current),
    [dbgame, dbgame?.arenaClockStartAt, arenaSyncRevision]
  );

  useEffect(() => {
    if (!arenaLiveClock && !isArenaGame(dbgame)) {
      return undefined;
    }
    if (!dbgame || dbgame.gameOver || dbgame.toMove === "") {
      return undefined;
    }
    const id = window.setInterval(() => {
      setLiveClockNow(Date.now());
    }, 250);
    return () => window.clearInterval(id);
  }, [arenaLiveClock, dbgame, dbgame?.gameOver, dbgame?.toMove, dbgame?.playMode]);

  const liveClockTicking = useMemo(
    () =>
      Boolean(
        dbgame &&
          !dbgame.gameOver &&
          dbgame.toMove !== "" &&
          (arenaLiveClock || isArenaGame(dbgame))
          && (
            !isArenaGame(dbgame)
            || resolvedArenaClockStartAt === undefined
            || arenaSyncedNow(dbgame, liveClockNow) >= resolvedArenaClockStartAt
          )
      ),
    [
      arenaLiveClock,
      dbgame,
      resolvedArenaClockStartAt,
      dbgame?.gameOver,
      dbgame?.toMove,
      dbgame?.playMode,
      liveClockNow,
    ]
  );

  const altDisplays = useMemo(
    () => getAltDisplaysForMetaGame(metaGame),
    [metaGame]
  );

  const hasAltDisplays = useMemo(
    () => canCycleBoardDisplay(metaGame),
    [metaGame]
  );

  const displaySettings = useMemo(() => {
    if (!settings) return settings;
    const rawDisplay = sessionDisplayOverride ?? settings.display;
    const display = normalizeDisplaySetting(rawDisplay);
    if (
      sessionDisplayOverride == null &&
      displaySettingEqual(display, settings.display)
    ) {
      return settings;
    }
    return { ...settings, display };
  }, [settings, sessionDisplayOverride]);

  useEffect(() => {
    if (sessionGameIDRef.current !== gameID) {
      sessionDisplayOverrideSetter(readSessionDisplayOverride(gameID));
      sessionGameIDRef.current = gameID;
      arenaPlayReadySentRef.current = null;
      arenaClockStartAtRef.current = undefined;
      arenaCountdownCompleteRef.current = false;
      arenaServerOffsetRef.current = 0;
      setArenaSyncRevision((v) => v + 1);
    }

    const handleBeforeUnload = () => {
      markGameMovePageReload();
    };
    window.addEventListener("beforeunload", handleBeforeUnload);

    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      if (!isGameMovePageReload()) {
        clearSessionDisplayOverride(gameID);
      }
    };
  }, [gameID]);

  useEffect(() => {
    const id = gameID;
    return () => {
      void cancelSaveExplorationScheduler(id);
    };
  }, [gameID]);
  // these are the details that appear in the `i` icon modal
  const gameDeets = gameinfo.get(metaGame);
  let gameEngine;
  if (gameDeets.playercounts.length > 1) {
    gameEngine = GameFactory(gameDeets.uid, 2);
  } else {
    gameEngine = GameFactory(gameDeets.uid);
  }
  let designerString;
  // eslint-disable-next-line no-prototype-builtins
  if (gameDeets.hasOwnProperty("people")) {
    let designers = gameDeets.people
      .filter((p) => p.type === "designer")
      .map((p) => {
        if ("urls" in p && p.urls !== undefined && p.urls.length > 0) {
          let str = `[${p.name}](${p.urls[0]})`;
          if ("apid" in p && p.apid !== undefined && p.apid.length > 0) {
            str += ` [(AP)](/player/${p.apid})`;
          }
          return str;
        } else if ("apid" in p && p.apid !== undefined && p.apid.length > 0) {
          return `[${p.name}](/player/${p.apid})`;
        } else {
          return p.name;
        }
      });
    if (designers.length === 1) {
      designerString = t("lab.designerOne");
    } else {
      designerString = t("lab.designersMany");
    }
    designerString += designers.join(", ");
  }
  let coderString;
  // eslint-disable-next-line no-prototype-builtins
  if (gameDeets.hasOwnProperty("people")) {
    let coders = gameDeets.people
      .filter((p) => p.type === "coder")
      .map((p) => {
        if ("urls" in p && p.urls !== undefined && p.urls.length > 0) {
          let str = `[${p.name}](${p.urls[0]})`;
          if ("apid" in p && p.apid !== undefined && p.apid.length > 0) {
            str += ` [(AP)](/player/${p.apid})`;
          }
          return str;
        } else if ("apid" in p && p.apid !== undefined && p.apid.length > 0) {
          return `[${p.name}](/player/${p.apid})`;
        } else {
          return p.name;
        }
      });
    if (coders.length === 1) {
      coderString = t("lab.coderOne");
    } else {
      coderString = t("lab.codersMany");
    }
    coderString += coders.join(", ");
  }

  const effectiveColourContext = useMemo(
    () => getEffectiveColourContext(colourContext, globalMe, metaGame),
    [colourContext, globalMe, metaGame]
  );

  const publishGameColors = useCallback(
    (node) => {
      const game = gameRef.current;
      if (!game?.customColours || !displaySettings) return;
      setupColors(
        displaySettings,
        game,
        globalMe,
        effectiveColourContext,
        node
      );
      gameRef.current = { ...game, colors: game.colors };
      bumpGameColorsRevision((v) => v + 1);
    },
    [displaySettings, globalMe, effectiveColourContext]
  );

  explorerRef.current = explorer;
  globalMeRef.current = globalMe;
  sessionMeRef.current = sessionMe;
  navigateRef.current = navigate;
  displaySettingsRef.current = displaySettings;
  tRef.current = t;
  publishGameColorsRef.current = publishGameColors;

  boardClickHandlerRef.current = (row, col, piece, ui) => {
    let gameEngineTmp = createEngineAtFocus(
      gameRef.current,
      explorationRef.current.nodes,
      focusRef.current
    );
    let result = gameRef.current.simultaneous
      ? gameEngineTmp.handleClickSimultaneous(
          moveRef.current.move,
          row,
          col,
          gameRef.current.me + 1,
          piece
        )
      : gameEngineTmp.handleClick(
          moveRef.current.move,
          row,
          col,
          piece,
          ui
        );
    result.rendered = moveRef.current.rendered;
    processNewMove(
      result,
      explorerRef.current,
      sessionMeRef.current,
      focusRef.current,
      gameRef,
      movesRef,
      statusRef,
      explorationRef.current.nodes,
      errorMessageRef,
      partialMoveRenderRef,
      renderrepSetter,
      engineRef,
      errorSetter,
      focusSetter,
      moveSetter,
      displaySettingsRef.current,
      navigateRef.current,
      tRef.current
    );
    populateChecked(gameRef, engineRef, tRef.current, inCheckSetter);
    publishGameColorsRef.current({ state: engineRef.current.state() });
  };

  const moveEntryHandlers = useMemo(
    () => [
      (...args) => moveEntryHandlersRef.current.handleMove(...args),
      (...args) => moveEntryHandlersRef.current.handleMark(...args),
      (...args) => moveEntryHandlersRef.current.handleSubmit(...args),
      (...args) => moveEntryHandlersRef.current.handleToSubmit(...args),
      (...args) => moveEntryHandlersRef.current.handleView(...args),
      (...args) => moveEntryHandlersRef.current.handleResign(...args),
      (...args) => moveEntryHandlersRef.current.handleTimeout(...args),
      (...args) => moveEntryHandlersRef.current.handleReset(...args),
      (...args) => moveEntryHandlersRef.current.handlePie(...args),
      (...args) =>
        moveEntryHandlersRef.current.handleDeleteExploration(...args),
      (...args) => moveEntryHandlersRef.current.handlePremove(...args),
    ],
    []
  );

  useEffect(() => {
    tourStateSetter([
      {
        target: ".tourWelcome",
        content: t("tour.play.welcome"),
        disableBeacon: true,
      },
      {
        target: ".tourStatus",
        content: t("tour.play.status"),
        disableBeacon: true,
      },
      {
        target: ".tourMove",
        content: t("tour.play.move"),
        disableBeacon: true,
      },
      {
        target: ".tourMoveList",
        content: t("tour.play.movelist"),
        disableBeacon: true,
      },
      {
        target: ".tourChat",
        content: t("tour.play.chat"),
        disableBeacon: true,
      },
      {
        target: ".tourBoard",
        content: t("tour.play.board"),
        disableBeacon: true,
      },
      {
        target: ".tourBoardButtons",
        content: t("tour.play.boardbuttons"),
        disableBeacon: true,
      },
      {
        target: ".tourSettings",
        content: t("tour.play.settings"),
        disableBeacon: true,
      },
    ]);
  }, [t, tourStateSetter]);

  const handleJoyrideCallback = (data) => {
    if ([STATUS.FINISHED, STATUS.SKIPPED].includes(data.status)) {
      showTourSetter(false);
    }
  };

  // initialize customcss modal
  useEffect(() => {
    if (
      customCSS !== undefined &&
      metaGame in customCSS &&
      customCSS[metaGame] !== undefined
    ) {
      newCSSSetter(customCSS[metaGame].css);
      cssActiveSetter(customCSS[metaGame].active);
    } else {
      newCSSSetter("");
      cssActiveSetter(true);
    }
  }, [customCSS, metaGame]);

  useEffect(() => {
    boardKeySetter(nanoid());
  }, [verticalLayout]);

  useEffect(() => {
    boardKeySetter(nanoid());
  }, [colorMode]);

  const copyHWDiagram = async () => {
    if (
      metaGame === "homeworlds" &&
      gameRef !== null &&
      renderrep !== null &&
      !isCompositeRenderRep(renderrep)
    ) {
      const diagram = {
        numPlayers: gameRef.current.numPlayers,
        universe: [],
      };
      for (let i = 0; i < renderrep.board.length; i++) {
        const node = { ...renderrep.board[i] };
        node.owner = node.seat;
        delete node.seat;
        node.ships = [...renderrep.pieces[i].map((s) => s.substring(1))];
        diagram.universe.push(node);
      }
      try {
        await navigator.clipboard.writeText(JSON.stringify(diagram));
        toast(t("CopyBoardSuccess"));
      } catch (err) {
        toast(t("FailedToCopy", { error: err }), { type: "error" });
      }
    }
  };

  const handleMoveUp = (key) => {
    const idx = mobileOrder.findIndex((s) => s === key);
    if (idx !== -1) {
      // if first item, move to end
      if (idx === 0) {
        mobileOrderSetter([...mobileOrder.slice(1), mobileOrder[0]]);
      }
      // otherwise, shift
      else {
        const left = mobileOrder.slice(0, idx - 1);
        const right = mobileOrder.slice(idx + 1);
        mobileOrderSetter([
          ...left,
          mobileOrder[idx],
          mobileOrder[idx - 1],
          ...right,
        ]);
      }
      boardKeySetter(nanoid());
    }
  };

  const handleMoveDown = (key) => {
    const idx = mobileOrder.findIndex((s) => s === key);
    if (idx !== -1) {
      // if last item, move to top
      if (idx === mobileOrder.length - 1) {
        mobileOrderSetter([mobileOrder[idx], ...mobileOrder.slice(0, idx)]);
      }
      // otherwise, shift
      else {
        const left = mobileOrder.slice(0, idx);
        const right = mobileOrder.slice(idx + 2);
        mobileOrderSetter([
          ...left,
          mobileOrder[idx + 1],
          mobileOrder[idx],
          ...right,
        ]);
      }
      boardKeySetter(nanoid());
    }
  };

  const saveCustomCSS = () => {
    if (metaGame !== null && metaGame !== undefined) {
      const newobj = JSON.parse(JSON.stringify(customCSS));
      if (newCSS === "") {
        delete newobj[metaGame];
      } else {
        newobj[metaGame] = {
          css: newCSS,
          active: cssActive,
        };
      }
      customCSSSetter(newobj);
    }
    showCustomCSSSetter(false);
  };

  useEffect(() => {
    if (!replayReady) {
      return;
    }
    console.log("Fetching game data");

    // We have some evidence that get_game sometimes fails to connect (but report_problem succeeds), implying that a retry might help. Submitting the attempt count
    // to the backend so that we can monitor this.
    async function fetchWithRetry(fetchFn, maxRetries = 3, baseDelay = 1000) {
      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        try {
          return await fetchFn(attempt);
        } catch (error) {
          const isNetworkError =
            error.name === "TypeError" && error.message.includes("fetch");
          const isTemporaryError =
            error.message.includes("Failed to fetch") ||
            error.message.includes("NetworkError") ||
            error.message.includes("ERR_NETWORK");

          if (
            attempt === maxRetries ||
            (!isNetworkError && !isTemporaryError)
          ) {
            throw error;
          }

          const delay = baseDelay * Math.pow(2, attempt) + Math.random() * 1000;
          console.log(
            `get_game attempt ${attempt + 1} failed, retrying in ${Math.round(
              delay
            )}ms...`
          );
          await new Promise((resolve) => setTimeout(resolve, delay));
        }
      }
    }

    async function fetchData() {
      try {
        const result = await fetchWithRetry(async (attempt) => {
          let data;
          let status;
          const res = await callAuthApi(
            "get_game",
            {
              id: gameID,
              metaGame: metaGame,
              cbit: cbit,
              ...(attempt > 0 && { retryAttempt: attempt }),
            },
            false
          );
          if (res) {
            status = res.status;
            const parsed = await parseAuthResponse(res);
            if (!parsed.ok) {
              const error = new Error(
                `auth get_game failed, id = ${gameID}, metaGame = ${metaGame}, cbit = ${cbit}: ${parsed.error}`
              );
              error.status = status;
              throw error;
            }
            data = parsed.data;
          } else {
            // res == null means no auth token available, probably non-logged in user, try unauthenticated fetch
            var url = new URL(API_ENDPOINT_OPEN);
            url.searchParams.append("query", "get_game");
            url.searchParams.append("id", gameID);
            url.searchParams.append("metaGame", metaGame);
            url.searchParams.append("cbit", cbit);
            if (attempt > 0) {
              url.searchParams.append("retryAttempt", attempt.toString());
            }
            const res = await fetch(url);
            status = res.status;
            if (status !== 200) {
              const result = await res.json();
              const error = new Error(
                `no auth get_game failed, id = ${gameID}, metaGame = ${metaGame}, cbit = ${cbit}, status = ${status}, message: ${result.message}, body: ${result.body}`
              );
              error.status = status;
              throw error;
            } else {
              data = await res.json();
            }
          }
          return { data, status };
        });

        const { data, status } = result;

        if (
          status === 200 &&
          data !== null &&
          data !== undefined &&
          "game" in data
        ) {
          if (state) {
            data.game.commentedFromList = state.commented;
            data.game.completedGameKey = state.key;
          }
          //   console.log(`Status: ${status}, Data: ${JSON.stringify(data)}`);
          dbgameSetter((prev) => mergeIncomingArenaGame(data.game, prev));
          if (data.game.arenaClockStartAt !== undefined && data.game.arenaClockStartAt !== null) {
            arenaClockStartAtRef.current = data.game.arenaClockStartAt;
          }
          if (data.game.clockDisplayServerTime !== undefined && data.game.clockDisplayServerTime !== null) {
            arenaServerOffsetRef.current =
              data.game.clockDisplayServerTime - Date.now();
          }
          setArenaSyncRevision((v) => v + 1);
          watchCountSetter(
            typeof data.watchCount === "number" ? data.watchCount : 0
          );
          if (data.comments !== undefined) {
            commentsSetter(data.comments);
            if (
              data.comments.reduce(
                (s, a) => s + 110 + Buffer.byteLength(a.comment, "utf8"),
                0
              ) > 350000
            ) {
              commentsTooLongSetter(true);
            }
            const hasInterestingComments = data.comments.some(
              (c) =>
                isUserChatComment(c) && isInterestingComment(c.comment)
            );
            // Check if commented flag needs to be updated (only for in-progress games). This is mostly to "fix" old games that already had chats but no commented flag.
            await maybeSyncInProgressCommentedFlag({
              gameID,
              metaGame,
              game: data.game,
              hasInterestingComments,
            });
            data.game.commented = hasInterestingComments ? 1 : 0;
          }
        } else {
          if ("message" in data) {
            errorMessageRef.current = `get_game failed, id = ${gameID}, metaGame = ${metaGame}, cbit = ${cbit}, status = ${status}, data.message: ${data.message}`;
            errorSetter(true);
          } else {
            errorMessageRef.current = `get_game, An unspecified error occurred while trying to fetch the game: ${JSON.stringify(
              data
            )}`;
            errorSetter(true);
          }
        }
      } catch (error) {
        console.log(error.message);
        errorMessageRef.current = `get_game, error.message: ${String(
          error
        )} for id = ${gameID}, metaGame = ${metaGame}, cbit = ${cbit}`;
        errorSetter(true);
      }
    }

    // Don't fetch data if user is refreshing a completed game. No point in fetching the game again, the only thing that could have changed is public exploration
    if (
      explorationRef.current.gameID === gameID
      && gameRef.current?.gameOver
    ) {
      explorationFetchingRef.current = false;
      explorationFetchedSetter(false);
    } else {
      fetchData();
    }
    // game/state are fetch outputs — including them would refetch in a loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    gameID,
    metaGame,
    cbit,
    errorSetter,
    errorMessageRef,
    pieInvoked,
    commentsSetter,
    commentsTooLongSetter,
    refresh,
    replayReady,
  ]);

  useEffect(() => {
    const handler = (event) => {
      if (shouldIgnoreGameRefreshForReplay(event.detail)) {
        return;
      }
      if (gameUpdateMatchesGame(event.detail, metaGame, gameID)) {
        setRefresh((val) => val + 1);
      }
    };

    window.addEventListener("refresh-data", handler);
    return () => window.removeEventListener("refresh-data", handler);
  }, [gameID, metaGame]);

  useEffect(() => {
    const handler = (event) => {
      const detail = event.detail;
      if (!detail || detail.metaGame !== metaGame || detail.gameId !== gameID) {
        return;
      }
      if (detail.arenaClockStartAt === undefined) {
        return;
      }
      applyArenaClockSync(detail.arenaClockStartAt, detail.serverTime);
      setRefresh((val) => val + 1);
    };
    window.addEventListener("arena-sync", handler);
    return () => window.removeEventListener("arena-sync", handler);
  }, [applyArenaClockSync, gameID, metaGame]);

  useEffect(() => {
    if (!replayReady || !metaGame || !gameID) {
      return undefined;
    }
    const game = dbgame;
    if (!game || !isArenaGame(game) || game.gameOver || game.toMove === "") {
      return undefined;
    }
    if (arenaPlayReadySentRef.current === gameID) {
      return undefined;
    }
    let cancelled = false;
    (async () => {
      const res = await callAuthApi("arena_play_ready", {
        metaGame,
        id: gameID,
      });
      if (!res) {
        return;
      }
      const parsed = await parseAuthResponse(res);
      if (!parsed.ok) {
        return;
      }
      if (cancelled && parsed.data?.arenaClockStartAt === undefined) {
        return;
      }
      arenaPlayReadySentRef.current = gameID;
      if (parsed.data?.arenaClockStartAt !== undefined) {
        applyArenaClockSync(
          parsed.data.arenaClockStartAt,
          parsed.data.serverTime
        );
        setRefresh((val) => val + 1);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    applyArenaClockSync,
    dbgame,
    dbgame?.id,
    dbgame?.gameOver,
    dbgame?.toMove,
    gameID,
    metaGame,
    replayReady,
  ]);

  /** Recover arenaClockStartAt if arena_sync WS was missed (other client started countdown). */
  useEffect(() => {
    if (!isArenaGame(dbgame) || dbgame.gameOver || dbgame.toMove === "") {
      return undefined;
    }
    if (resolvedArenaClockStartAt !== undefined) {
      return undefined;
    }
    const id = window.setInterval(() => {
      setRefresh((val) => val + 1);
    }, 2000);
    return () => window.clearInterval(id);
  }, [
    dbgame,
    dbgame?.gameOver,
    dbgame?.toMove,
    resolvedArenaClockStartAt,
  ]);

  /** Re-fetch startAt via arena_play_ready while opponent may have started countdown. */
  useEffect(() => {
    if (!isArenaGame(dbgame) || dbgame.gameOver || dbgame.toMove === "") {
      return undefined;
    }
    if (resolvedArenaClockStartAt !== undefined) {
      return undefined;
    }
    if (arenaPlayReadySentRef.current !== gameID) {
      return undefined;
    }
    let cancelled = false;
    const id = window.setInterval(async () => {
      const res = await callAuthApi("arena_play_ready", {
        metaGame: dbgame.metaGame,
        id: dbgame.id,
      });
      if (cancelled || !res) {
        return;
      }
      const parsed = await parseAuthResponse(res);
      if (!parsed.ok || parsed.data?.arenaClockStartAt === undefined) {
        return;
      }
      applyArenaClockSync(
        parsed.data.arenaClockStartAt,
        parsed.data.serverTime
      );
      setRefresh((val) => val + 1);
    }, 2500);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [
    applyArenaClockSync,
    dbgame,
    dbgame?.gameOver,
    dbgame?.id,
    dbgame?.metaGame,
    dbgame?.toMove,
    gameID,
    resolvedArenaClockStartAt,
  ]);

  useEffect(() => {
    if (!metaGame || !gameID || !isArenaGame(gameRef.current)) {
      return undefined;
    }

    const fireStandDown = () => {
      const game = gameRef.current;
      if (!game || !isArenaLaunchSyncWindow(game)) {
        return;
      }
      const token = useStore.getState().authSession?.token;
      if (!token) {
        return;
      }
      postAuthQueryKeepalive(
        "arena_play_stand_down",
        { metaGame, id: gameID },
        token
      );
      if (arenaPlayReadySentRef.current === gameID) {
        arenaPlayReadySentRef.current = null;
      }
    };

    const onPageHide = () => fireStandDown();
    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      fireStandDown();
    };
  }, [gameID, metaGame]);

  const checkTime = useCallback(async (query) => {
    try {
      const res = await runCheckTimeQuery({
        query,
        gameId: gameRef.current.id,
        metaGame: gameRef.current.metaGame,
      });
      if (!res) return;
      const parsed = await parseAuthResponse(res);
      if (!parsed.ok) {
        if (query === "timeloss") {
          setRefresh((val) => val + 1);
          return;
        }
        setError(
          `checkTime with query: ${query} for metaGame ${gameRef.current.metaGame} and game ${gameRef.current.id} failed: ${parsed.error}`
        );
        return;
      }
      const game0 = parsed.data;
      if (game0 !== "not_a_timeloss" && game0 !== "not_abandoned") {
        dbgameSetter(game0);
      } else if (query === "timeloss") {
        setRefresh((val) => val + 1);
      }
    } catch (err) {
      if (query === "timeloss") {
        setRefresh((val) => val + 1);
        return;
      }
      setError(
        `checkTime with query: ${query} for metaGame ${gameRef.current.metaGame} and game ${gameRef.current.id} and failed with error: ${err.message}`
      );
    }
  }, [dbgameSetter]);

  useEffect(() => {
    if (!shouldParticipantPollTimeloss(dbgame)) {
      return undefined;
    }

    const pollMs = participantTimelossPollIntervalMs(dbgame);

    const maybeHintTimeloss = () => {
      const game = gameRef.current;
      if (!shouldParticipantCallTimelossCheck(game, Date.now())) {
        return;
      }
      checkTime("timeloss");
    };

    maybeHintTimeloss();
    const id = window.setInterval(maybeHintTimeloss, pollMs);
    return () => window.clearInterval(id);
  }, [
    checkTime,
    dbgame,
    dbgame?.clockHard,
    dbgame?.gameOver,
    dbgame?.toMove,
    dbgame?.playMode,
  ]);

  useEffect(() => {
    if (!isArenaGame(dbgame) || dbgame.gameOver || dbgame.toMove === "") {
      return undefined;
    }
    const pollMs = participantTimelossPollIntervalMs();
    const maybeHintTimeloss = () => {
      const game = gameRef.current;
      if (!game) {
        return;
      }
      const now = arenaSyncedNow(game, Date.now());
      if (shouldArenaTimelossBackupCall(game, now)) {
        checkTime("timeloss");
      }
    };
    maybeHintTimeloss();
    const id = window.setInterval(maybeHintTimeloss, pollMs);
    return () => window.clearInterval(id);
  }, [
    checkTime,
    dbgame,
    dbgame?.gameOver,
    dbgame?.id,
    dbgame?.playMode,
    dbgame?.toMove,
  ]);

  useEffect(() => {
    if (dbgame === null) return;

    const me = sessionMeRef.current;
    const game = dbgame;
    const priorGame = gameRef.current;
    const exploration =
      explorationRef.current && explorationRef.current.gameID === dbgame.id
        ? explorationRef.current.nodes
        : null;
    const priorMoveCount = exploration?.length ?? 0;
    const savedFocus = cloneDeep(focusRef.current ?? focus);
    const preserveExplorer =
      explorationRef.current &&
      explorationRef.current.gameID === dbgame.id &&
      me?.settings?.all?.exploration !== -1;
    const perGameSettings =
      game.me > -1 && me
        ? game.players.find((p) => p.id === me.id)?.settings
        : {};
    const displayForRender = resolveDisplay(
      perGameSettings,
      me?.settings,
      game.metaGame,
      sessionDisplayOverride
    );

    const runGameMetaTail = () => {
      if (
        "note" in game &&
        game.note !== undefined &&
        game.note !== null &&
        game.note.length > 0
      ) {
        gameNoteSetter(game.note);
        interimNoteSetter(game.note);
      } else if ("note" in game) {
        gameNoteSetter(null);
        interimNoteSetter("");
      }
      populateChecked(gameRef, engineRef, t, inCheckSetter);
      parentheticalSetter([]);
      if (
        "tournament" in game &&
        game.tournament !== undefined &&
        game.tournament !== null
      ) {
        const tournamentLink = tournamentDetailPathFromGameRef(
          game.tournament,
          game.metaGame,
          game.id
        );

        if (tournamentLink !== null) {
          parentheticalSetter((val) => [
            ...val,
            <Link to={tournamentLink}>{t("gameMove.tournamentLink")}</Link>,
          ]);
        }
      }
      if (
        "ladderId" in game &&
        game.ladderId !== undefined &&
        game.ladderId !== null &&
        game.ladderId !== ""
      ) {
        const ladderLink = ladderDetailPathFromGameRef(game.ladderId);
        if (ladderLink !== null) {
          parentheticalSetter((val) => [
            ...val,
            <Link to={ladderLink}>{t("gameMove.ladderLink")}</Link>,
          ]);
        }
      }
      if ("event" in game && game.event !== undefined && game.event !== null) {
        parentheticalSetter((val) => [
          ...val,
          <Link to={`/event/${game.event}`}>{t("gameMove.eventLink")}</Link>,
        ]);
      }
      if (game.rated === false) {
        parentheticalSetter((val) => [...val, t("gameMove.unrated")]);
      }
      if (isArenaGame(game)) {
        parentheticalSetter((val) => [
          ...val,
          <Link to={arenaLandingPath()} key="arena-lobby">
            {t("gameMove.arenaLobbyLink")}
          </Link>,
        ]);
      }
      if (game.teachingMode === true) {
        parentheticalSetter((val) => [...val, t("gameMove.teaching")]);
      }
      if (game.noExplore !== undefined && game.noExplore === true) {
        parentheticalSetter((val) => [
          ...val,
          t("gameMove.explorationDisabled"),
        ]);
      }
      if (
        game.toMove !== "" &&
        !game.players.some((p) => p.id === me?.id) &&
        game.clockHard &&
        !isArenaGame(game) &&
        anyOnClockPlayerTimedOut(game)
      ) {
        checkTime("timeloss");
      }
    };

    // Clock / metadata refresh only — in-progress games; finished snapshots need setupGame.
    if (
      !gamePlayfieldChanged(priorGame, game)
      && priorGame
      && !isFinishedGameSnapshot(game)
    ) {
      syncGameSessionFromApi({
        game,
        priorGame,
        me,
        explorer: preserveExplorer ? explorer : false,
        explorationRef,
        focusRef,
        focusSetter,
        movesRef,
        engineRef,
        gameRef,
      });
      runGameMetaTail();
      return;
    }

    setupGame(
      game,
      gameRef,
      me,
      preserveExplorer ? explorer : false,
      partialMoveRenderRef,
      renderrepSetter,
      engineRef,
      statusRef,
      movesRef,
      focusSetter,
      explorationRef,
      moveSetter,
      gameRecSetter,
      canPublishSetter,
      displayForRender,
      navigate
    );
    if (isReplayActive()) {
      const meForReplay = sessionMeRef.current;
      applyReplayBundleExploration(
        gameRef.current,
        explorationRef.current.nodes,
        meForReplay,
        errorSetter,
        errorMessageRef
      );
      if (isExplorer(false, meForReplay)) {
        explorerSetter(true);
        applyPlayerSessionFields(gameRef.current, meForReplay, true);
      }
      bumpExploration();
      explorationFetchingRef.current = true;
      explorationFetchedSetter(true);
    }
    const newMoveCount = explorationRef.current.nodes.length;
    const newMovePlayed = newMoveCount > priorMoveCount;
    const shouldRestoreFocus =
      !newMovePlayed &&
      savedFocus !== null &&
      savedFocus.moveNumber < newMoveCount;

    if (exploration !== null) {
      if (explorationRef.current.nodes.length === exploration.length) {
        let ok = true;
        for (let i = 0; ok && i < explorationRef.current.nodes.length; i++) {
          if (exploration[i].move !== explorationRef.current.nodes[i].move) {
            ok = false;
          }
        }
        if (ok) {
          for (let i = 0; i < explorationRef.current.nodes.length; i++) {
            explorationRef.current.nodes[i].children = exploration[i].children;
            explorationRef.current.nodes[i].comment = exploration[i].comment;
            explorationRef.current.nodes[i].commented =
              exploration[i].commented;
          }
        }
        if (shouldRestoreFocus) {
          handleGameMoveClickRef.current?.(savedFocus, displayForRender);
          if (ok) {
            bumpExploration();
          }
        }
        explorationFetchingRef.current = false;
        explorationFetchedSetter(false);
      } else if (explorationRef.current.nodes.length > exploration.length) {
        mergeExistingExploration(
          exploration.length - 1,
          exploration[exploration.length - 1],
          explorationRef.current.nodes,
          gameRef.current,
          true
        );
        if (shouldRestoreFocus) {
          handleGameMoveClickRef.current?.(savedFocus, displayForRender);
        }
        if (game.gameOver) {
          explorationFetchingRef.current = false;
          explorationFetchedSetter(false);
        }
      }
    }

    runGameMetaTail();
    // Runs on dbgame updates; focus/sessionDisplayOverride read via refs/stable setup paths.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    dbgame,
    pieInvoked,
    globalMe?.id,
    navigate,
    checkTime,
    t,
    i18n.language,
    explorer,
  ]);

  useEffect(() => {
    if (dbgame === null || gameRef.current === null) return;
    const me = sessionMeRef.current;
    const game = gameRef.current;
    processNewSettings(
      game.me > -1
        ? game.players.find((p) => p.id === me?.id)?.settings ?? {}
        : {},
      me?.settings,
      gameRef,
      settingsSetter,
      gameSettingsSetter,
      userSettingsSetter,
      me,
      effectiveColourContext
    );
    // Intentionally keyed on dbgame id only, not the full dbgame object.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dbgame?.id, effectiveColourContext, globalMe?.settings]);

  useEffect(() => {
    if (
      dbgame === null ||
      sessionDisplayOverride == null ||
      focusRef.current === null ||
      !engineRef.current
    ) {
      return;
    }
    const me = sessionMeRef.current;
    const game = gameRef.current;
    if (!game) return;
    const perGameSettings =
      game.me > -1 && me
        ? game.players.find((p) => p.id === me.id)?.settings
        : {};
    const displayForRender = resolveDisplay(
      perGameSettings,
      me?.settings,
      game.metaGame,
      sessionDisplayOverride
    );
    handleGameMoveClickRef.current?.(focusRef.current, displayForRender);
    // Uses handleGameMoveClickRef; full dbgame would over-trigger re-renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionDisplayOverride, dbgame?.id]);

  useEffect(() => {
    if (dbgame === null) return;
    const game = dbgame;
    const me = sessionMeRef.current;
    if (game.toMove === "" || game.players.some((p) => p.id === me?.id)) {
      return;
    }
    if (game.clockHard) return;

    const users = useStore.getState().users;
    if (users === null || users === undefined) return;

    const now = Date.now();
    if (
      game.players.every(
        (p) =>
          users.find((u) => u.id === p.id)?.lastSeen <
          now - 1000 * 60 * 60 * 24 * 30
      )
    ) {
      checkTime("abandoned");
    }
  }, [dbgame, checkTime]);

  async function reportError(error) {
    if (!error || error === "") return;

    try {
      const res = await fetch(API_ENDPOINT_OPEN, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          query: "report_problem",
          pars: {
            error: error,
          },
        }),
      });

      const status = res.status;
      if (status !== 200) {
        const result = await res.json();
        console.log(JSON.parse(result.body));

        // Retry with truncated error if first attempt fails
        await fetch(API_ENDPOINT_OPEN, {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            query: "report_problem",
            pars: {
              error: `Error reporting another error, status: ${status}, message: ${
                result.message
              }, body: ${
                result.body
              }, original error (truncated): ${error.slice(0, 1000)}`,
            },
          }),
        });
      }
    } catch (e) {
      // Final fallback with truncated error
      await fetch(API_ENDPOINT_OPEN, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          query: "report_problem",
          pars: {
            error: `Error reporting another error: ${String(
              e
            )}, original error (truncated): ${error.slice(0, 1000)}`,
          },
        }),
      });
      console.log(
        `Error auto-reporting another error!\nOriginal error: ${JSON.stringify(
          error
        )}\nFetching error: ${JSON.stringify(e)}`
      );
    }
  }

  const handleNoteUpdate = useCallback(
    async (newNote) => {
      if (newNote.length > 0 && !/^\s*$/.test(newNote)) {
        gameNoteSetter(newNote);
      } else {
        gameNoteSetter(null);
      }
      if (globalMe !== undefined) {
        try {
          const res = await callAuthApi("update_note", {
            gameId: gameRef.current.id,
            note: newNote,
          });
          if (!res) return;
          const parsed = await parseAuthResponse(res);
          if (!parsed.ok) {
            setError(`update_note failed with: ${parsed.error}`);
          }
        } catch (err) {
          console.log(err);
          //setError(err.message);
        }
      }
    },
    [globalMe, gameNoteSetter]
  );

  useEffect(() => {
    async function fetchPrivateExploration() {
      // Use ref to prevent concurrent fetches (state updates are async)
      if (explorationFetchingRef.current) return;
      explorationFetchingRef.current = true;
      explorationFetchedSetter(true);
      try {
        let data;
        const res = await callAuthApi(
          "get_exploration",
          {
            game: gameID,
            move: explorationRef.current.nodes.length,
          },
          false
        );
        if (res) {
          const parsed = await parseAuthResponse(res);
          if (!parsed.ok) {
            errorMessageRef.current = `auth get_exploration failed, game = ${gameID}, move = ${explorationRef.current.nodes.length}: ${parsed.error}`;
            errorSetter(true);
          } else if (Array.isArray(parsed.data)) {
            data = parsed.data.map((d) => {
              if (d && typeof d.tree === "string") {
                d.tree = JSON.parse(d.tree);
              }
              return d;
            });
            mergeExploration(
              gameRef.current,
              explorationRef.current.nodes,
              data,
              sessionMeRef.current,
              errorSetter,
              errorMessageRef
            );
            bumpExploration();
          }
        }
      } catch (error) {
        console.log(error);
        errorMessageRef.current = `get_exploration, error.message: ${error.message}`;
        errorSetter(true);
      } finally {
        explorationFetchingRef.current = false;
      }
    }

    async function fetchPublicExploration() {
      // Use ref to prevent concurrent fetches (state updates are async)
      if (explorationFetchingRef.current) return;
      explorationFetchingRef.current = true;
      explorationFetchedSetter(true);
      console.log("fetching public exploration");
      const replayPublic = await maybeReplayOpenQuery(
        "get_public_exploration",
        { game: gameID }
      );
      if (replayPublic !== null) {
        if (replayPublic.length > 0) {
          const data = replayPublic.map((d) => {
            if (d && typeof d.tree === "string") {
              d.tree = JSON.parse(d.tree);
            }
            return d;
          });
          mergePublicExploration(
            gameRef.current,
            explorationRef.current.nodes,
            data
          );
          fixMoveOutcomes(
            explorationRef.current.nodes,
            explorationRef.current.nodes.length - 1
          );
          bumpExploration();
        }
        explorationFetchingRef.current = false;
        return;
      }
      var url = new URL(API_ENDPOINT_OPEN);
      url.searchParams.append("query", "get_public_exploration");
      url.searchParams.append("game", gameID);
      const res = await fetch(url);
      if (res.status !== 200) {
        const result = await res.json();
        errorMessageRef.current = `get_public_exploration failed, game = ${gameID}, status = ${res.status}, message: ${result.message}, body: ${result.body}`;
        errorSetter(true);
      } else {
        const result = await res.json();
        if (result !== undefined) {
          if (result.length > 0) {
            const data = result.map((d) => {
              if (d && typeof d.tree === "string") {
                d.tree = JSON.parse(d.tree);
              }
              return d;
            });
            mergePublicExploration(
              gameRef.current,
              explorationRef.current.nodes,
              data
            );
            fixMoveOutcomes(
              explorationRef.current.nodes,
              explorationRef.current.nodes.length - 1
            );
            bumpExploration();
          }
          // Check and update commented flag for completed games
          if (gameRef.current.gameOver) {
            var correctFlag = analyzeExplorationForCommentedFlag(
              explorationRef.current.nodes
            );
            if (correctFlag === 0 && gameRef.current.commented === 1)
              correctFlag = 1;
            // Always store the computed correct flag on the game object for use in saveExploration
            gameRef.current.commented = correctFlag;

            // Only update backend if we came from ListGames (commentedFromList was stored)
            if (
              gameRef.current.commentedFromList !== undefined &&
              gameRef.current.numMoves !== undefined &&
              gameRef.current.numMoves > gameRef.current.numPlayers
            ) {
              const currentFlag = gameRef.current.commentedFromList;
              if (correctFlag !== currentFlag) {
                // Update the backend
                const res = callAuthApi(
                  "update_commented",
                  {
                    id: gameID,
                    metaGame: gameRef.current.metaGame,
                    cbit: 1, // Completed games have cbit=1
                    commented: correctFlag,
                    gameEnded: gameRef.current.completedGameKey.substring(
                      0,
                      13
                    ),
                  },
                  false
                );
                if (res) {
                  res
                    .then(() => {
                      console.log(
                        `Successfully updated commented flag to ${correctFlag}`
                      );
                    })
                    .catch((err) => {
                      console.log(
                        "Failed to update commented flag for completed game:",
                        err
                      );
                    });
                }
              }
            }
          }
          if (moveNumberParam && !initialMoveFromUrlAppliedRef.current) {
            initialMoveFromUrlAppliedRef.current = true;
            const moveNum = parseInt(moveNumberParam, 10);
            let exPath = [];
            if (nodeidParam && explorationRef.current.nodes[moveNum]) {
              exPath =
                explorationRef.current.nodes[moveNum].findNode(nodeidParam);
            }
            handleGameMoveClickRef.current?.({ moveNumber: moveNum, exPath });
          }
        } else {
          // even if no exploration, support moveNumberParam
          if (moveNumberParam && !initialMoveFromUrlAppliedRef.current) {
            initialMoveFromUrlAppliedRef.current = true;
            const moveNum = parseInt(moveNumberParam, 10);
            handleGameMoveClickRef.current?.({
              moveNumber: moveNum,
              exPath: [],
            });
          }
        }
      }
    }

    if (
      focusReady &&
      !explorationFetched &&
      (gameRef.current.canExplore ||
        gameRef.current.gameOver ||
        isReplayActive())
    ) {
      if (gameRef.current.gameOver) {
        fetchPublicExploration();
      } else {
        fetchPrivateExploration();
      }
    }
    // handleGameMoveClick is accessed via handleGameMoveClickRef to avoid re-binding.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    focusReady,
    explorationFetched,
    gameID,
    explorer,
    globalMe,
    moveNumberParam,
    nodeidParam,
    state,
  ]);

  const [teachChallengeOpen, teachChallengeOpenSetter] = useState(false);
  const [teachChallengeDraft, teachChallengeDraftSetter] = useState(null);

  const closeTeachChallengeModal = useCallback(() => {
    teachChallengeOpenSetter(false);
    teachChallengeDraftSetter(null);
  }, []);

  const handleIssueTeachChallenge = useCallback(
    async (challenge) => {
      const me = globalMeRef.current;
      const users = useStore.getState().users;
      const parsed = await submitNewChallenge(challenge, me, users);
      if (!parsed.ok) {
        return parsed;
      }
      closeTeachChallengeModal();
      return parsed;
    },
    [closeTeachChallengeModal]
  );

  const handleTeachPositionChallenge = () => {
    if (!isLabSupportedGame(game.metaGame)) return;
    if (!sessionExplorationAllowed(game)) return;
    const nodes = explorationRef.current?.nodes;
    if (!nodes || !focus) return;
    try {
      teachChallengeDraftSetter(
        buildStartPositionFromGameMoveSession({
          game: gameRef.current ?? game,
          nodes,
          focus,
        })
      );
      teachChallengeOpenSetter(true);
    } catch (err) {
      errorMessageRef.current = err.message || String(err);
      errorSetter(true);
    }
  };

  const handlePlaygroundExport = async () => {
    if (!isLabSupportedGame(game.metaGame)) return;
    if (!sessionExplorationAllowed(game)) return;
    const nodes = explorationRef.current?.nodes;
    if (!nodes || !focus) return;
    try {
      const info = gameinfo.get(game.metaGame);
      launchLabFromExport({
        metaGame: game.metaGame,
        state: game.state,
        variants: game.selectedVariants ?? [],
        playerCount: game.numPlayers,
        focus: {
          moveNumber: focus.moveNumber,
          exPath: [...(focus.exPath ?? [])],
        },
        exploration: serializeSessionExploration(nodes, game.gameOver),
        name: `${info?.name ?? game.metaGame} (exported)`,
      });
      navigate("/lab");
    } catch (err) {
      errorMessageRef.current = err.message || String(err);
      errorSetter(true);
    }
  };

  // when the user clicks on the list of moves (or move list navigation)
  const handleGameMoveClick = (foc, altDisplayOverride) => {
    const currentGame = gameRef.current;
    if (!currentGame || !explorationRef.current?.nodes) {
      return;
    }
    const nextFocus = cloneDeep(foc);
    let node = getFocusNode(
      explorationRef.current.nodes,
      currentGame,
      nextFocus
    );
    const me = sessionMeRef.current;
    if (
      !isReplayActive() &&
      !(isExplorer(explorer, me) && currentGame.canExplore) &&
      nextFocus.moveNumber === explorationRef.current.nodes.length - 1
    ) {
      node.children = []; // if the user doesn't want to explore, don't confuse them with even 1 move variation.
      nextFocus.exPath = [];
    }
    nextFocus.canExplore = canExploreMove(
      currentGame,
      explorationRef.current.nodes,
      nextFocus
    );
    focusSetter(nextFocus);
    const displayUids =
      altDisplayOverride ?? displaySettings?.display ?? [];
    const isPartialSimMove =
      currentGame.simultaneous &&
      (nextFocus.exPath.length === 1 ||
        (nextFocus.exPath.length === 0 &&
          nextFocus.moveNumber === explorationRef.current.nodes.length - 1 &&
          !currentGame.canSubmit));
    syncPlayRenderToFocus(
      currentGame,
      explorationRef.current.nodes,
      nextFocus,
      {
        partialMoveRenderRef,
        engineRef,
        renderrepSetter,
        movesRef,
        statusRef,
        display: displayUids,
        moveSetter,
        isPartialSimMove,
        loadMoves: nextFocus.canExplore && !currentGame.noMoves,
        updateMoveEntry: true,
      }
    );
    setURL(explorationRef.current.nodes, nextFocus, currentGame, navigate);
    populateChecked(gameRef, engineRef, t, inCheckSetter);
    publishGameColors(node);
  };
  handleGameMoveClickRef.current = handleGameMoveClick;

  useGameMoveKeyboardNav({
    focus,
    gameRef,
    explorationRef,
    handleGameMoveClickRef,
    disabled:
      playerPersonalNoteSubjectId != null ||
      showGameNote,
  });

  function handleReset() {
    if (
      focus.moveNumber + focus.exPath.length !==
      explorationRef.current.nodes.length - 1
    ) {
      handleGameMoveClick({
        moveNumber: explorationRef.current.nodes.length - 1,
        exPath: [],
      });
    }
    populateChecked(gameRef, engineRef, t, inCheckSetter);
  }

  function handleToSubmit() {
    handleGameMoveClick({
      moveNumber: explorationRef.current.nodes.length - 1,
      exPath: [focus.exPath[0]],
    });
    populateChecked(gameRef, engineRef, t, inCheckSetter);
  }

  const applyAuthGamePayload = (game0) => {
    const nextGame = mergeIncomingArenaGame(game0, gameRef.current);
    const priorNodeCount = explorationRef.current?.nodes?.length ?? 0;
    const priorTip =
      priorNodeCount > 0
        ? explorationRef.current.nodes[priorNodeCount - 1]
        : null;
    const perGameSettings =
      game0.me > -1 && sessionMe
        ? game0.players.find((p) => p.id === sessionMe.id)?.settings
        : {};
    setupGame(
      nextGame,
      gameRef,
      sessionMe,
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
      canPublishSetter,
      resolveDisplay(
        perGameSettings,
        sessionMe?.settings,
        game0.metaGame,
        sessionDisplayOverride
      ),
      navigate
    );
    const newNodeCount = explorationRef.current.nodes.length;
    if (
      gameRef.current.canExplore &&
      priorTip &&
      newNodeCount > priorNodeCount
    ) {
      mergeExistingExploration(
        priorNodeCount - 1,
        priorTip,
        explorationRef.current.nodes
      );
    }
    if (gameRef.current.customColours) {
      publishGameColors({ state: engineRef.current.state() });
    }
    dbgameSetter(nextGame);
  };

  const runTeachingRpc = async (query) => {
    teachingBusySetter(true);
    try {
      const res = await callAuthApi(query, {
        id: gameRef.current.id,
        metaGame: gameRef.current.metaGame,
        cbit,
      });
      if (!res) return;
      const parsed = await parseAuthResponse(res);
      if (!parsed.ok) {
        throw new Error(parsed.error);
      }
      applyAuthGamePayload(parsed.data);
    } catch (err) {
      setError(`${query} failed with: ${err.message}`);
    } finally {
      teachingBusySetter(false);
    }
  };

  const handleTeachingGrant = () => runTeachingRpc("teaching_grant_undo");
  const handleTeachingKeep = () => runTeachingRpc("teaching_keep_move");
  const handleTeachingUndo = () => runTeachingRpc("teaching_undo_move");

  const handlePieConfirmed = async () => {
    showPieConfirmSetter(false);
    if (
      gameRef.current?.teachingUndo ||
      gameRef.current?.teachingMode === true
    ) {
      return;
    }
    console.log("Pie invoked!");
    try {
      const res = await callAuthApi("invoke_pie", {
        id: gameRef.current.id,
        metaGame: gameRef.current.metaGame,
        cbit: cbit,
      });
      if (!res) return;
      const parsed = await parseAuthResponse(res);
      if (!parsed.ok) {
        throw new Error(parsed.error);
      }
      pieInvokedSetter(true);
      gameRef.current.pieInvoked = true;
    } catch (err) {
      setError(`invoke_pie failed with ${err.message}`);
    }
  };

  const handlePie = () => {
    if (
      gameRef.current?.teachingUndo ||
      gameRef.current?.teachingMode === true
    ) {
      return;
    }
    showPieConfirmSetter(true);
  };

  const handleClosePieConfirm = () => {
    showPieConfirmSetter(false);
  };

  // handler when user types a move, selects a move (from list of available moves) or clicks on his stash.
  const handleMove = (value) => {
    if (gameRef.current?.teachingUndo) {
      return;
    }
    apPerfRun("explore.handleMove.total", () => {
      const gameEngineTmp = apPerfRun("explore.handleMove.createEngine", () =>
        createEngineAtFocus(
          gameRef.current,
          explorationRef.current.nodes,
          focus
        )
      );
      let result;
      if (gameRef.current.simultaneous) {
        result = apPerfRun("explore.handleMove.validateMove", () =>
          gameEngineTmp.validateMove(value, gameRef.current.me + 1)
        );
      } else {
        result = apPerfRun("explore.handleMove.validateMove", () =>
          gameEngineTmp.validateMove(value)
        );
      }
      result.move = value;
      result.rendered = move.rendered;
      apPerfRun("explore.handleMove.processNewMove", () =>
        processNewMove(
          result,
          explorer,
          globalMe,
          focus,
          gameRef,
          movesRef,
          statusRef,
          explorationRef.current.nodes,
          errorMessageRef,
          partialMoveRenderRef,
          renderrepSetter,
          engineRef,
          errorSetter,
          focusSetter,
          moveSetter,
          displaySettings,
          navigate,
          t
        )
      );
      apPerfRun("explore.handleMove.afterHooks", () => {
        populateChecked(gameRef, engineRef, t, inCheckSetter);
        publishGameColors({ state: engineRef.current.state() });
      });
    });
  };

  // handler when user clicks on "complete move" (for a partial move that could be complete)
  const handleView = () => {
    const gameEngineTmp = createEngineAtFocus(
      gameRef.current,
      explorationRef.current.nodes,
      focus
    );
    const validate = (value) =>
      gameRef.current.simultaneous
        ? gameEngineTmp.validateMove(value, gameRef.current.me + 1)
        : gameEngineTmp.validateMove(value);
    const newmove = completePartialMoveFromDraft({
      move,
      moveDraft: moveDraftRef.current,
      validate,
    });
    processNewMove(
      newmove,
      explorer,
      globalMe,
      focus,
      gameRef,
      movesRef,
      statusRef,
      explorationRef.current.nodes,
      errorMessageRef,
      partialMoveRenderRef,
      renderrepSetter,
      engineRef,
      errorSetter,
      focusSetter,
      moveSetter,
      displaySettings,
      navigate,
      t
    );
    populateChecked(gameRef, engineRef, t, inCheckSetter);
  };

  const appendMovePart = useCallback(
    (movePart, handler) => {
      const next = appendMovePartToDraft(
        moveDraftRef.current,
        movePart,
        handler
      );
      setMoveDraft(next);
      if (!textareaMode) {
        handleMove(next);
      }
    },
    [handleMove, moveDraftRef, setMoveDraft, textareaMode]
  );

  const handleStashClick = (player, count, movePart, handler) => {
    appendMovePart(movePart, handler);
  };

  const commitMoveDraft = useCallback(() => {
    handleMove(moveDraftRef.current);
  }, [handleMove, moveDraftRef]);

  const handleTextareaModeChange = useCallback(
    (enabled) => {
      setTextareaModeBase(enabled, {
        confirmDiscard: () =>
          window.confirm(t("gameMove.moveEntry.discardUnappliedConfirm")),
      });
    },
    [setTextareaModeBase, t]
  );

  useEffect(() => {
    initialMoveFromUrlAppliedRef.current = false;
  }, [gameID]);

  useEffect(() => {
    let stackExpandOptions = {};

    function expandStackColumn(col, row, panelId) {
      const svg = stackImage.current?.querySelector("svg");
      if (svg !== null) svg.remove();
      stackExpandOptions.divid = "stack";
      stackExpandOptions.svgid = "theStackSVG";
      stackExpandOptions.colourContext = effectiveColourContext;
      const engine = engineRef.current;
      const columnRep =
        panelId !== undefined && panelId !== null && panelId !== ""
          ? engine.renderColumn(col, row, panelId)
          : engine.renderColumn(col, row);
      render(columnRep, stackExpandOptions);
    }

    if (renderrep !== null && displaySettings !== null) {
      apPerfRun("explore.boardEffect", () => {
      const generation = ++boardRenderGenerationRef.current;

      stackExpandOptions = {};
      const currentGame = gameRef.current;
      const baseOptions = {
        svgid: "theBoardSVG",
        showAnnotations: displaySettings.annotate,
      };
      const canExplore = focusRef.current?.canExplore;
      const { layers, boardRenderIndex: nextIndex } = renderLiveBoardLayers({
        renderrep,
        metaGame,
        globalMe: globalMeRef.current,
        seatRotate: displaySettings.rotate,
        inputMode: displaySettings.inputMode,
        baseOptions,
        applyColourOpts: (options) => {
          setRendererColourOpts({
            options,
            metaGame,
            isParticipant: currentGame?.me,
            context: effectiveColourContext,
            globalMe: globalMeRef.current,
            engine: engineRef.current,
            numPlayers: currentGame?.players?.length,
            sharedPieces: currentGame?.sharedPieces,
          });
        },
        applyGlyphMap: (options, rawRep) => {
          setGlyphMapOpt({
            options,
            metaGame,
            globalMe: globalMeRef.current,
            renderRep: rawRep,
          });
        },
        canBoardClick: !!canExplore,
        clickBoardContextRef,
        onBoardClick: (row, col, piece, ui) => {
          boardClickHandlerRef.current(row, col, piece, ui);
        },
        stackExpanding: !!currentGame?.stackExpanding,
        onStackColumnHover: currentGame?.stackExpanding
          ? expandStackColumn
          : undefined,
      });
      if (
        !shouldCommitBoardRender({
          generationAtStart: generation,
          generationNow: boardRenderGenerationRef.current,
          renderrepAtStart: renderrep,
          renderrepLatest: renderrepRef.current,
        })
      ) {
        return;
      }
      setBoardRenderIndex(nextIndex);
      setRendered([...layers]);
      });
    }
  }, [
    renderrep,
    displaySettings,
    displaySettings?.inputMode,
    effectiveColourContext,
    boardKey,
    metaGame,
    colorMode,
    focus?.canExplore,
    focus?.moveNumber,
    focusExPathKey,
    globalMe,
  ]);

  useEffect(() => {
    populateChecked(gameRef, engineRef, t, inCheckSetter);
  }, [t, focus?.moveNumber, focusExPathKey, globalMe?.settings?.all?.hideSpoilers]);

  useEffect(() => {
    if (!gameRef.current?.customColours) return;
    gameRef.current = {
      ...gameRef.current,
      colors: gameRef.current.colors,
    };
    bumpGameColorsRevision((v) => v + 1);
  }, [effectiveColourContext]);

  const setError = (error) => {
    if (error.Message !== undefined) errorMessageRef.current = error.Message;
    else errorMessageRef.current = JSON.stringify(error);
    errorSetter(true);
  };

  const handleUpdateRenderOptions = () => {
    showSettingsSetter(true);
  };

  useEffect(() => {
    /**
     * Takes the current renderrep and deduces the correct minimum rotation increment.
     * A value of 0 means the board may not be rotated.
     */
    const getRotationIncrement = (metaGame, rep, engine) => {
      if (
        "renderer" in rep &&
        rep.renderer !== undefined &&
        (rep.renderer === "stacking-tiles" ||
          rep.renderer === "stacking-3D" ||
          rep.renderer === "entropy" ||
          rep.renderer === "freespace" ||
          rep.renderer === "polyomino")
      ) {
        return 0;
      }
      if (
        "renderer" in rep &&
        rep.renderer !== undefined &&
        (rep.renderer === "isometric" || rep.renderer.startsWith("conhex"))
      ) {
        return 90;
      }

      const info = gameinfo.get(metaGame);
      if (info === undefined) {
        return 0;
      }
      if (flagSetIncludes(effectiveFlags(engine, metaGame), "custom-rotation")) {
        const increment = engine.getCustomRotation();
        if (increment !== undefined) {
          return increment;
        }
      }
      if (
        "board" in rep &&
        rep.board !== undefined &&
        "style" in rep.board &&
        rep.board.style !== undefined
      ) {
        const style = rep.board.style;
        if (
          style.startsWith("squares") ||
          style.startsWith("vertex") ||
          style === "pegboard" ||
          style === "hex-slanted" ||
          style.startsWith("hex-odd") ||
          style.startsWith("hex-even") ||
          style === "snubsquare" ||
          style.startsWith("cairo") ||
          style === "triangles-stacked" ||
          style === "sowing-round"
        ) {
          return 90;
        }
        if (style.startsWith("hex-of")) {
          return 30;
        }
        if (style === "sowing") {
          return 180;
        }
      }
      return 0;
    };
    if (renderrep !== null && engineRef.current !== null) {
      const repForRotation = primaryRenderRepForUi(renderrep);
      rotIncrementSetter(
        getRotationIncrement(metaGame, repForRotation, engineRef.current)
      );
    } else {
      rotIncrementSetter(0);
    }
  }, [renderrep, metaGame, globalMe]);

  const handleRotate = async (dir) => {
    let newGameSettings = cloneDeep(gameSettings);
    if (newGameSettings === undefined) newGameSettings = {};
    let rotate = newGameSettings.rotate;
    if (rotate === undefined) rotate = 0;
    if (dir === "CW") {
      rotate += rotIncrement;
    } else {
      rotate -= rotIncrement;
    }
    rotate = rotate % 360;
    while (rotate < 0) {
      rotate += 360;
    }
    newGameSettings.rotate = rotate;
    processNewSettings(
      newGameSettings,
      userSettings,
      gameRef,
      settingsSetter,
      gameSettingsSetter,
      userSettingsSetter,
      globalMe,
      effectiveColourContext
    );
    if (game.me > -1) {
      try {
        await callAuthApi("update_game_settings", {
          game: game.id,
          metaGame: game.metaGame,
          cbit: cbit,
          settings: newGameSettings,
        });
      } catch (error) {
        setError(`handleRotate update_game_settings error: ${error}`);
      }
    }
  };

  const processUpdatedSettings = (newGameSettings, newUserSettings) => {
    sessionDisplayOverrideSetter(null);
    clearSessionDisplayOverride(gameID);
    // console.log("processUpdatedSettings", newGameSettings, newUserSettings);
    // Update dbgame's player settings so the main useEffect always has correct data
    if (dbgame !== null && gameRef.current?.me > -1) {
      const player = dbgame.players.find((p) => p.id === globalMe.id);
      if (player) {
        player.settings = cloneDeep(newGameSettings);
      }
    }
    const prevInputMode = resolveInputMode(
      gameSettings,
      userSettings,
      metaGame
    );
    const newSettings = processNewSettings(
      newGameSettings,
      newUserSettings,
      gameRef,
      settingsSetter,
      gameSettingsSetter,
      userSettingsSetter,
      globalMe,
      effectiveColourContext
    );
    if (newSettings) {
      const defs = gameinfo.get(metaGame)?.inputModes;
      const nextInputMode = newSettings.inputMode;
      if (
        defs?.length &&
        prevInputMode !== nextInputMode &&
        gameRef.current
      ) {
        partialMoveRenderRef.current = false;
        setMoveDraft("");
        const g = gameRef.current;
        const engine = createEngineAtFocus(
          g,
          explorationRef.current.nodes,
          focusRef.current
        );
        setStatus(engine, g, false, "", statusRef.current);
        engineRef.current = engine;
        if (!g.noMoves && focusRef.current?.canExplore) {
          movesRef.current = g.simultaneous
            ? engine.moves(g.me + 1)
            : engine.moves();
        }
        if (g.simultaneous) {
          moveSetter({
            ...engine.validateMove("", g.me + 1),
            rendered: "",
            move: "",
          });
        } else {
          moveSetter({
            ...engine.validateMove(""),
            rendered: "",
            move: "",
          });
        }
        boardKeySetter(nanoid());
      }
      const newRenderRep = resolveRenderLabels(
        engineRef.current.render(
          buildRenderDisplayOpts(
            gameRef.current.metaGame,
            newSettings.display,
            buildGameMoveRenderExtras(gameRef.current)
          )
        ),
        gameRef.current.players,
        useStore.getState().users
      );
      renderrepSetter(newRenderRep);
      gameRef.current.stackExpanding = stackExpandingForRender(
        gameRef.current.metaGame,
        engineRef.current,
        newRenderRep,
      );
    }
  };

  const handleSettingsClose = () => {
    showSettingsSetter(false);
  };

  const handleSettingsSave = () => {
    showSettingsSetter(false);
  };

  const handleCycleAltDisplay = () => {
    const next = nextDisplayOption(metaGame, displaySettings?.display);
    sessionDisplayOverrideSetter(next);
    writeSessionDisplayOverride(gameID, next);
  };

  const handleMark = (mark) => {
    let node = getFocusNode(
      explorationRef.current.nodes,
      gameRef.current,
      focus
    );
    node.SetOutcome(mark);
    if (gameRef.current.gameOver)
      fixMoveOutcomes(explorationRef.current.nodes, focus.moveNumber);
    scheduleSaveExploration(
      explorationRef.current.nodes,
      focus.moveNumber + 1,
      game,
      globalMe,
      explorer,
      errorSetter,
      errorMessageRef,
      focus,
      navigate
    );
    bumpExploration();
  };

  const applySubmitMoveResponse = useCallback(
    (game0) => {
      const nextGame = mergeIncomingArenaGame(game0, gameRef.current);
      setMyMove((myMove) => [...myMove.filter((x) => x.id !== gameID)]);
      const priorNodeCount = explorationRef.current?.nodes?.length ?? 0;
      const priorTip =
        priorNodeCount > 0
          ? explorationRef.current.nodes[priorNodeCount - 1]
          : null;
      const perGameSettings =
        game0.me > -1 && sessionMe
          ? game0.players.find((p) => p.id === sessionMe.id)?.settings
          : {};
      setupGame(
        nextGame,
        gameRef,
        sessionMe,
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
        canPublishSetter,
        resolveDisplay(
          perGameSettings,
          sessionMe?.settings,
          game0.metaGame,
          sessionDisplayOverride
        ),
        navigate
      );
      const newNodeCount = explorationRef.current.nodes.length;
      if (
        gameRef.current.canExplore &&
        priorTip &&
        newNodeCount > priorNodeCount
      ) {
        mergeExistingExploration(
          priorNodeCount - 1,
          priorTip,
          explorationRef.current.nodes
        );
      }
      if (gameRef.current.customColours) {
        publishGameColors({ state: engineRef.current.state() });
      }
      dbgameSetter(nextGame);
    },
    [
      dbgameSetter,
      explorer,
      gameID,
      navigate,
      publishGameColors,
      sessionDisplayOverride,
      sessionMe,
      setMyMove,
      mergeIncomingArenaGame,
    ]
  );

  const fetchGameAfterSubmitMismatch = useCallback(async () => {
    const res = await callAuthApi(
      "get_game",
      {
        id: gameID,
        metaGame,
        cbit,
      },
      false
    );
    if (!res) {
      return null;
    }
    const parsed = await parseAuthResponse(res);
    return parsed.ok ? parsed.data : null;
  }, [cbit, gameID, metaGame]);

  const submitMove = useCallback(
    async (m, draw) => {
      if (submitMoveInFlightRef.current) {
        return;
      }
      submitMoveInFlightRef.current = true;
      try {
        if (gameRef.current.teachingUndo) {
          setError("Finish teaching review (keep or undo) before playing.");
          return;
        }
        if (gameRef.current.gameOver || !gameRef.current.canSubmit) {
          setError("It is not your turn or this game is over.");
          return;
        }
        const opponentId = submitMoveOpponentId(
          gameRef.current.players,
          globalMe.id
        );
        const moveQuery = resolveSubmitMoveQuery(
          gameRef.current,
          submitMoveQuery
        );
        const moveSentAt =
          moveQuery === "submit_arena_move" ? Date.now() : undefined;
        await flushSaveExploration(gameRef.current.id);
        const res = await callAuthApi(moveQuery, {
          id: gameRef.current.id,
          metaGame: gameRef.current.metaGame,
          cbit: cbit,
          move: m,
          draw: draw,
          moveNumber: explorationRef.current.nodes.length,
          opponentId,
          exploration: explorationTreeForSave(
            gameRef.current,
            explorationRef.current.nodes,
            explorationRef.current.nodes.length
          ),
          ...(moveSentAt !== undefined ? { moveSentAt } : {}),
        });
        if (!res) {
          return;
        }
        const parsed = await parseAuthResponse(res);
        if (!parsed.ok) {
          throw new Error(parsed.error);
        }
        applySubmitMoveResponse(parsed.data);
      } catch (err) {
        const mismatch = parseMoveNumberMismatch(err.message);
        if (mismatch) {
          const game0 = await fetchGameAfterSubmitMismatch();
          if (game0) {
            applySubmitMoveResponse(game0);
            const nodes = explorationRef.current?.nodes ?? [];
            const tipMove =
              nodes.length > 0 ? nodes[nodes.length - 1].move : null;
            if (
              submitMoveMismatchLooksApplied({
                mismatch,
                explorationNodeCount: nodes.length,
                attemptedMove: m,
                tipMove,
                gameOver: gameRef.current?.gameOver,
              })
            ) {
              return;
            }
          }
        }
        setError(
          `submitMove (move: ${m}, draw: ${draw}) failed with: ${err.message}`
        );
      } finally {
        submitMoveInFlightRef.current = false;
        submittingSetter(false);
      }
    },
    [
      applySubmitMoveResponse,
      cbit,
      fetchGameAfterSubmitMismatch,
      globalMe?.id,
      submitMoveQuery,
    ]
  );

  const handleSubmit = async (draw) => {
    if (
      textareaMode &&
      moveDraftRef.current !== (moveRef.current?.move ?? "")
    ) {
      toast(t("gameMove.moveEntry.commitBeforeSubmit"), { type: "warning" });
      return;
    }
    submittingSetter(true);
    if (globalMe?.settings?.all?.moveConfirmOff) {
      if (draw === "drawaccepted") {
        await submitMove("", draw);
      } else {
        const moveNode = getFocusNode(
          explorationRef.current.nodes,
          gameRef.current,
          focus
        );
        await submitMove(moveNode.move, draw);
      }
    } else {
      submittingSetter(false);
      drawMessageSetter(draw);
      showMoveConfirmSetter(true);
    }
  };

  const submitComment = async (comment) => {
    // ignore blank comments
    if (comment.length > 0 && !/^\s*$/.test(comment)) {
      commentsSetter([
        ...comments,
        {
          comment: comment,
          userId: globalMe.id,
          timeStamp: Date.now(),
          moveNumber: explorationRef.current.nodes.length - 1,
        },
      ]);
      // console.log(comments);
      try {
        // This used to only pass players and meta if game was completed.
        // I don't see any reason for that, so always passing it so lastChat
        // is always calculated, even for in-progress games.
        let players;
        if (
          gameRef.current !== undefined &&
          gameRef.current.players !== undefined
        ) {
          players = [...gameRef.current.players];
        }

        const res = await callAuthApi("submit_comment", {
          id: gameRef.current.id,
          players,
          metaGame: metaGame,
          comment: comment,
          moveNumber: explorationRef.current.nodes.length - 1,
        });
        if (!res) return;
        const parsed = await parseAuthResponse(res);
        if (!parsed.ok) {
          setError(`submit_comment failed: ${parsed.error}`);
        } else if (
          (!gameRef.current.commented || gameRef.current.commented < 1) &&
          isInterestingComment(comment)
        ) {
          // Update local game object if flag was updated
          gameRef.current.commented = 1;
        }
      } catch (err) {
        console.log(err);
        //setError(err.message);
      }
    }
  };

  const submitNodeComment = async (comment) => {
    // ignore blank comments
    if (comment.length > 0 && !/^\s*$/.test(comment)) {
      const node = getFocusNode(
        explorationRef.current.nodes,
        gameRef.current,
        focus
      );
      node.AddComment({ userId: globalMe.id, comment, timeStamp: Date.now() });
      saveExploration(
        explorationRef.current.nodes,
        focus.moveNumber + 1,
        game,
        globalMe,
        explorer,
        errorSetter,
        errorMessageRef,
        focus,
        navigate,
        true // commentJustAdded
      );
      bumpExploration();
    }
  };

  const handleResign = () => {
    showResignConfirmSetter(true);
  };

  const handleCloseMoveConfirm = () => {
    submittingSetter(false);
    showMoveConfirmSetter(false);
  };

  const handleMoveConfirmedImmediate = useCallback(async () => {
    showMoveConfirmSetter(false);
    submittingSetter(true);
    if (drawMessage === "drawaccepted") {
      await submitMove("", drawMessage);
    } else {
      const m = getFocusNode(
        explorationRef.current.nodes,
        gameRef.current,
        focusRef.current ?? focus
      ).move;
      await submitMove(m, drawMessage);
    }
  }, [drawMessage, focus, submitMove]);

  const handleMoveConfirmed = useMemo(
    () =>
      debounce(
        () => {
          void handleMoveConfirmedImmediate();
        },
        500,
        { leading: true, trailing: false }
      ),
    [handleMoveConfirmedImmediate]
  );

  useEffect(
    () => () => {
      handleMoveConfirmed.cancel();
    },
    [handleMoveConfirmed]
  );

  const handleCloseResignConfirm = () => {
    showResignConfirmSetter(false);
  };

  const handleResignConfirmed = async () => {
    showResignConfirmSetter(false);
    submittingSetter(true);
    submitMove("resign", false);
  };

  const handleDeleteExploration = () => {
    if (
      getFocusNode(explorationRef.current.nodes, gameRef.current, focus)
        .children.length > 0
    ) {
      // only confirm if non leaf node
      showDeleteSubtreeConfirmSetter(true);
    } else {
      handleDeleteSubtreeConfirmed();
    }
  };

  const handleCloseDeleteSubtreeConfirm = () => {
    showDeleteSubtreeConfirmSetter(false);
  };

  const handleDeleteSubtreeConfirmed = async () => {
    showDeleteSubtreeConfirmSetter(false);
    let node = getFocusNode(
      explorationRef.current.nodes,
      gameRef.current,
      focus
    );
    node.DeleteNode();
    let foc = cloneDeep(focus);
    foc.exPath.pop();
    if (gameRef.current.gameOver)
      fixMoveOutcomes(explorationRef.current.nodes, focus.moveNumber);
    scheduleSaveExploration(
      explorationRef.current.nodes,
      focus.moveNumber + 1,
      game,
      globalMe,
      explorer,
      errorSetter,
      errorMessageRef,
      foc,
      navigate
    );
    handleGameMoveClick(foc);
  };

  const handleTimeout = () => {
    showTimeoutConfirmSetter(true);
  };

  const handleCloseTimeoutConfirm = () => {
    showTimeoutConfirmSetter(false);
  };

  const handleTimeoutConfirmed = async () => {
    showTimeoutConfirmSetter(false);
    submittingSetter(true);
    try {
      await checkTime("timeloss");
    } finally {
      submittingSetter(false);
    }
  };

  // Handler for marking/unmarking a premove
  const handlePremove = () => {
    const node = getFocusNode(
      explorationRef.current.nodes,
      gameRef.current,
      focus
    );

    // If already a premove, just toggle it off without confirmation
    if (node.premove) {
      node.SetPremove(false);
      scheduleSaveExploration(
        explorationRef.current.nodes,
        focus.moveNumber + 1,
        game,
        globalMe,
        explorer,
        errorSetter,
        errorMessageRef,
        focus,
        navigate
      );
      bumpExploration();
      return;
    }

    // Check if this is the first premove or if we're changing an existing one
    const siblingHasPremove = node.HasSiblingPremove();

    // Show confirmation dialog for first premove or when changing
    pendingPremoveActionSetter({ node, isChange: siblingHasPremove });
    showPremoveConfirmSetter(true);
  };

  moveEntryHandlersRef.current = {
    handleMove,
    handleMark,
    handleSubmit,
    handleToSubmit,
    handleView,
    handleResign,
    handleTimeout,
    handleReset,
    handlePie,
    handleDeleteExploration,
    handlePremove,
    handleTeachingGrant,
    handleTeachingKeep,
    handleTeachingUndo,
  };

  const handleClosePremoveConfirm = () => {
    showPremoveConfirmSetter(false);
    pendingPremoveActionSetter(null);
  };

  const handlePremoveConfirmed = () => {
    showPremoveConfirmSetter(false);
    if (pendingPremoveAction && pendingPremoveAction.node) {
      pendingPremoveAction.node.SetPremove(true);
      scheduleSaveExploration(
        explorationRef.current.nodes,
        focus.moveNumber + 1,
        game,
        globalMe,
        explorer,
        errorSetter,
        errorMessageRef,
        focus,
        navigate
      );
      bumpExploration();
    }
    pendingPremoveActionSetter(null);
  };

  const handleInjection = async () => {
    if (
      injectedState !== undefined &&
      injectedState !== null &&
      injectedState.length > 0
    ) {
      // For those games that compress the state, we need to compress first, because we show the decomressed state to be copied.
      let tmpEngine = GameFactory(metaGame, injectedState);
      const injectedState2 = tmpEngine.serialize(); // NOT cheapSerialize!

      try {
        const res = await callAuthApi("set_game_state", {
          id: gameID,
          metaGame: metaGame,
          newState: injectedState2,
        });
        if (res) {
          const parsed = await parseAuthResponse(res);
          if (!parsed.ok) {
            errorMessageRef.current = `set_game_state failed, game = ${gameID}, metaGame = ${metaGame}: ${parsed.error}`;
            errorSetter(true);
          } else {
            let game0 = parsed.data;
            const perGameSettings =
              game0.me > -1 && sessionMe
                ? game0.players.find((p) => p.id === sessionMe.id)?.settings
                : {};
            setupGame(
              game0,
              gameRef,
              sessionMe,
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
              canPublishSetter,
              resolveDisplay(
                perGameSettings,
                sessionMe?.settings,
                game0.metaGame,
                sessionDisplayOverride
              ),
              navigate
            );
          }
        }
      } catch (error) {
        console.log(error);
        errorMessageRef.current = error.message;
        errorSetter(true);
      }

      gameRef.current.state = injectedState2;
      showInjectSetter(false);
    }
  };

  const handleCustomize = () => {
    if (renderrep) {
      navigate(`/customize/${metaGame}`, {
        state: { inJSON: JSON.stringify(renderrep, null, 2) },
      });
    }
  };

  const buildGameSummary = useCallback(() => {
    if (!dbgame) return null;
    return {
      id: dbgame.id,
      metaGame: dbgame.metaGame || metaGame,
      players: dbgame.players,
      toMove: dbgame.toMove,
      lastMoveTime: dbgame.lastMoveTime,
      lastChat: dbgame.lastChat,
      seen: dbgame.seen,
      numMoves: dbgame.numMoves,
      gameStarted: dbgame.gameStarted,
      gameEnded: dbgame.gameEnded,
      variants: dbgame.variants,
    };
  }, [dbgame, metaGame]);

  const runMarkAction = useCallback(
    async (action) => {
      if (marksBusy) return;
      marksBusySetter(true);
      try {
        const res = await action();
        if (res?.cancelled) return;
        if (!res?.ok) {
          toast.error(res.error || t("Error"));
        }
      } finally {
        marksBusySetter(false);
      }
    },
    [marksBusy, t]
  );

  const handleWatchToggle = useCallback(() => {
    const watching = isWatched(globalMe, gameID);
    const gameSummary = buildGameSummary();
    runMarkAction(async () => {
      const res = await toggleWatch({
        metaGame,
        id: gameID,
        gameSummary,
        watching,
      });
      if (res.ok) {
        watchCountSetter((c) => Math.max(0, c + (watching ? -1 : 1)));
      }
      return res;
    });
  }, [globalMe, gameID, metaGame, buildGameSummary, runMarkAction]);

  const handleHighlightToggle = useCallback(() => {
    const highlighted = isHighlighted(globalMe, gameID);
    runMarkAction(() =>
      toggleHighlight({
        metaGame,
        id: gameID,
        gameSummary: buildGameSummary(),
        highlighted,
      })
    );
  }, [globalMe, gameID, metaGame, buildGameSummary, runMarkAction]);

  const handleRecommendToggle = useCallback(() => {
    const recommended = isRecommended(globalMe, metaGame, gameID);
    if (!recommended && recommendCountForMeta(globalMe, metaGame) >= 2) {
      toast.error(t("gameMarks.recommendLimit"));
      return;
    }
    runMarkAction(() =>
      toggleRecommend({
        metaGame,
        id: gameID,
        gameSummary: buildGameSummary(),
        recommended,
      })
    );
  }, [globalMe, gameID, metaGame, buildGameSummary, runMarkAction, t]);

  const gameMarkProps = useMemo(() => {
    if (!globalMe?.id || !dbgame) return null;
    const participant = isParticipant(dbgame, globalMe.id);
    const completed = isGameCompleted(dbgame);
    const showWatch = !participant;
    const showHighlight = participant && completed;
    const showRecommend = completed;
    if (!showWatch && !showHighlight && !showRecommend) return null;
    return {
      screenWidth,
      showWatch,
      showHighlight,
      showRecommend,
      watching: isWatched(globalMe, gameID),
      highlighted: isHighlighted(globalMe, gameID),
      recommended: isRecommended(globalMe, metaGame, gameID),
      onWatch: handleWatchToggle,
      onHighlight: handleHighlightToggle,
      onRecommend: handleRecommendToggle,
      busy: marksBusy,
    };
  }, [
    globalMe,
    dbgame,
    gameID,
    metaGame,
    screenWidth,
    marksBusy,
    handleWatchToggle,
    handleHighlightToggle,
    handleRecommendToggle,
  ]);

  const displayRenderRepJson = useMemo(
    () => getDisplayedRenderRepJson(renderrep, boardRenderIndex),
    [renderrep, boardRenderIndex]
  );

  const [showBoardExportGif, showBoardExportGifSetter] = useState(false);
  const [boardExportBusy, boardExportBusySetter] = useState(false);

  const boardExportPathFrames = useMemo(() => {
    void explorationVersion;
    const currentGame = gameRef.current;
    const nodes = explorationRef.current?.nodes;
    if (!currentGame || !nodes?.length || !focus) return [];
    const path = getPathToFocus(nodes, currentGame, focus);
    return buildPathFrameOptions(path, nodes, getFocusNode, currentGame, t);
  }, [focus, explorationVersion, t]);

  const handleExportBoardPng = useCallback(async () => {
    const currentGame = gameRef.current;
    if (!currentGame || rendered.length === 0) return;
    try {
      await exportCurrentBoardPng({
        renderrep,
        rendered,
        metaGame,
        gameId: gameID,
        settings: displaySettings,
        colourContext: effectiveColourContext,
        globalMe: globalMeRef.current,
        isParticipant: currentGame.me,
        numPlayers: currentGame.players?.length,
      });
      toast(t("boardExport.pngSuccess"));
    } catch (err) {
      toast(t("boardExport.failed", { error: err.message || String(err) }), {
        type: "error",
      });
    }
  }, [
    rendered,
    renderrep,
    metaGame,
    gameID,
    displaySettings,
    effectiveColourContext,
    t,
  ]);

  const handleExportBoardGif = useCallback(
    async ({ delaySec, startPathIndex, endPathIndex }) => {
      const currentGame = gameRef.current;
      const nodes = explorationRef.current?.nodes;
      if (!currentGame || !nodes?.length || !focus || rendered.length === 0) {
        return;
      }
      boardExportBusySetter(true);
      let progressToast;
      try {
        await exportBoardGif({
          exploration: nodes,
          game: currentGame,
          focus,
          getFocusNode,
          players: currentGame.players,
          users: useStore.getState().users,
          display: displaySettings?.display,
          metaGame,
          gameId: gameID,
          settings: displaySettings,
          colourContext: effectiveColourContext,
          globalMe: globalMeRef.current,
          isParticipant: currentGame.me,
          delaySec,
          startPathIndex,
          endPathIndex,
          onProgress: (current, total) => {
            if (progressToast) {
              toast.dismiss(progressToast);
            }
            progressToast = toast(
              t("boardExport.progress", { current, total }),
              { autoClose: false }
            );
          },
        });
        if (progressToast) {
          toast.dismiss(progressToast);
        }
        toast(t("boardExport.gifSuccess"));
        showBoardExportGifSetter(false);
      } catch (err) {
        if (progressToast) {
          toast.dismiss(progressToast);
        }
        const message = err.message?.startsWith("FRAME_CAP:")
          ? t("boardExport.frameCap", {
              max: MAX_GIF_FRAMES,
            })
          : t("boardExport.failed", {
              error: err.message || String(err),
            });
        toast(message, { type: "error" });
      } finally {
        boardExportBusySetter(false);
      }
    },
    [
      focus,
      rendered.length,
      metaGame,
      gameID,
      displaySettings,
      effectiveColourContext,
      t,
    ]
  );

  const handleInjectChange = (e) => {
    injectedStateSetter(e.target.value);
  };

  const handleExplorer = () => {
    let game = gameRef.current;
    game.canExplore = sessionExplorationAllowed(game);
    let focus0 = cloneDeep(focus);
    focus0.canExplore = canExploreMove(
      gameRef.current,
      explorationRef.current.nodes,
      focus0
    );
    if (
      focus0.canExplore &&
      !focus.canExplore &&
      !game.noMoves &&
      (game.canSubmit || (!game.simultaneous && game.numPlayers === 2))
    ) {
      const engine = createEngineAtFocus(
        game,
        explorationRef.current.nodes,
        focus
      );
      if (game.simultaneous) movesRef.current = engine.moves(game.me + 1);
      else movesRef.current = engine.moves();
    }
    focusSetter(focus0);
    setCanPublish(
      game,
      explorationRef.current.nodes,
      sessionMe,
      canPublishSetter
    );
    explorerSetter(true);
  };

  const handlePublishExploration = async () => {
    console.log("Fetching private exploration data");
    canPublishSetter("publishing");
    try {
      // mark game as published (don't await)
      callAuthApi(
        "mark_published",
        {
          id: gameID,
          metagame: gameRef.current.metaGame,
        },
        false
      );
      // fetch private exploration data
      const res = await callAuthApi(
        "get_private_exploration",
        {
          id: gameID,
        },
        false
      );
      if (res) {
        const parsed = await parseAuthResponse(res);
        if (!parsed.ok) {
          errorMessageRef.current = `get_private_exploration failed, game = ${gameID}: ${parsed.error}`;
          errorSetter(true);
        } else if (parsed.data) {
            let data = parsed.data;
            data = data.map((d) => {
              if (d && typeof d.tree === "string") {
                d.tree = JSON.parse(d.tree);
              }
              return d;
            });
            mergePrivateExploration(
              gameRef.current,
              explorationRef.current.nodes,
              data,
              sessionMe,
              errorSetter,
              errorMessageRef
            );
            canPublishSetter("no");
        }
      }
    } catch (error) {
      console.log(error);
      errorMessageRef.current = `handlePublishExploration failed with: ${error.message}`;
      errorSetter(true);
    }
  };

  const refreshNextGame = () => {
    async function fetchData() {
      try {
        const res = await callAuthApi("next_game", {}, false);
        if (res) {
          const parsed = await parseAuthResponse(res);
          if (!parsed.ok) {
            errorMessageRef.current = `next_game failed: ${parsed.error}`;
            errorSetter(true);
            return [];
          }
          return parsed.data;
        } else {
          return [];
        }
      } catch (error) {
        console.log(error);
        errorMessageRef.current = `next_game failed with: ${error.message}`;
        errorSetter(true);
        return [];
      }
    }
    fetchData().then((result) => {
      setMyMove(result);
      if (Array.isArray(result) && result.length > 0) {
        const next = result[0];
        navigateToTop(`${moveBasePath}/${next.metaGame}/0/${next.id}`);
      } else {
        navigateToTop("/");
      }
    });
  };

  const handleNextGame = () => {
    const current = gameRef.current;
    if (current && isArenaGame(current) && current.gameOver) {
      navigateToTop(arenaLandingPath());
      return;
    }
    // If the current game is in the list, move it to the end.
    const local = [...myMove];
    const idx = local.findIndex((x) => x.id === gameID);
    if (idx !== -1) {
      const thisgame = local[idx];
      local.splice(idx, 1);
      if (local.length > 0) {
        local.push(thisgame);
        setMyMove(local);
      }
    }
    // Then go to the next game in the list.
    if (local.length === 0) {
      // transfer control to the function that fetches refreshed nextgame data
      return refreshNextGame();
    } else {
      const next = local[0];
      navigateToTop(`${moveBasePath}/${next.metaGame}/0/${next.id}`);
    }
  };

  const navigateToTop = (to) => {
    navigate(to, { replace: true });
    window.scrollTo(0, 0);
  };

  const commentingCompletedGame =
    !error && !!focus && !!gameRef.current && gameRef.current.gameOver;

  const canComment =
    !!globalMe &&
    (commentingCompletedGame ||
      gameRef.current?.me > -1 ||
      globalMe.admin === true);

  const chatComments = useMemo(() => {
    void explorationVersion;
    if (!commentingCompletedGame) {
      return comments;
    }
    return [
      ...(comments || []).map((c) => ({
        ...c,
        inGame: true,
        path:
          c.moveNumber !== undefined
            ? { moveNumber: c.moveNumber, exPath: [] }
            : undefined,
      })),
      ...getAllNodeComments(explorationRef.current.nodes),
    ];
  }, [commentingCompletedGame, comments, explorationVersion]);

  const game = gameRef.current;
  const toMove =
    !error && focus && game
      ? resolvePlayUiToMove(game, explorationRef.current?.nodes, focus)
      : "";

  const arenaOverlayGame = useMemo(() => {
    if (!dbgame || !isArenaGame(dbgame)) {
      return null;
    }
    return dbgame;
  }, [dbgame]);

  const arenaCountdownComplete = useMemo(() => {
    if (arenaCountdownCompleteRef.current) {
      return true;
    }
    if (!dbgame || !isArenaGame(dbgame)) {
      return false;
    }
    if ((dbgame.numMoves ?? 0) > 0) {
      return true;
    }
    const startAt = resolveArenaClockStartAt(dbgame, arenaClockStartAtRef.current);
    if (startAt === undefined) {
      return false;
    }
    return arenaSyncedNow(dbgame, liveClockNow) >= startAt;
  }, [dbgame, liveClockNow, arenaSyncRevision]);

  useEffect(() => {
    if (arenaCountdownComplete) {
      arenaCountdownCompleteRef.current = true;
    }
  }, [arenaCountdownComplete]);

  return {
    moveBasePath,
    liveClockNow,
    liveClockTicking,
    arenaOverlayGame,
    arenaCountdownComplete,
    error,
    isGameLoading: dbgame === null && !error,
    errorMessageRef,
    game,
    toMove,
    metaGame,
    gameID,
    parenthetical,
    tourState,
    startTour,
    showTour,
    showTourSetter,
    startTourSetter,
    handleJoyrideCallback,
    screenWidth,
    verticalLayout,
    verticalLayoutSetter,
    mobileOrder,
    handleMoveUp,
    handleMoveDown,
    statusRef,
    gameRef,
    explorationRef,
    movesRef,
    engineRef,
    focus,
    move,
    moveDraft,
    setMoveDraft,
    textareaMode,
    handleTextareaModeChange,
    commitMoveDraft,
    moveEntryHandlers,
    submitting,
    teachingBusy,
    teachingMoveHandlers: {
      grant: handleTeachingGrant,
      keep: handleTeachingKeep,
      undo: handleTeachingUndo,
    },
    gameRec,
    canPublish,
    handlePublishExploration,
    handleExplorer,
    handleNextGame,
    explorer,
    rendered,
    boardRenderIndex,
    setBoardRenderIndex,
    t,
    locked,
    setLocked,
    setRefresh,
    gameEngine,
    gameNote,
    inCheck,
    rotIncrement,
    stackImage,
    boardImage,
    handleRotate,
    handleUpdateRenderOptions,
    handleCycleAltDisplay,
    altDisplays,
    hasAltDisplays,
    showGameDetailsSetter,
    showGameNoteSetter,
    showGameDumpSetter,
    showCustomCSSSetter,
    showInjectSetter,
    colourContext: effectiveColourContext,
    handleCustomize,
    watchCount,
    gameMarkProps,
    handleStashClick,
    copyHWDiagram,
    settings,
    handleGameMoveClick,
    getFocusNode,
    handlePlaygroundExport,
    handleTeachPositionChallenge,
    teachChallengeOpen,
    teachChallengeDraft,
    closeTeachChallengeModal,
    handleIssueTeachChallenge,
    globalMe,
    sessionPlayerMe: sessionMe,
    chatComments,
    comments,
    explorationVersion,
    commentingCompletedGame,
    canComment,
    submitNodeComment,
    submitComment,
    commentsTooLong,
    showSettings,
    showSettingsSetter,
    setError,
    userSettings,
    gameSettings,
    processUpdatedSettings,
    handleSettingsClose,
    handleSettingsSave,
    showResignConfirm,
    handleResignConfirmed,
    handleCloseResignConfirm,
    showPieConfirm,
    handlePieConfirmed,
    handleClosePieConfirm,
    showDeleteSubtreeConfirm,
    handleDeleteSubtreeConfirmed,
    handleCloseDeleteSubtreeConfirm,
    showPremoveConfirm,
    pendingPremoveAction,
    handlePremoveConfirmed,
    handleClosePremoveConfirm,
    showMoveConfirm,
    handleMoveConfirmed,
    handleCloseMoveConfirm,
    showTimeoutConfirm,
    handleTimeoutConfirmed,
    handleCloseTimeoutConfirm,
    showGameDetails,
    gameDeets,
    designerString,
    coderString,
    showGameDump,
    displayRenderRepJson,
    showInject,
    injectedState,
    handleInjectChange,
    handleInjection,
    showGameNote,
    interimNote,
    interimNoteSetter,
    handleNoteUpdate,
    playerPersonalNoteSubjectId,
    playerPersonalNoteSubjectIdSetter,
    openPlayerPersonalNote,
    showCustomCSS,
    saveCustomCSS,
    newCSS,
    newCSSSetter,
    cssActive,
    cssActiveSetter,
    customCssAccountActive: effectiveCustomCss?.source === "account",
    reportError,
    handleExportBoardPng,
    handleExportBoardGif,
    showBoardExportGif,
    showBoardExportGifSetter,
    boardExportBusy,
    boardExportPathFrames,
    boardExportDisabled:
      rendered.length === 0 || boardExportPathFrames.length === 0,
  };
}
