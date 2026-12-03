import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ReactMarkdown } from "react-markdown/lib/react-markdown";
import rehypeRaw from "rehype-raw";
import { render } from "@abstractplay/renderer";
import { cloneDeep, debounce } from "lodash";
import { gameinfo, GameFactory } from "@abstractplay/gameslib";
import {
  effectiveFlags,
  flagSetIncludes,
} from "../../lib/effectiveGameFlags";
import { useStorageState } from "react-use-storage-state";
import { useGameCustomCss } from "../../hooks/useGameCustomCss";
import { useViewportWidth } from "../../hooks/useViewportWidth";
import { isNarrowViewport } from "../../lib/viewport";
import { useStore } from "../../stores";
import GameMoves from "./GameMoves";
import GameStatus from "./GameStatus";
import MoveEntry from "./MoveEntry";
import MoveAnnotations from "./MoveAnnotations";
import Board from "./Board";
import Modal from "../Modal";
import ClipboardCopy from "../../lib/ClipboardCopy";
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
import BoardExportGifModal from "../BoardExport/BoardExportGifModal";
import { toast } from "react-toastify";
import LabSaveModal from "./LabSaveModal";
import LabRenderOptionsModal from "./LabRenderOptionsModal";
import {
  getFocusNode,
  fixMoveOutcomes,
  recalculateLabOutcomes,
  canExploreMove,
  sanitizeFocus,
  materializeFocusPathStates,
  setLabSessionPersistCallback,
  saveLabExploration,
  serializeSessionExploration,
  serializeMainLineAnnotations,
  getMainLineTipState,
  deleteSpineEntry,
  materializeMainLineSpineStates,
} from "../../lib/Lab/exploration";
import {
  getLabSetting,
  processNewSettings,
  setupColors,
  nextDisplayOption,
} from "../../lib/Lab/settings";
import { resolveInputMode } from "../../lib/inputModeSettings.js";
import { setStatus } from "../../lib/Lab/misc";
import { setRendererColourOpts } from "../../lib/setRendererColourOpts";
import { setGlyphMapOpt } from "../../lib/setGlyphMapOpt";
import { renderLiveBoardLayers } from "../../lib/renderLiveBoardLayers";
import { resolveDisplayRenderRep } from "../../lib/getDisplayRenderRep";
import { canCycleBoardDisplay } from "../../lib/displaySettings.js";
import {
  setupLabGame,
  processNewMove,
  populateChecked,
  updateLabDisplay,
  resetLabSimRoundOnFocus,
} from "../../lib/Lab/gameStuff";
import {
  isSeatSubmitBlocked,
  partialMoveSeat,
  seatEliminated,
} from "../../lib/Lab/simultaneousRound";
import {
  mergeSimRoundIntoBoardSettings,
  persistLabSimRound,
} from "../../lib/Lab/labSimBoardSettings";
import {
  LAB_HIDDEN_VIEW_GOD,
  LAB_HIDDEN_VIEW_LIVE,
  liveStripPlayer,
  normalizeLabHiddenViewMode,
  stateSupportsPlayerStrip,
} from "../../lib/Lab/hiddenView";
import {
  saveLastSession,
  clearLastSession,
  getLabBoardSettings,
  saveLabBoardSettings,
} from "../../lib/Lab/storage";
import { persistNamedPlaygroundSave } from "../../lib/Lab/persistNamedSave";
import { buildStartPositionFromLabSession } from "../../lib/challengeStartPosition";
import { isLabSupportedGame } from "../../lib/Lab/buildGame";
import { getAuthToken } from "../../lib/api";
import { useMoveEntryDraft } from "../../lib/GameMove/useMoveEntryDraft";
import { completePartialMoveFromDraft } from "../../lib/GameMove/completePartialMove";
import { appendMovePartToDraft } from "../../lib/GameMove/moveEntryDraft";
import { getEffectiveColourContext } from "../../lib/effectiveColourContext";
import { serializePlaygroundExport } from "../../lib/Lab/export";

const noop = () => {};

function getRotationIncrement(metaGame, rep, engine) {
  if (
    rep?.renderer &&
    (rep.renderer === "stacking-tiles" ||
      rep.renderer === "stacking-3D" ||
      rep.renderer === "entropy" ||
      rep.renderer === "freespace" ||
      rep.renderer === "polyomino")
  ) {
    return 0;
  }
  if (
    rep?.renderer &&
    (rep.renderer === "isometric" || rep.renderer.startsWith("conhex"))
  ) {
    return 90;
  }
  const info = gameinfo.get(metaGame);
  if (!info) return 0;
  if (flagSetIncludes(effectiveFlags(engine, metaGame), "custom-rotation")) {
    const increment = engine.getCustomRotation();
    if (increment !== undefined) return increment;
  }
  const style = rep?.board?.style;
  if (!style) return 0;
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
  if (style.startsWith("hex-of")) return 60;
  if (style === "sowing") return 180;
  return 0;
}

function LabSession({
  initialGame,
  savedExploration,
  savedMoveAnnotations,
  initialFocus,
  initialGameSettings,
  sessionName,
  loadedSave: initialLoadedSave,
  hasImportCheckpoint = false,
  onLoadedSaveChange,
  onSessionNameChange,
  onExit,
  onResetToImport,
  onClearGame,
  onChallengeFromPosition,
}) {
  const metaGame = initialGame.metaGame;
  const navigate = useNavigate();
  const [renderrep, renderrepSetter] = useState(null);
  const [rendered, setRendered] = useState([]);
  const [boardRenderIndex, setBoardRenderIndex] = useState(0);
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
  const [error, errorSetter] = useState(false);
  const [showDeleteSubtreeConfirm, showDeleteSubtreeConfirmSetter] =
    useState(false);
  const [showClearGameConfirm, showClearGameConfirmSetter] = useState(false);
  const [showGameDetails, showGameDetailsSetter] = useState(false);
  const [showGameDump, showGameDumpSetter] = useState(false);
  const [showSettings, showSettingsSetter] = useState(false);
  const [labBoardSettings, labBoardSettingsSetter] =
    useState(getLabBoardSettings);
  const [gameSettings, gameSettingsSetter] = useState(
    initialGameSettings ?? {}
  );
  const [settings, settingsSetter] = useState(null);
  const [rotIncrement, rotIncrementSetter] = useState(0);
  const [gameEngine, gameEngineSetter] = useState(null);
  const [gameDeets, gameDeetsSetter] = useState(null);
  const [designerString, designerStringSetter] = useState("");
  const [coderString, coderStringSetter] = useState("");
  const screenWidth = useViewportWidth();
  const [verticalLayout, verticalLayoutSetter] = useStorageState(
    "play-vertical-layout",
    false
  );
  const [, bumpGameColorsRevision] = useState(0);
  const [explorationVersion, bumpExplorationVersion] = useState(0);
  const bumpExploration = () => bumpExplorationVersion((v) => v + 1);
  const [inCheck, inCheckSetter] = useState("");
  const [statusRevision, bumpStatusRevision] = useState(0);
  const [showSaveModal, showSaveModalSetter] = useState(false);
  const [saveBusy, saveBusySetter] = useState(false);
  const [loadedSave, loadedSaveSetter] = useState(initialLoadedSave ?? null);
  const globalMe = useStore((state) => state.globalMe);
  const colourContext = useStore((state) => state.colourContext);
  const [customCSS] = useStorageState("custom-css", {});
  useGameCustomCss(metaGame, globalMe, customCSS);
  const [colorMode] = useStorageState("color-mode", "light");
  const errorMessageRef = useRef("");
  const movesRef = useRef(null);
  const statusRef = useRef({});
  const partialMoveRenderRef = useRef(false);
  const focusRef = useRef();
  focusRef.current = focus;
  const globalMeRef = useRef();
  const settingsRef = useRef();
  const tRef = useRef();
  const publishGameColorsRef = useRef();
  const boardClickHandlerRef = useRef();
  const clickBoardContextRef = useRef(undefined);
  const moveEntryHandlersRef = useRef({});
  const moveRef = useRef();
  moveRef.current = move;
  const boardImage = useRef();
  const stackImage = useRef();
  const gameRef = useRef(null);
  const explorationRef = useRef(null);
  const engineRef = useRef(null);
  const hiddenViewMode = normalizeLabHiddenViewMode(
    labBoardSettings?.all?.hiddenViewMode
  );
  const hiddenViewModeRef = useRef(hiddenViewMode);
  hiddenViewModeRef.current = hiddenViewMode;
  const loadedSaveRef = useRef(initialLoadedSave ?? null);
  const pendingFocusRestore = useRef(initialFocus);

  useEffect(() => {
    loadedSaveRef.current = loadedSave;
  }, [loadedSave]);

  const effectiveColourContext = useMemo(
    () => getEffectiveColourContext(colourContext, globalMe, metaGame),
    [colourContext, globalMe, metaGame]
  );

  const { t } = useTranslation();

  const hasAltDisplays = useMemo(
    () => canCycleBoardDisplay(metaGame),
    [metaGame]
  );

  const publishGameColors = useCallback(
    (node) => {
      const game = gameRef.current;
      if (!game?.customColours || !settings) return;
      setupColors(settings, game, globalMe, effectiveColourContext, node);
      gameRef.current = { ...game, colors: game.colors };
      bumpGameColorsRevision((v) => v + 1);
    },
    [settings, globalMe, effectiveColourContext]
  );

  const persistSession = useCallback(() => {
    if (!gameRef.current || !explorationRef.current?.nodes || !focus) return;
    const nodes = explorationRef.current.nodes;
    const safeFocus = sanitizeFocus(nodes, focus);
    const payload = {
      name: sessionName,
      metaGame: gameRef.current.metaGame,
      state: getMainLineTipState(nodes, gameRef.current),
      variants: gameRef.current.selectedVariants ?? [],
      playerCount: gameRef.current.numPlayers,
      focus: {
        moveNumber: safeFocus.moveNumber,
        exPath: [...safeFocus.exPath],
      },
      exploration: serializeSessionExploration(nodes, gameRef.current.gameOver),
      explorationFormat: 2,
      moveAnnotations: serializeMainLineAnnotations(nodes),
      gameSettings: (() => {
        const base = { ...(gameSettings ?? {}) };
        const g = gameRef.current;
        if (g?.simultaneous) {
          base.simActiveSeat = g.labActiveSeat ?? g.me + 1;
          base.simPartialMove = g.partialMove;
          base.simToMove = g.toMove;
        }
        return base;
      })(),
      id: gameRef.current.id,
      loadedSave: loadedSaveRef.current,
    };
    saveLastSession(payload);
  }, [gameSettings, focus, sessionName]);

  const debouncedPersist = useMemo(
    () => debounce(persistSession, 500),
    [persistSession]
  );

  useEffect(() => {
    setLabSessionPersistCallback(() => debouncedPersist());
    return () => {
      setLabSessionPersistCallback(null);
      debouncedPersist.cancel();
      persistSession();
    };
  }, [debouncedPersist, persistSession]);

  useEffect(() => {
    if (focus && gameRef.current && explorationRef.current?.nodes) {
      debouncedPersist();
    }
  }, [focus, debouncedPersist]);

  useEffect(() => {
    const info = gameinfo.get(metaGame);
    gameDeetsSetter(info);
    if (!info) return;
    if (info.playercounts.length > 1) {
      gameEngineSetter(GameFactory(info.uid, 2));
    } else {
      gameEngineSetter(GameFactory(info.uid));
    }
    if (info.people) {
      const fmt = (p) => {
        if (p.urls?.length > 0) {
          let s = `[${p.name}](${p.urls[0]})`;
          if (p.apid) s += ` [(AP)](/player/${p.apid})`;
          return s;
        }
        if (p.apid) return `[${p.name}](/player/${p.apid})`;
        return p.name;
      };
      const designers = info.people
        .filter((p) => p.type === "designer")
        .map(fmt);
      const coders = info.people.filter((p) => p.type === "coder").map(fmt);
      designerStringSetter(
        (designers.length === 1
          ? t("lab.designerOne")
          : t("lab.designersMany")) + designers.join(", ")
      );
      coderStringSetter(
        (coders.length === 1 ? t("lab.coderOne") : t("lab.codersMany")) +
          coders.join(", ")
      );
    }
  }, [metaGame, t]);

  useEffect(() => {
    try {
      const boardSettings = getLabBoardSettings();
      const sessionGameSettings = initialGameSettings ?? {};
      const initialDisplay = getLabSetting(
        "display",
        undefined,
        sessionGameSettings,
        boardSettings,
        metaGame
      );
      const game0 = cloneDeep(initialGame);
      const initialHiddenView = normalizeLabHiddenViewMode(
        boardSettings?.all?.hiddenViewMode
      );
      setupLabGame(
        game0,
        gameRef,
        partialMoveRenderRef,
        renderrepSetter,
        engineRef,
        statusRef,
        movesRef,
        focusSetter,
        explorationRef,
        moveSetter,
        initialDisplay,
        savedExploration,
        savedMoveAnnotations,
        initialFocus,
        initialHiddenView,
        boardSettings
      );
      bumpStatusRevision((v) => v + 1);
      processNewSettings(
        sessionGameSettings,
        boardSettings,
        gameRef,
        settingsSetter,
        gameSettingsSetter,
        labBoardSettingsSetter,
        globalMe,
        effectiveColourContext
      );
      populateChecked(gameRef, engineRef, t, inCheckSetter);
    } catch (err) {
      if (initialFocus) {
        clearLastSession();
      }
      errorMessageRef.current = err.message;
      errorSetter(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (renderrep !== null && engineRef.current !== null) {
      const displayRep = resolveDisplayRenderRep(
        renderrep,
        globalMeRef.current,
        metaGame,
      );
      const repForRotation = Array.isArray(displayRep)
        ? displayRep[displayRep.length - 1]
        : displayRep;
      rotIncrementSetter(
        getRotationIncrement(metaGame, repForRotation, engineRef.current)
      );
    } else {
      rotIncrementSetter(0);
    }
  }, [renderrep, metaGame, globalMe]);

  useEffect(() => {
    if (!gameRef.current?.customColours) return;
    gameRef.current = {
      ...gameRef.current,
      colors: gameRef.current.colors,
    };
    bumpGameColorsRevision((v) => v + 1);
  }, [effectiveColourContext]);

  useEffect(() => {
    if (!gameRef.current || settings === null) return;
    processNewSettings(
      gameSettings ?? {},
      labBoardSettings,
      gameRef,
      settingsSetter,
      gameSettingsSetter,
      labBoardSettingsSetter,
      globalMe,
      effectiveColourContext
    );
    // settings is read only for the null guard but is output of processNewSettings — listing
    // it as a dep causes an infinite update loop. globalMe?.settings is the meaningful dep.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    effectiveColourContext,
    gameSettings,
    labBoardSettings,
    globalMe?.settings,
  ]);

  const handleGameMoveClick = (foc) => {
    const game = gameRef.current;
    const node = getFocusNode(explorationRef.current.nodes, game, foc);
    const engine = GameFactory(game.metaGame, node.state);
    partialMoveRenderRef.current = false;
    resetLabSimRoundOnFocus(game, engine);
    foc.canExplore = canExploreMove(game, explorationRef.current.nodes, foc);
    if (!game.noMoves) {
      movesRef.current = game.simultaneous
        ? engine.moves(game.me + 1)
        : engine.moves();
    }
    focusSetter(foc);
    engineRef.current = engine;
    updateLabDisplay({
      game,
      fullEngine: engine,
      hiddenViewMode: hiddenViewModeRef.current,
      display: settings?.display,
      renderrepSetter,
      statusRef,
    });
    bumpStatusRevision((v) => v + 1);
    if (game.simultaneous) {
      moveSetter({
        ...engine.validateMove("", game.me + 1),
        move: "",
        rendered: "",
      });
    } else {
      moveSetter({ ...engine.validateMove(""), move: "", rendered: "" });
    }
    if (
      flagSetIncludes(effectiveFlags(engine, game.metaGame), "custom-colours")
    ) {
      publishGameColors(node);
    }
  };

  globalMeRef.current = globalMe;
  settingsRef.current = settings;
  tRef.current = t;
  publishGameColorsRef.current = publishGameColors;

  boardClickHandlerRef.current = (row, col, piece, ui) => {
    const node = getFocusNode(
      explorationRef.current.nodes,
      gameRef.current,
      focusRef.current
    );
    const game = gameRef.current;
    const gameEngineTmp = GameFactory(game.metaGame, node.state);
    let result;
    if (game.simultaneous) {
      if (isSeatSubmitBlocked(gameEngineTmp, game.me, game.toMove)) {
        return;
      }
      const seat = partialMoveSeat(
        gameEngineTmp,
        game.labActiveSeat ?? game.me + 1
      );
      result = gameEngineTmp.handleClickSimultaneous(
        moveRef.current.move,
        row,
        col,
        seat,
        piece
      );
    } else {
      result = gameEngineTmp.handleClick(
        moveRef.current.move,
        row,
        col,
        piece,
        ui
      );
    }
    result.rendered = moveRef.current.rendered;
    processNewMove(
      result,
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
      settingsRef.current,
      tRef.current,
      hiddenViewModeRef.current
    );
    populateChecked(gameRef, engineRef, tRef.current, inCheckSetter);
    bumpStatusRevision((v) => v + 1);
    if (
      flagSetIncludes(
        effectiveFlags(engineRef.current, gameRef.current.metaGame),
        "custom-colours"
      )
    ) {
      publishGameColorsRef.current({ state: engineRef.current.state() });
    }
  };

  const moveEntryHandlers = useMemo(
    () => [
      (...args) => moveEntryHandlersRef.current.handleMove(...args),
      (...args) => moveEntryHandlersRef.current.handleMark(...args),
      (...args) => moveEntryHandlersRef.current.handleView(...args),
      (...args) => moveEntryHandlersRef.current.handleReset(...args),
      (...args) =>
        moveEntryHandlersRef.current.handleDeleteExploration(...args),
    ],
    []
  );

  useEffect(() => {
    if (!pendingFocusRestore.current || !focus || !gameRef.current) return;
    pendingFocusRestore.current = false;
    const nodes = explorationRef.current.nodes;
    const safeFocus = sanitizeFocus(nodes, focus);
    materializeFocusPathStates(nodes, gameRef.current, safeFocus);
    const node = getFocusNode(nodes, gameRef.current, safeFocus);
    if (!node) {
      clearLastSession();
      handleGameMoveClick({
        moveNumber: nodes.length - 1,
        exPath: [],
      });
      return;
    }
    if (
      safeFocus.moveNumber !== focus.moveNumber ||
      safeFocus.exPath.join(",") !== focus.exPath.join(",")
    ) {
      handleGameMoveClick(safeFocus);
      return;
    }
    handleGameMoveClick(safeFocus);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus]);

  const handleMove = (value) => {
    const node = getFocusNode(
      explorationRef.current.nodes,
      gameRef.current,
      focus
    );
    const game = gameRef.current;
    const gameEngineTmp = GameFactory(game.metaGame, node.state);
    const result = game.simultaneous
      ? gameEngineTmp.validateMove(
          value,
          partialMoveSeat(gameEngineTmp, game.labActiveSeat ?? game.me + 1)
        )
      : gameEngineTmp.validateMove(value);
    result.move = value;
    result.rendered = move.rendered;
    processNewMove(
      result,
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
      settings,
      t,
      hiddenViewModeRef.current
    );
    populateChecked(gameRef, engineRef, t, inCheckSetter);
    bumpStatusRevision((v) => v + 1);
    if (
      flagSetIncludes(
        effectiveFlags(engineRef.current, gameRef.current.metaGame),
        "custom-colours"
      )
    ) {
      publishGameColors({ state: engineRef.current.state() });
    }
  };

  const handleView = () => {
    const node = getFocusNode(
      explorationRef.current.nodes,
      gameRef.current,
      focus
    );
    const gameEngineTmp = GameFactory(gameRef.current.metaGame, node.state);
    const validate = (value) =>
      gameRef.current.simultaneous
        ? gameEngineTmp.validateMove(
            value,
            partialMoveSeat(
              gameEngineTmp,
              gameRef.current.labActiveSeat ?? gameRef.current.me + 1
            )
          )
        : gameEngineTmp.validateMove(value);
    const newmove = completePartialMoveFromDraft({
      move,
      moveDraft: moveDraftRef.current,
      validate,
    });
    processNewMove(
      newmove,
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
      settings,
      t,
      hiddenViewModeRef.current
    );
    populateChecked(gameRef, engineRef, t, inCheckSetter);
    bumpStatusRevision((v) => v + 1);
  };

  const handleReset = () => {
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
  };

  const handleMark = (mark) => {
    const node = getFocusNode(
      explorationRef.current.nodes,
      gameRef.current,
      focus
    );
    node.SetOutcome(mark);
    fixMoveOutcomes(explorationRef.current.nodes, focus.moveNumber);
    saveLabExploration();
    bumpExploration();
  };

  const handleDeleteExploration = () => {
    const nodes = explorationRef.current.nodes;
    const node = getFocusNode(nodes, gameRef.current, focus);
    const hasSubtree =
      focus.exPath.length > 0
        ? node.children.length > 0
        : node.children.length > 0 || focus.moveNumber < nodes.length - 1;
    if (hasSubtree) {
      showDeleteSubtreeConfirmSetter(true);
    } else {
      handleDeleteSubtreeConfirmed();
    }
  };

  const handleDeleteSubtreeConfirmed = () => {
    showDeleteSubtreeConfirmSetter(false);
    const nodes = explorationRef.current.nodes;

    if (focus.exPath.length > 0) {
      getFocusNode(nodes, gameRef.current, focus).DeleteNode();
      recalculateLabOutcomes(nodes, gameRef.current, focus.moveNumber);
      const foc = cloneDeep(focus);
      foc.exPath.pop();
      saveLabExploration();
      bumpExplorationVersion();
      handleGameMoveClick(foc);
      return;
    }

    if (focus.moveNumber > 0) {
      const { focus: rawFocus } = deleteSpineEntry(nodes, focus.moveNumber);
      const newFocus = sanitizeFocus(nodes, rawFocus);
      materializeFocusPathStates(nodes, gameRef.current, newFocus);
      newFocus.canExplore = canExploreMove(gameRef.current, nodes, newFocus);
      recalculateLabOutcomes(nodes, gameRef.current, newFocus.moveNumber);
      const focusNode = getFocusNode(nodes, gameRef.current, newFocus);
      if (focusNode?.state) {
        gameRef.current.state = focusNode.state;
      }
      materializeMainLineSpineStates(
        nodes,
        gameRef.current.metaGame,
        gameRef.current.state
      );
      saveLabExploration();
      bumpExplorationVersion();
      handleGameMoveClick(newFocus);
    }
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

  const handleRotate = (dir) => {
    let newGameSettings = cloneDeep(gameSettings) ?? {};
    let rotate = newGameSettings.rotate ?? 0;
    if (dir === "CW") rotate += rotIncrement;
    else rotate -= rotIncrement;
    rotate = ((rotate % 360) + 360) % 360;
    newGameSettings.rotate = rotate;
    processNewSettings(
      newGameSettings,
      labBoardSettings,
      gameRef,
      settingsSetter,
      gameSettingsSetter,
      labBoardSettingsSetter,
      globalMe,
      effectiveColourContext
    );
  };

  const processUpdatedLabSettings = (newGameSettings, newLabBoardSettings) => {
    const prevInputMode = resolveInputMode(
      gameSettings,
      labBoardSettings,
      metaGame,
    );
    const newSettings = processNewSettings(
      newGameSettings,
      newLabBoardSettings,
      gameRef,
      settingsSetter,
      gameSettingsSetter,
      labBoardSettingsSetter,
      globalMe,
      effectiveColourContext
    );
    saveLabBoardSettings(newLabBoardSettings);
    const defs = gameinfo.get(metaGame)?.inputModes;
    if (
      newSettings &&
      defs?.length &&
      prevInputMode !== newSettings.inputMode &&
      gameRef.current &&
      focus
    ) {
      partialMoveRenderRef.current = false;
      setMoveDraft("");
      const node = getFocusNode(
        explorationRef.current.nodes,
        gameRef.current,
        focus,
      );
      const engine = GameFactory(gameRef.current.metaGame, node.state);
      setStatus(engine, gameRef.current, false, "", statusRef.current);
      engineRef.current = engine;
      if (!gameRef.current.noMoves && focus.canExplore) {
        movesRef.current = gameRef.current.simultaneous
          ? engine.moves(gameRef.current.me + 1)
          : engine.moves();
      }
      if (gameRef.current.simultaneous) {
        moveSetter({
          ...engine.validateMove("", gameRef.current.me + 1),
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
    }
    if (engineRef.current && newSettings && focus) {
      const node = getFocusNode(
        explorationRef.current.nodes,
        gameRef.current,
        focus
      );
      const engine = GameFactory(gameRef.current.metaGame, node.state);
      engineRef.current = engine;
      updateLabDisplay({
        game: gameRef.current,
        fullEngine: engine,
        hiddenViewMode: normalizeLabHiddenViewMode(
          newLabBoardSettings?.all?.hiddenViewMode
        ),
        display: newSettings.display,
        renderrepSetter,
        statusRef,
      });
      bumpStatusRevision((v) => v + 1);
      if (
        flagSetIncludes(
          effectiveFlags(engine, gameRef.current.metaGame),
          "custom-colours"
        )
      ) {
        publishGameColors(node);
      }
    }
    debouncedPersist();
  };

  const handleUpdateRenderOptions = () => {
    showSettingsSetter(true);
  };

  const handleSettingsClose = () => {
    showSettingsSetter(false);
  };

  const handleActiveSeatChange = (seat) => {
    const currentGame = gameRef.current;
    if (!currentGame?.simultaneous || !focus) {
      return;
    }
    const nextSeat = Math.min(Math.max(seat, 1), currentGame.numPlayers);
    currentGame.me = nextSeat - 1;
    currentGame.labActiveSeat = nextSeat;
    currentGame.canSubmit = currentGame.toMove?.[currentGame.me] === true;
    gameRef.current = currentGame;
    persistLabSimRound(currentGame);
    labBoardSettingsSetter((prev) => {
      const next = mergeSimRoundIntoBoardSettings(prev ?? { all: {} }, currentGame);
      saveLabBoardSettings(next);
      return next;
    });
    const node = getFocusNode(
      explorationRef.current.nodes,
      currentGame,
      focus
    );
    const baseEngine = GameFactory(currentGame.metaGame, node.state);
    const validateSeat = partialMoveSeat(baseEngine, nextSeat);
    moveSetter({
      ...baseEngine.validateMove("", validateSeat),
      move: "",
      rendered: "",
    });
    if (!currentGame.noMoves) {
      movesRef.current = baseEngine.moves(validateSeat);
    }
    if (engineRef.current && settings) {
      updateLabDisplay({
        game: currentGame,
        fullEngine: engineRef.current,
        hiddenViewMode: hiddenViewModeRef.current,
        display: settings.display,
        renderrepSetter,
        statusRef,
        partial: partialMoveRenderRef.current,
        partialMove: moveRef.current?.move ?? "",
        moveOpts: moveRef.current?.opts,
      });
      bumpStatusRevision((v) => v + 1);
    }
  };

  const handleHiddenViewModeChange = (mode) => {
    const newLabBoardSettings = cloneDeep(labBoardSettings) ?? { all: {} };
    if (!newLabBoardSettings.all) {
      newLabBoardSettings.all = {};
    }
    newLabBoardSettings.all.hiddenViewMode = mode;
    labBoardSettingsSetter(newLabBoardSettings);
    saveLabBoardSettings(newLabBoardSettings);
    hiddenViewModeRef.current = normalizeLabHiddenViewMode(mode);
    if (engineRef.current && gameRef.current && settings) {
      updateLabDisplay({
        game: gameRef.current,
        fullEngine: engineRef.current,
        hiddenViewMode: hiddenViewModeRef.current,
        display: settings.display,
        renderrepSetter,
        statusRef,
        partial: partialMoveRenderRef.current,
        partialMove: moveRef.current?.move ?? "",
        moveOpts: moveRef.current?.opts,
      });
      bumpStatusRevision((v) => v + 1);
    }
  };

  const handleCycleAltDisplay = () => {
    const next = nextDisplayOption(metaGame, settings?.display);
    const newLabBoardSettings = cloneDeep(labBoardSettings) ?? { all: {} };
    if (!newLabBoardSettings[metaGame]) {
      newLabBoardSettings[metaGame] = {};
    }
    newLabBoardSettings[metaGame].display = next;
    processUpdatedLabSettings(gameSettings, newLabBoardSettings);
  };

  const handleCustomize = () => {
    if (renderrep) {
      navigate(`/customize/${metaGame}`, {
        state: { inJSON: JSON.stringify(renderrep, null, 2) },
      });
    }
  };

  const runNamedSave = async (action, name) => {
    if (!gameRef.current || !explorationRef.current?.nodes || !focus) return;
    saveBusySetter(true);
    try {
      debouncedPersist.flush();
      onSessionNameChange?.(name);
      const token = await getAuthToken();
      const nextLoadedSave = await persistNamedPlaygroundSave({
        action,
        isLoggedIn: Boolean(token),
        loadedSave: loadedSaveRef.current,
        name,
        metaGame: gameRef.current.metaGame,
        game: gameRef.current,
        nodes: explorationRef.current.nodes,
        focus,
        gameSettings: gameSettings ?? {},
      });
      gameRef.current = { ...gameRef.current, id: nextLoadedSave.id };
      loadedSaveSetter(nextLoadedSave);
      loadedSaveRef.current = nextLoadedSave;
      onLoadedSaveChange?.(nextLoadedSave);
      persistSession();
      showSaveModalSetter(false);
      toast(t("lab.savedToast"));
    } catch (err) {
      toast.error(err.message || String(err));
    } finally {
      saveBusySetter(false);
    }
  };

  const handleOpenSave = () => {
    showSaveModalSetter(true);
  };

  const handleChallengeFromPositionClick = () => {
    if (!onChallengeFromPosition) {
      return;
    }
    try {
      const nodes = explorationRef.current?.nodes;
      if (!nodes || !focus || !gameRef.current) {
        return;
      }
      onChallengeFromPosition(
        buildStartPositionFromLabSession({
          game: gameRef.current,
          nodes,
          focus,
        })
      );
    } catch (err) {
      errorMessageRef.current = err.message || String(err);
      errorSetter(true);
    }
  };

  const handleSaveCreate = (name) => runNamedSave("create", name);

  const handleSaveUpdate = (name) => runNamedSave("update", name);

  const handleSaveAsNew = (name) => runNamedSave("saveAsNew", name);

  moveEntryHandlersRef.current = {
    handleMove,
    handleMark,
    handleView,
    handleReset,
    handleDeleteExploration,
  };

  const focusCanExplore = focus?.canExplore;
  const focusExPathKey = focus?.exPath?.join(",") ?? "";

  useEffect(() => {
    const currentFocus = focusRef.current;

    function expandStackColumn(col, row, panelId) {
      const svg = stackImage.current?.querySelector("svg");
      if (svg) svg.remove();
      const expandOpts = {
        divid: "stack",
        svgid: "theStackSVG",
        colourContext: effectiveColourContext,
      };
      const engine = engineRef.current;
      const columnRep =
        panelId !== undefined && panelId !== null && panelId !== ""
          ? engine.renderColumn(col, row, panelId)
          : engine.renderColumn(col, row);
      render(columnRep, expandOpts);
    }

    if (renderrep !== null && settings !== null && currentFocus) {
      const canClick = currentFocus.canExplore || gameRef.current?.canSubmit;
      const { layers } = renderLiveBoardLayers({
        renderrep,
        metaGame,
        globalMe: globalMeRef.current,
        seatRotate: settings.rotate,
        inputMode: settings.inputMode,
        baseOptions: {
          divid: "svg",
          svgid: "theBoardSVG",
          showAnnotations: settings.annotate,
        },
        applyColourOpts: (opts) => {
          setRendererColourOpts({
            options: opts,
            metaGame,
            isParticipant: gameRef.current?.me,
            context: effectiveColourContext,
            globalMe: globalMeRef.current,
            engine: engineRef.current,
            numPlayers: gameRef.current?.players?.length,
            sharedPieces: gameRef.current?.sharedPieces,
          });
        },
        applyGlyphMap: (opts, rawRep) => {
          setGlyphMapOpt({
            options: opts,
            metaGame,
            globalMe: globalMeRef.current,
            renderRep: rawRep,
          });
        },
        canBoardClick: canClick,
        clickBoardContextRef,
        onBoardClick: (row, col, piece, ui) => {
          boardClickHandlerRef.current(row, col, piece, ui);
        },
        stackExpanding: !!gameRef.current?.stackExpanding,
        onStackColumnHover: gameRef.current?.stackExpanding
          ? expandStackColumn
          : undefined,
      });
      setRendered(layers);
    }
  }, [
    renderrep,
    settings,
    settings?.inputMode,
    effectiveColourContext,
    metaGame,
    focusCanExplore,
    colorMode,
    globalMe,
  ]);

  useEffect(() => {
    if (rendered.length > 0) {
      setBoardRenderIndex(Math.max(0, rendered.length - 1));
    }
  }, [rendered]);

  useEffect(() => {
    populateChecked(gameRef, engineRef, t, inCheckSetter);
  }, [t, focus?.moveNumber, focusExPathKey, globalMe?.settings?.all?.hideSpoilers]);

  const game = gameRef.current;

  const playgroundExportText = useMemo(() => {
    void explorationVersion;
    if (!game || !explorationRef.current?.nodes || !focus) return "";
    return serializePlaygroundExport(game, explorationRef.current.nodes, focus);
  }, [game, focus, explorationVersion]);

  const focusStateText =
    getFocusNode(explorationRef.current?.nodes, game, focus)?.state ?? "";

  const showHiddenViewControls = useMemo(() => {
    if (!game?.metaGame || !focusStateText) {
      return false;
    }
    return stateSupportsPlayerStrip(game.metaGame, focusStateText);
  }, [game?.metaGame, focusStateText]);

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
        gameId: currentGame.id,
        settings,
        colourContext: effectiveColourContext,
        globalMe: globalMeRef.current,
        isParticipant: currentGame.me,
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
    settings,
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
          display: settings?.display,
          metaGame,
          gameId: currentGame.id,
          settings,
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
    [focus, rendered.length, metaGame, settings, effectiveColourContext, t]
  );

  if (error) {
    return (
      <>
        <p>{errorMessageRef.current}</p>
        <button className="button apButton" onClick={onExit}>
          {t("lab.backToLauncher")}
        </button>
      </>
    );
  }

  if (!game || !focus) {
    return null;
  }

  const toMove =
    explorationRef.current?.nodes != null
      ? getFocusNode(explorationRef.current.nodes, game, focus)?.toMove ?? ""
      : "";

  const focusNode = getFocusNode(explorationRef.current?.nodes, game, focus);
  const showMoveAnnotations =
    focusNode?.move &&
    (focus.moveNumber > 0 || (focus.exPath?.length ?? 0) > 0);

  let hiddenViewHint = "";
  if (showHiddenViewControls && engineRef.current) {
    if (hiddenViewMode === LAB_HIDDEN_VIEW_LIVE && engineRef.current.gameover) {
      hiddenViewHint = t("lab.hiddenView.hintGameOver");
    } else if (hiddenViewMode === LAB_HIDDEN_VIEW_LIVE) {
      const activeSeat = game.simultaneous
        ? (game.labActiveSeat ?? game.me + 1)
        : undefined;
      const player = liveStripPlayer(engineRef.current, activeSeat);
      hiddenViewHint = t("lab.hiddenView.hintLive", { player });
    } else {
      hiddenViewHint = t("lab.hiddenView.hintGod");
    }
  }

  const statusSection = (
    <>
      <h1 className="subtitle lined">
        <span>{t("Status")}</span>
      </h1>
      {showHiddenViewControls ? (
        <fieldset className="lab-hidden-view-controls">
          <legend>{t("lab.hiddenView.legend")}</legend>
          <label className="lab-hidden-view-controls__option">
            <input
              type="radio"
              name="labHiddenViewMode"
              value={LAB_HIDDEN_VIEW_GOD}
              checked={hiddenViewMode === LAB_HIDDEN_VIEW_GOD}
              onChange={() =>
                handleHiddenViewModeChange(LAB_HIDDEN_VIEW_GOD)
              }
            />
            {t("lab.hiddenView.god")}
          </label>
          <label className="lab-hidden-view-controls__option">
            <input
              type="radio"
              name="labHiddenViewMode"
              value={LAB_HIDDEN_VIEW_LIVE}
              checked={hiddenViewMode === LAB_HIDDEN_VIEW_LIVE}
              onChange={() =>
                handleHiddenViewModeChange(LAB_HIDDEN_VIEW_LIVE)
              }
            />
            {t("lab.hiddenView.live")}
          </label>
          {hiddenViewHint ? (
            <p className="lab-hidden-view-controls__hint">{hiddenViewHint}</p>
          ) : null}
        </fieldset>
      ) : null}
      {game.simultaneous ? (
        <fieldset className="lab-seat-picker">
          <legend>{t("lab.seatPicker.legend")}</legend>
          {game.players.map((player, i) => {
            const seat = i + 1;
            const eliminated =
              engineRef.current != null &&
              seatEliminated(engineRef.current, seat);
            const submitted =
              Array.isArray(game.toMove) && game.toMove[i] === false;
            const active =
              (game.labActiveSeat ?? game.me + 1) === seat;
            return (
              <label
                key={player.id ?? seat}
                className={[
                  "lab-seat-picker__option",
                  eliminated ? "lab-seat-picker__option--eliminated" : "",
                  submitted && !eliminated
                    ? "lab-seat-picker__option--submitted"
                    : "",
                  active ? "lab-seat-picker__option--active" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                <input
                  type="radio"
                  name="labActiveSeat"
                  checked={active}
                  onChange={() => handleActiveSeatChange(seat)}
                />
                {t("lab.seatPicker.seat", { player: player.name })}
              </label>
            );
          })}
        </fieldset>
      ) : null}
      <GameStatus
        key={statusRevision}
        status={statusRef.current}
        settings={settings}
        game={game}
        canExplore={focus?.canExplore}
        handleStashClick={handleStashClick}
      />
      <MoveEntry
        move={move}
        moveDraft={moveDraft}
        onDraftChange={setMoveDraft}
        onCommit={handleMove}
        textareaMode={textareaMode}
        onTextareaModeChange={handleTextareaModeChange}
        commitMoveDraft={commitMoveDraft}
        toMove={toMove}
        game={game}
        engine={engineRef.current}
        moves={movesRef.current}
        exploration={explorationRef.current.nodes}
        focus={focus}
        submitting={false}
        screenWidth={screenWidth}
        handlers={moveEntryHandlers}
      />
    </>
  );

  const boardSection = (
    <>
      <h1 className="subtitle lined">
        <span>
          <Link to={`/games/${metaGame}`}>{gameDeets?.name}</Link>
          <span style={{ fontSize: "smaller" }}>
            {t("lab.playgroundSuffix")}
          </span>
        </span>
      </h1>
      <Board
        metaGame={metaGame}
        gameID={game.id}
        rendered={rendered}
        t={t}
        locked={false}
        setLocked={noop}
        gameEngine={gameEngine}
        inCheck={inCheck}
        stackExpanding={game.stackExpanding || false}
        increment={rotIncrement}
        stackImage={stackImage}
        boardImage={boardImage}
        screenWidth={screenWidth}
        handleRotate={handleRotate}
        handleUpdateRenderOptions={handleUpdateRenderOptions}
        handleCycleAltDisplay={handleCycleAltDisplay}
        hasAltDisplays={hasAltDisplays}
        showGameDetailsSetter={showGameDetailsSetter}
        showGameDumpSetter={showGameDumpSetter}
        verticalLayout={verticalLayout}
        verticalLayoutSetter={verticalLayoutSetter}
        copyHWDiagram={noop}
        colourContext={effectiveColourContext}
        hasNewChat={false}
        handleCustomize={handleCustomize}
        boardRenderIndex={boardRenderIndex}
        setBoardRenderIndex={setBoardRenderIndex}
        onExportPng={handleExportBoardPng}
        onOpenExportGif={() => showBoardExportGifSetter(true)}
        boardExportDisabled={
          rendered.length === 0 || boardExportPathFrames.length === 0
        }
      />
    </>
  );

  const movesSection = (
    <>
      <h1 className="subtitle lined">
        <span>{t("Moves")}</span>
      </h1>
      <GameMoves
        focus={focus}
        game={game}
        exploration={explorationRef.current.nodes}
        noExplore={false}
        handleGameMoveClick={handleGameMoveClick}
        getFocusNode={getFocusNode}
        explorationVersion={explorationVersion}
        engine={engineRef.current}
        labHiddenViewMode={hiddenViewMode}
      />
      {showMoveAnnotations ? (
        <MoveAnnotations focusNode={focusNode} onChange={bumpExploration} />
      ) : null}
    </>
  );

  return (
    <>
      <article>
        {isNarrowViewport(screenWidth) || verticalLayout ? (
          <>
            <div style={{ paddingBottom: "1em" }}>{statusSection}</div>
            <div style={{ paddingBottom: "1em" }}>{boardSection}</div>
            <div>{movesSection}</div>
          </>
        ) : (
          <div className="columns">
            <div className="column is-one-fifth">{statusSection}</div>
            <div className="column">{boardSection}</div>
            <div className="column is-narrow game-move-classic-sidebar">
              {movesSection}
            </div>
          </div>
        )}
        <div className="lab-session-actions">
          <div className="lab-session-actions__primary buttons">
            <button
              type="button"
              className="button apButton"
              onClick={handleOpenSave}
            >
              {t("lab.save")}
            </button>
            {onClearGame ? (
              <button
                type="button"
                className="button apButtonNeutral"
                onClick={() => showClearGameConfirmSetter(true)}
              >
                {t("lab.clearGame")}
              </button>
            ) : null}
            {hasImportCheckpoint && onResetToImport ? (
              <button
                type="button"
                className="button apButtonNeutral"
                onClick={onResetToImport}
                title={t("lab.resetToImportHelp")}
              >
                {t("lab.resetToImport")}
              </button>
            ) : null}
            <button
              type="button"
              className="button apButtonNeutral"
              onClick={onExit}
            >
              {t("lab.exitToLauncher")}
            </button>
          </div>
          {onChallengeFromPosition && isLabSupportedGame(metaGame) ? (
            <div className="lab-session-actions__secondary buttons">
              <button
                type="button"
                className="button is-small apButtonNeutral"
                onClick={handleChallengeFromPositionClick}
              >
                {t("challenge.startPosition.labButton")}
              </button>
            </div>
          ) : null}
        </div>

        <LabSaveModal
          show={showSaveModal}
          mode={loadedSave ? "update" : "create"}
          loadedSaveName={loadedSave?.name}
          initialName={sessionName}
          onCancel={() => showSaveModalSetter(false)}
          onCreate={handleSaveCreate}
          onUpdate={handleSaveUpdate}
          onSaveAsNew={handleSaveAsNew}
          busy={saveBusy}
        />

        <Modal
          show={showDeleteSubtreeConfirm}
          title={t("ConfirmDeleteSubtree")}
          buttons={[
            { label: t("Delete"), action: handleDeleteSubtreeConfirmed },
            {
              label: t("Cancel"),
              action: () => showDeleteSubtreeConfirmSetter(false),
            },
          ]}
        >
          <div className="content">
            <p>{t("ConfirmDeleteSubtreeDesc")}</p>
          </div>
        </Modal>
        <Modal
          show={showClearGameConfirm}
          title={t("lab.clearGameConfirmTitle")}
          buttons={[
            {
              label: t("lab.clearGame"),
              action: () => {
                showClearGameConfirmSetter(false);
                onClearGame?.();
              },
            },
            {
              label: t("Cancel"),
              action: () => showClearGameConfirmSetter(false),
            },
          ]}
        >
          <div className="content">
            <p>{t("lab.clearGameConfirmBody")}</p>
          </div>
        </Modal>
        <Modal
          show={showGameDetails}
          title={t("GameInfoFor", { metaGame: gameDeets?.name })}
          buttons={[
            { label: t("Close"), action: () => showGameDetailsSetter(false) },
          ]}
        >
          {gameEngine ? (
            <div className="content">
              <ReactMarkdown rehypePlugins={[rehypeRaw]} className="content">
                {gameEngine.description() +
                  (designerString ? "\n\n" + designerString : "") +
                  (coderString ? "\n\n" + coderString : "")}
              </ReactMarkdown>
              <ul className="contained">
                {gameDeets?.urls?.map((l, i) => (
                  <li key={i}>
                    <a href={l} target="_blank" rel="noopener noreferrer">
                      {l}
                    </a>
                  </li>
                ))}
              </ul>
              {gameEngine.notes() ? (
                <>
                  <h2>{t("ImplementationNotes")}</h2>
                  <ReactMarkdown
                    rehypePlugins={[rehypeRaw]}
                    className="content"
                  >
                    {gameEngine.notes()}
                  </ReactMarkdown>
                </>
              ) : null}
            </div>
          ) : null}
        </Modal>
        <Modal
          show={showGameDump}
          title={t("DebugModal")}
          buttons={[
            { label: t("Close"), action: () => showGameDumpSetter(false) },
          ]}
        >
          <div className="content">
            <h2>{t("lab.debug.copyPosition")}</h2>
            <p>{t("lab.debug.copyPositionHelp")}</p>
            <ClipboardCopy copyText={focusStateText} />
            <div className="field">
              <div className="control">
                <a
                  href={`data:text/json;charset=utf-8,${encodeURIComponent(
                    focusStateText
                  )}`}
                  download="AbstractPlay-Playground-position.json"
                >
                  <button className="button apButtonNeutral">
                    {t("Download")}
                  </button>
                </a>
              </div>
            </div>
            <h2>{t("lab.debug.copyGame")}</h2>
            <p>{t("lab.debug.copyGameHelp")}</p>
            <ClipboardCopy copyText={playgroundExportText} />
            <div className="field">
              <div className="control">
                <a
                  href={`data:text/json;charset=utf-8,${encodeURIComponent(
                    playgroundExportText
                  )}`}
                  download="AbstractPlay-Playground.json"
                >
                  <button className="button apButtonNeutral">
                    {t("Download")}
                  </button>
                </a>
              </div>
            </div>
            {displayRenderRepJson ? (
              <>
                <h2>{t("lab.debug.copyRendererJson")}</h2>
                <p>{t("lab.debug.copyRendererJsonHelp")}</p>
                <ClipboardCopy copyText={displayRenderRepJson} />
                <div className="field">
                  <div className="control">
                    <a
                      href={`data:text/json;charset=utf-8,${encodeURIComponent(
                        displayRenderRepJson
                      )}`}
                      download="AbstractPlay-Playground-renderer.json"
                    >
                      <button className="button apButtonNeutral">
                        {t("Download")}
                      </button>
                    </a>
                  </div>
                </div>
              </>
            ) : null}
          </div>
        </Modal>
        <LabRenderOptionsModal
          show={showSettings}
          game={game}
          labBoardSettings={labBoardSettings}
          gameSettings={gameSettings}
          processNewSettings={processUpdatedLabSettings}
          showSettingsSetter={showSettingsSetter}
          handleClose={handleSettingsClose}
        />
        <BoardExportGifModal
          show={showBoardExportGif}
          onClose={() => showBoardExportGifSetter(false)}
          onExport={handleExportBoardGif}
          pathFrames={boardExportPathFrames}
          busy={boardExportBusy}
          t={t}
        />
      </article>
    </>
  );
}

export default LabSession;
