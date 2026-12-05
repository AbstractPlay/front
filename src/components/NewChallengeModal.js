import React, {
  useState,
  useEffect,
  Fragment,
  useCallback,
  useRef,
  useMemo,
} from "react";
import { useTranslation } from "react-i18next";
import PlayerPickerTrigger from "./PlayerPickerTrigger";
import { gameinfo, GameFactory } from "@abstractplay/gameslib";
import { useStorageState } from "react-use-storage-state";
import Modal from "./Modal";
import GameVariants from "./GameVariants";
import GamePickerTrigger from "./GamePickerTrigger";
import { useStore } from "../stores";
import { isPublicCatalogGame, getGameDisplayName } from "../lib/gameOptions";
import { AIAI_USER_ID, formatUserDisplayName } from "./Bots/botUtils";
import OnVacationBadge from "./OnVacationBadge";
import {
  isSoloOnlyGame,
  shouldHandoffToSolo,
} from "../lib/soloPlay";
import { validateChallengeVariantSelection } from "../lib/variantChallengeValidation";
import { useVariantSelectionValidity } from "../hooks/useVariantSelectionValidity";
import { useEnsureSummaryTier } from "../hooks/useEnsureSummaryTier";
import { buildHighestGlickoMap } from "../lib/glickoMatchOdds";
import { useChallengeOpponentFilters } from "../hooks/useChallengeOpponentFilters";
import {
  isTeachingChallengeEligible,
  challengeRatedForPayload,
  challengeTeachingModeForPayload,
} from "../lib/teachingModeChallenge";
import {
  buildStartPositionPayload,
  isStartPositionChallengeEligible,
  resolveVariantUidsForStartPosition,
} from "../lib/challengeStartPosition";
import ChallengePositionPreview from "./Me/ChallengePositionPreview";
import OpenChallengesMatchBanner from "./NewChallenge/OpenChallengesMatchBanner";
import { useOpenChallengeCounts } from "../hooks/useOpenChallengeCounts";

const NewChallengeModal = React.memo(function NewChallengeModal(props) {
  const handleNewChallengeClose = props.handleClose;
  const handleNewChallenge = props.handleChallenge;
  const onSoloHandoff = props.onSoloHandoff;
  const opponent = props.opponent;
  const fixedMetaGame = props.fixedMetaGame;
  const initialVariantUids = props.initialVariantUids;
  const initialStartPosition = props.initialStartPosition;
  const lockTeachingFromPosition = props.lockTeachingFromPosition === true;
  const show = props.show;
  const { t } = useTranslation();
  const [error, errorSetter] = useState(null);
  const [metaGame, metaGameSetter] = useState(null);
  const [playerCount, playerCountSetter] = useState(-1);
  const [seating, seatingSetter] = useState("random");
  const [clockSpeed, clockSpeedSetter] = useStorageState(
    "new-challenge-clock-speed",
    "medium"
  );
  const [clockStart, clockStartSetter] = useStorageState(
    "new-challenge-clock-start",
    48
  );
  const [clockInc, clockIncSetter] = useStorageState(
    "new-challenge-clock-inc",
    24
  );
  const [clockMax, clockMaxSetter] = useStorageState(
    "new-challenge-clock-max",
    96
  );
  const [clockHard, clockHardSetter] = useStorageState(
    "new-challenge-clock-hard",
    false
  );
  const { setOnlySee } = useChallengeOpponentFilters();
  const [rated, ratedSetter] = useStorageState("new-challenge-rated", true); // rated or not
  const [noExplore, noExploreSetter] = useStorageState(
    "new-challenge-noExplore",
    false
  );
  const [teachingMode, teachingModeSetter] = useStorageState(
    "new-challenge-teachingMode",
    false
  );
  const [standing, standingSetter] = useState(false); // Standing challenge or not.
  const [standingCount, standingCountSetter] = useState(0);
  const [opponents, opponentsSetter] = useState([]);
  /** Per slot: slot 0 must be named; slots 1+ may be open to anyone */
  const [opponentAnyone, opponentAnyoneSetter] = useState([]);
  const [selectedVariants, setSelectedVariants] = useState([]);
  const { variantsValid, onValidityChange, resetVariantValidity } =
    useVariantSelectionValidity();
  const [comment, commentSetter] = useState("");
  const [openChallengesBannerDismissed, setOpenChallengesBannerDismissed] =
    useState(false);
  const globalMe = useStore((state) => state.globalMe);
  const allUsers = useStore((state) => state.users);
  const summary = useStore((state) => state.summary);
  const summaryRatingsLoadState = useStore(
    (state) => state.summaryRatingsLoadState
  );
  const [users, usersSetter] = useState([]);
  const [forceUnrated, setForceUnrated] = useState(false);
  const errorRef = useRef(null);

  useEffect(() => {
    let forced = false;
    if (metaGame !== null) {
      const info = gameinfo.get(metaGame);
      if (info) {
        const gameEngine =
          info.playercounts.length > 1
            ? GameFactory(info.uid, 2)
            : GameFactory(info.uid);
        const variantDefs =
          typeof gameEngine.challengeVariants === "function"
            ? gameEngine.challengeVariants()
            : gameEngine.allvariants();
        for (const vname of selectedVariants) {
          const variant = variantDefs?.find((v) => v.uid === vname);
          if (variant?.unrated === true) {
            forced = true;
            break;
          }
        }
      }
    }
    setForceUnrated(forced);
  }, [metaGame, selectedVariants]);

  const positionLockedMetaGame = fixedMetaGame ?? metaGame;
  const positionLockedVariantUids = useMemo(() => {
    if (!lockTeachingFromPosition || !initialStartPosition) {
      return undefined;
    }
    if (!positionLockedMetaGame) {
      return initialVariantUids;
    }
    return resolveVariantUidsForStartPosition(
      positionLockedMetaGame,
      initialStartPosition,
      initialVariantUids,
    );
  }, [
    lockTeachingFromPosition,
    initialStartPosition,
    positionLockedMetaGame,
    initialVariantUids,
  ]);

  const teachingEligible = useMemo(
    () => isTeachingChallengeEligible(metaGame, playerCount, selectedVariants),
    [metaGame, playerCount, selectedVariants]
  );

  useEffect(() => {
    if (!show) {
      return;
    }
    if (lockTeachingFromPosition) {
      teachingModeSetter(true);
      ratedSetter(false);
      if (playerCount !== 2) {
        playerCountSetter(2);
      }
      return;
    }
    if (!teachingEligible) {
      teachingModeSetter(false);
    }
  }, [
    show,
    teachingEligible,
    teachingModeSetter,
    lockTeachingFromPosition,
    ratedSetter,
    playerCount,
    playerCountSetter,
  ]);

  useEffect(() => {
    if (!show) {
      return;
    }
    if (teachingMode === true) {
      ratedSetter(false);
    }
  }, [show, teachingMode, ratedSetter]);

  const directChallengeOpponentPick =
    show &&
    globalMe?.id &&
    !standing &&
    opponent === undefined &&
    playerCount !== -1;
  useEnsureSummaryTier(directChallengeOpponentPick ? "ratings" : null);
  const ratingsReady = summaryRatingsLoadState === "ready";
  const highestGlickoMap = useMemo(
    () => buildHighestGlickoMap(summary?.ratings?.highest),
    [summary?.ratings?.highest]
  );
  useEffect(() => {
    if (error && errorRef.current) {
      errorRef.current.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [error]);

  useEffect(() => {
    if (allUsers !== null && metaGame !== null) {
      usersSetter(
        allUsers.filter((u) => {
          if (u.id === AIAI_USER_ID) {
            return false;
          }
          if (u.bot === true) {
            return Array.isArray(u.stars) && u.stars.includes(metaGame);
          }
          return true;
        })
      );
    }
  }, [allUsers, metaGame]);

  const resetToDefault = () => {
    clockSpeedSetter("medium");
    clockStartSetter(48);
    clockIncSetter(24);
    clockMaxSetter(96);
    clockHardSetter(false);
    setOnlySee("month");
    ratedSetter(true);
    noExploreSetter(false);
    teachingModeSetter(false);
  };

  const setPlayerCount = useCallback(
    (cnt) => {
      playerCountSetter(cnt);
      if (cnt === 2) {
        seatingSetter("random");
        // ratedSetter(true);
      } else {
        seatingSetter("random");
        ratedSetter(false);
      }
      if (cnt !== -1 && cnt - 1 !== opponents.length) {
        const n = cnt - 1;
        opponentsSetter(Array(n).fill(""));
        opponentAnyoneSetter(Array(n).fill(false));
      }
    },
    [ratedSetter, opponents.length]
  );

  const setClock = (start, inc, max) => {
    clockStartSetter(start);
    clockIncSetter(inc);
    clockMaxSetter(max);
  };

  const trySoloHandoff = useCallback(
    (game, numPlayers) => {
      if (onSoloHandoff && shouldHandoffToSolo(game, numPlayers)) {
        onSoloHandoff(game);
        return true;
      }
      return false;
    },
    [onSoloHandoff]
  );

  const handleVariantValidityChange = useCallback(
    (valid) => {
      onValidityChange(valid);
      if (valid) {
        errorSetter(null);
      }
    },
    [onValidityChange]
  );

  const hasFixedOpponent = opponent !== undefined;
  const handleChangeGameRef = useRef(null);
  const prevShowRef = useRef(false);
  const prevOpponentIdRef = useRef(undefined);
  const prevOpponentNameRef = useRef(undefined);
  const prevFixedMetaGameRef = useRef(undefined);
  const prevInitialVariantUidsKeyRef = useRef("");

  const handleChangeGame = useCallback(
    (game) => {
      if (game !== metaGame) {
        if (game === "") {
          metaGameSetter(null);
        } else {
          const info = gameinfo.get(game);
          if (info === undefined) {
            errorSetter(t("Error"));
            return;
          }
          const playercounts = info.playercounts;
          if (playercounts.length === 1) {
            setPlayerCount(playercounts[0]);
            if (trySoloHandoff(game, playercounts[0])) {
              return;
            }
          } else if (hasFixedOpponent) {
            setPlayerCount(2);
          } else {
            playerCountSetter(-1);
            opponentsSetter([]);
          }
          metaGameSetter(game);
          seatingSetter("random");
        }
        errorSetter("");
        resetVariantValidity();
      }
    },
    [metaGame, setPlayerCount, hasFixedOpponent, resetVariantValidity, t, trySoloHandoff]
  );

  handleChangeGameRef.current = handleChangeGame;

  const initializeForOpen = useCallback(() => {
    if (opponent !== undefined) {
      playerCountSetter(2);
      opponentsSetter([{ id: opponent.id, name: opponent.name }]);
      opponentAnyoneSetter([false]);
    }
    errorSetter("");
    if (fixedMetaGame !== undefined) {
      if (onSoloHandoff && isSoloOnlyGame(fixedMetaGame)) {
        onSoloHandoff(fixedMetaGame);
        return;
      }
      metaGameSetter(fixedMetaGame);
      handleChangeGameRef.current(fixedMetaGame);
    }
    if (opponent !== undefined) {
      opponentsSetter([{ id: opponent.id, name: opponent.name }]);
      opponentAnyoneSetter([false]);
    }
  }, [opponent, fixedMetaGame, onSoloHandoff]);

  useEffect(() => {
    if (!show) {
      if (prevShowRef.current) {
        metaGameSetter(null);
        playerCountSetter(-1);
        opponentsSetter([]);
        opponentAnyoneSetter([]);
        commentSetter("");
      }
      prevShowRef.current = false;
      prevOpponentIdRef.current = undefined;
      prevOpponentNameRef.current = undefined;
      prevFixedMetaGameRef.current = undefined;
      prevInitialVariantUidsKeyRef.current = "";
      return;
    }

    const opponentId = opponent?.id;
    const opponentName = opponent?.name;
    const initialVariantUidsKey =
      initialVariantUids?.length > 0 ? initialVariantUids.join("|") : "";
    const justOpened = !prevShowRef.current;
    const targetChangedWhileOpen =
      prevShowRef.current &&
      (opponentId !== prevOpponentIdRef.current ||
        opponentName !== prevOpponentNameRef.current ||
        fixedMetaGame !== prevFixedMetaGameRef.current ||
        initialVariantUidsKey !== prevInitialVariantUidsKeyRef.current);

    prevShowRef.current = true;
    prevOpponentIdRef.current = opponentId;
    prevOpponentNameRef.current = opponentName;
    prevFixedMetaGameRef.current = fixedMetaGame;
    prevInitialVariantUidsKeyRef.current = initialVariantUidsKey;

    if (justOpened || targetChangedWhileOpen) {
      initializeForOpen();
    }
    if (justOpened) {
      setOpenChallengesBannerDismissed(false);
    }
  }, [
    show,
    opponent?.id,
    opponent?.name,
    fixedMetaGame,
    initialVariantUids,
    initializeForOpen,
  ]);

  const handleChangePlayerCount = (cnt) => {
    const numPlayers = parseInt(cnt, 10);
    if (metaGame !== null && trySoloHandoff(metaGame, numPlayers)) {
      return;
    }
    setPlayerCount(numPlayers);
    errorSetter("");
  };

  const handleChangeSeating = (seat) => {
    seatingSetter(seat);
    errorSetter("");
  };

  const handleChangeOpponent = (data) => {
    let opps = [...opponents];
    opps[data.player] = { id: data.id, name: data.name };
    opponentsSetter(opps);
    if (data.player > 0) {
      const flags = [...opponentAnyone];
      flags[data.player] = false;
      opponentAnyoneSetter(flags);
    }
    errorSetter("");
  };

  const handleToggleOpponentAnyone = (slotIndex) => {
    const flags = [...opponentAnyone];
    flags[slotIndex] = !flags[slotIndex];
    opponentAnyoneSetter(flags);
    if (flags[slotIndex]) {
      const opps = [...opponents];
      opps[slotIndex] = "";
      opponentsSetter(opps);
    }
    errorSetter("");
  };

  const isNonNegativeInteger = (str, field) => {
    if (str.trim() === "") {
      errorSetter(field + " must have a value");
    } else {
      const num = Number(str);
      if (isNaN(num)) {
        errorSetter(field + " must be a number");
      } else {
        if (num < 0) {
          errorSetter(field + " can't be negative");
        } else {
          if (!Number.isInteger(num)) {
            errorSetter(field + " must be an integer");
          } else {
            errorSetter(null);
          }
        }
      }
    }
  };

  const handleClockStartChange = (event) => {
    isNonNegativeInteger(event.target.value, t("ChooseClockStart"));
    clockStartSetter(event.target.value);
    clockSpeedSetter("custom");
  };

  const handleClockIncChange = (event) => {
    isNonNegativeInteger(event.target.value, t("ChooseClockIncrement"));
    clockIncSetter(event.target.value);
    clockSpeedSetter("custom");
  };

  const handleClockMaxChange = (event) => {
    isNonNegativeInteger(event.target.value, t("ChooseClockMax"));
    clockMaxSetter(event.target.value);
    clockSpeedSetter("custom");
  };

  const handleClockHardChange = (event) => {
    clockHardSetter(!clockHard);
  };

  const handleRatedChange = (event) => {
    // ratedSetter(event.target.checked);
    ratedSetter(!rated);
  };

  const handleCommentChange = (event) => {
    errorSetter("");
    commentSetter(event.target.value);
  };

  const handleNoExploreChange = (event) => {
    // ratedSetter(event.target.checked);
    noExploreSetter(!noExplore);
  };

  const handleTeachingModeChange = (event) => {
    teachingModeSetter(event.target.checked);
  };

  const handleChallenge = async () => {
    if (metaGame === null) {
      errorSetter(t("SelectAGame"));
      return;
    }
    if (playerCount === null || playerCount === -1) {
      errorSetter(t("SelectPlayerCount"));
      return;
    }
    if (seating === null || seating === "") {
      errorSetter(t("SelectSeating"));
      return;
    }
    if (!standing) {
      const first = opponents[0];
      if (!first || first === "" || !first.id) {
        errorSetter(t("SelectFirstOpponent"));
        return;
      }
      for (let i = 1; i < opponents.length; i++) {
        if (!opponentAnyone[i] && (!opponents[i] || opponents[i] === "" || !opponents[i].id)) {
          errorSetter(t("SelectOpponentOrAnyone", { slot: i + 1 }));
          return;
        }
      }
      const anyoneCount = opponentAnyone.filter(Boolean).length;
      if (playerCount > 2 && anyoneCount === playerCount - 1) {
        errorSetter(t("UseOpenChallengeForAllOpenSeats"));
        return;
      }
    }
    const variantPayload =
      lockTeachingFromPosition && positionLockedVariantUids?.length
        ? positionLockedVariantUids
        : selectedVariants;
    if (
      metaGame !== null &&
      !soloHandoffPath &&
      !validateChallengeVariantSelection(metaGame, variantPayload).ok
    ) {
      errorSetter(t("InvalidVariantCombination"));
      return;
    }
    const namedOpponents = standing
      ? opponents.filter((o) => o && typeof o === "object" && o.id)
      : opponents.filter((o, i) => !opponentAnyone[i] && o && o.id);
    const namedIds = namedOpponents.map((o) => o.id).filter(Boolean);
    if (new Set(namedIds).size !== namedIds.length) {
      errorSetter(t("DuplicateOpponentInChallenge"));
      return;
    }
    const openSlots = standing
      ? 0
      : opponentAnyone.filter(Boolean).length;
    const effectiveTeaching =
      lockTeachingFromPosition || (teachingEligible && teachingMode);
    if (lockTeachingFromPosition && initialStartPosition) {
      if (!isStartPositionChallengeEligible(metaGame, 2, variantPayload)) {
        errorSetter(t("challenge.startPosition.notEligible"));
        return;
      }
    }
    const challengePayload = {
      metaGame: metaGame,
      numPlayers: lockTeachingFromPosition ? 2 : playerCount,
      standing,
      duration: standingCount,
      seating: seating,
      variants: variantPayload,
      challengees: namedOpponents,
      openSlots: lockTeachingFromPosition ? 0 : openSlots,
      clockStart: clockStart,
      clockInc: clockInc,
      clockMax: clockMax,
      clockHard: clockHard,
      rated: challengeRatedForPayload({
        rated,
        forceUnrated,
        teachingMode: effectiveTeaching,
      }),
      noExplore: noExplore,
      teachingMode: challengeTeachingModeForPayload(
        effectiveTeaching,
        teachingEligible || lockTeachingFromPosition
      ),
      comment: comment,
    };
    if (lockTeachingFromPosition && initialStartPosition) {
      Object.assign(
        challengePayload,
        buildStartPositionPayload(initialStartPosition)
      );
    }
    const parsed = await handleNewChallenge(challengePayload);
    if (!parsed?.ok) {
      errorSetter(parsed?.error ?? t("Error"));
      return;
    }
    handleNewChallengeClose();
    // So that if you click on challenge again, it doesn't look like the challenge wasn't submitted:
    playerCountSetter(-1);
    opponentsSetter([]);
    opponentAnyoneSetter([]);
    metaGameSetter(null);
    commentSetter("");
  };

  let playercounts = [];
  if (metaGame !== null) {
    const info = gameinfo.get(metaGame);
    playercounts = info?.playercounts ?? [];
  }

  const soloHandoffPath =
    metaGame !== null &&
    playerCount !== -1 &&
    shouldHandoffToSolo(metaGame, playerCount);

  const openCountsEnabled =
    show &&
    metaGame !== null &&
    playerCount !== -1 &&
    variantsValid &&
    !soloHandoffPath;

  const { counts: openChallengeCounts } = useOpenChallengeCounts({
    metaGame,
    numPlayers: playerCount !== -1 ? playerCount : undefined,
    variants: selectedVariants,
    enabled: openCountsEnabled,
  });

  const startPositionEligible =
    !lockTeachingFromPosition ||
    !initialStartPosition ||
    (metaGame !== null &&
      isStartPositionChallengeEligible(metaGame, 2, selectedVariants));

  const challengeDisabled =
    (metaGame !== null && !soloHandoffPath && !variantsValid) ||
    (lockTeachingFromPosition &&
      (!initialStartPosition || !startPositionEligible));

  if (
    (fixedMetaGame && !gameinfo.has(fixedMetaGame)) ||
    (metaGame !== null &&
      (!gameinfo.has(metaGame) || !isPublicCatalogGame(gameinfo.get(metaGame))))
  ) {
    return null;
  }

  return (
    <Modal
      show={show}
      title={t("NewChallenge")}
      buttons={[
        {
          label: t("Challenge"),
          action: handleChallenge,
          disabled: challengeDisabled,
        },
        { label: t("ResetDefault"), action: resetToDefault },
        { label: t("Close"), action: handleNewChallengeClose },
      ]}
    >
      <div className="new-challenge-modal-layout">
        {!openChallengesBannerDismissed &&
        openChallengeCounts?.metaGameCount > 0 &&
        !soloHandoffPath &&
        metaGame !== null ? (
          <div className="new-challenge-modal-pin">
            <OpenChallengesMatchBanner
              metaGame={metaGame}
              gameDisplayName={getGameDisplayName(metaGame)}
              metaGameCount={openChallengeCounts.metaGameCount}
              variantCount={openChallengeCounts.variantCount ?? 0}
              onDismiss={() => setOpenChallengesBannerDismissed(true)}
            />
          </div>
        ) : null}
        <div className="new-challenge-modal-scroll">
      <div className="container" data-move-tree-keyboard-skip>
        {fixedMetaGame ? (
          <p>
            <strong>{t("ChooseGame")}</strong>:{" "}
            {getGameDisplayName(fixedMetaGame)}
          </p>
        ) : (
          <div className="field">
            <label className="label" htmlFor="gameName">
              {t("ChooseGame")}
            </label>
            <div className="control">
              <GamePickerTrigger
                id="gameName"
                value={metaGame ?? ""}
                onChange={handleChangeGame}
              />
            </div>
          </div>
        )}
        {metaGame === null || soloHandoffPath ? (
          ""
        ) : /* Number of players */
        playercounts.length === 1 || opponent ? (
          <p>
            <strong>{t("NumPlayers")}:</strong> {playercounts[0]}
          </p>
        ) : (
          <div className="field">
            <label className="label" htmlFor="numPlayers">
              {t("NumPlayers")}
            </label>
            <div className="select is-small">
              <select
                value={playerCount}
                name="numPlayers"
                id="numPlayers"
                onChange={(e) => handleChangePlayerCount(e.target.value)}
              >
                <option value="">--{t("Select")}--</option>
                {playercounts.map((cnt) => {
                  return (
                    <option key={cnt} value={cnt}>
                      {cnt}
                    </option>
                  );
                })}
              </select>
            </div>
          </div>
        )}
        {metaGame === null || playerCount === -1 || soloHandoffPath ? (
          ""
        ) : (
          <GameVariants
            key={`${metaGame}:${(positionLockedVariantUids ?? initialVariantUids ?? []).join("|")}`}
            metaGame={metaGame}
            variantsSetter={setSelectedVariants}
            onValidityChange={handleVariantValidityChange}
            initialVariantUids={
              lockTeachingFromPosition
                ? positionLockedVariantUids
                : initialVariantUids
            }
            disableFields={lockTeachingFromPosition}
          />
        )}
        {metaGame === null || playerCount === -1 || soloHandoffPath ? (
          ""
        ) : playerCount !== 2 ? (
          <p>
            <strong>{t("Seating")}</strong>: {t("SeatingRandom")}
          </p>
        ) : (
          <div className="field">
            {/* Seating */}
            <label className="label" htmlFor="seating">
              {t("Seating")}
            </label>
            <div className="select is-small">
              <select
                value={seating}
                name="seating"
                id="seating"
                onChange={(e) => handleChangeSeating(e.target.value)}
              >
                {/* <option key="s0" value="">--{t('Select')}--</option> */}
                <option key="s1" value="random" defaultChecked>
                  {t("SeatingRandom")}
                </option>
                <option key="s2" value="s1">
                  {t("Seating1")}
                </option>
                <option key="s3" value="s2">
                  {t("Seating2")}
                </option>
              </select>
            </div>
          </div>
        )}
        {lockTeachingFromPosition && initialStartPosition ? (
          <div className="field">
            <p className="help">{t("challenge.startPosition.summary")}</p>
            <p className="help is-size-7">
              {t("challenge.startPosition.seatingHint")}
            </p>
            {(fixedMetaGame ?? metaGame) ? (
              <ChallengePositionPreview
                metaGame={fixedMetaGame ?? metaGame}
                state={initialStartPosition}
              />
            ) : null}
          </div>
        ) : null}
        {metaGame === null ||
        playerCount === -1 ||
        soloHandoffPath ? (
          ""
        ) : /* Standing Challenge */
        opponent ? (
          ""
        ) : (
          <div className="field">
            <label className="label">{t("ChallengeType")}</label>
            <div className="control">
              <label className="radio">
                <input
                  type="radio"
                  name="challengeType"
                  value="open"
                  checked={standing}
                  onChange={() => standingSetter(true)}
                />
                {t("ChallengeTypeOpen")}
              </label>
              <label className="radio">
                <input
                  type="radio"
                  name="challengeType"
                  value="targeted"
                  checked={!standing}
                  onChange={() => standingSetter(false)}
                />
                {t("ChallengeTypeTargeted")}
              </label>
            </div>
            <p className="help">
              {standing
                ? t("ChallengeTypeOpenDescription")
                : t("ChallengeTypeTargetedDescription")}
            </p>
          </div>
        )}
        {playerCount === -1 || standing
          ? ""
          : /* Opponents */
            opponents.map((o, i) => {
              const anyoneSlot = i > 0 && opponentAnyone[i];
              return (
                <div className="field" key={i}>
                  <label className="label" htmlFor={"user_for_challenge" + i}>
                    {playerCount === 2
                      ? t("ChooseOpponent")
                      : i === 0
                      ? t("ChooseFirstOpponent")
                      : t("ChooseOpponentSlot", { slot: i + 1 })}
                  </label>
                  {i > 0 && !opponent ? (
                    <div className="control mb-2">
                      <label className="checkbox">
                        <input
                          type="checkbox"
                          checked={anyoneSlot}
                          onChange={() => handleToggleOpponentAnyone(i)}
                        />
                        {t("OpponentSlotAnyone")}
                      </label>
                    </div>
                  ) : null}
                  <div className="control">
                    {opponent ? (
                      <>
                        {formatUserDisplayName(opponent, allUsers)}
                        <OnVacationBadge user={opponent} />
                      </>
                    ) : anyoneSlot ? (
                      <p className="help">{t("OpponentSlotAnyoneHelp")}</p>
                    ) : (
                      <PlayerPickerTrigger
                        id={"user_for_challenge" + i}
                        value={o?.id || ""}
                        users={users}
                        allUsers={allUsers}
                        slotIndex={i}
                        selectedOpponentIds={opponents}
                        metaGame={metaGame}
                        selectedVariants={selectedVariants}
                        playerCount={playerCount}
                        highestMap={highestGlickoMap}
                        ratingsReady={ratingsReady}
                        onChange={handleChangeOpponent}
                      />
                    )}
                  </div>
                </div>
              );
            })}
        {!standing ? (
          ""
        ) : playerCount === -1 || playerCount > 2 ? (
          ""
        ) : (
          <div className="field">
            <label className="label is-small" htmlFor="duration">
              {t("Duration")}
            </label>
            <div className="control">
              <input
                className="input is-small"
                type="number"
                min={0}
                name="duration"
                placeholder="duration"
                style={{ width: "50%" }}
                value={standingCount}
                onChange={(e) =>
                  standingCountSetter(parseInt(e.target.value, 10))
                }
              />
            </div>
            <p className="help">
              {standingCount === 0
                ? t("DurationHelpPersistent")
                : t("DurationHelp", { count: standingCount })}
            </p>
          </div>
        )}
        {metaGame === null || soloHandoffPath ? (
          ""
        ) : (
          <Fragment>
            <div className="field">
              <label className="label">Choose clock speed</label>
              <div className="control">
                <label className="radio">
                  <input
                    type="radio"
                    name="clockSpeed"
                    value="fast"
                    checked={clockSpeed === "fast"}
                    onChange={() => {
                      clockSpeedSetter("fast");
                      setClock(24, 8, 48);
                    }}
                  />
                  Fast (daily)
                </label>
                <label className="radio">
                  <input
                    type="radio"
                    name="clockSpeed"
                    value="medium"
                    checked={clockSpeed === "medium"}
                    onChange={() => {
                      clockSpeedSetter("medium");
                      setClock(48, 24, 96);
                    }}
                  />
                  Medium (twice weekly)
                </label>
                <label className="radio">
                  <input
                    type="radio"
                    name="clockSpeed"
                    value="slow"
                    checked={clockSpeed === "slow"}
                    onChange={() => {
                      clockSpeedSetter("slow");
                      setClock(72, 48, 168);
                    }}
                  />
                  Slow (weekly)
                </label>
                <label className="radio">
                  <input
                    type="radio"
                    name="clockSpeed"
                    value="custom"
                    checked={clockSpeed === "custom"}
                    onChange={() => clockSpeedSetter("custom")}
                  />
                  Custom
                </label>
              </div>
            </div>
            <div className="columns">
              <div className="column">
                <div className="field">
                  <label className="label" htmlFor="clock_start">
                    {t("ChooseClockStart")}
                  </label>
                  <div className="control">
                    <input
                      className="input is-small"
                      type="text"
                      id="clock_start"
                      name="clock_start"
                      size="3"
                      value={clockStart}
                      onChange={handleClockStartChange}
                    />
                  </div>
                  <p className="help">{t("HelpClockStart")}</p>
                </div>
              </div>
              <div className="column">
                <div className="field">
                  <label className="label" htmlFor="clock_inc">
                    {t("ChooseClockIncrement")}
                  </label>
                  <div className="control">
                    <input
                      className="input is-small"
                      type="text"
                      id="clock_inc"
                      name="clock_inc"
                      size="3"
                      value={clockInc}
                      onChange={handleClockIncChange}
                    />
                  </div>
                  <p className="help">{t("HelpClockIncrement")}</p>
                </div>
              </div>
              <div className="column">
                <div className="field">
                  <label className="label" htmlFor="clock_max">
                    {t("ChooseClockMax")}
                  </label>
                  <div className="control">
                    <input
                      className="input is-small"
                      type="text"
                      id="clock_start"
                      name="clock_max"
                      size="3"
                      value={clockMax}
                      onChange={handleClockMaxChange}
                    />
                  </div>
                  <p className="help">{t("HelpClockMax")}</p>
                </div>
              </div>
            </div>
            <div className="field">
              <div className="control">
                <label className="checkbox">
                  <input
                    type="checkbox"
                    id="clock_hard"
                    checked={clockHard}
                    onChange={handleClockHardChange}
                  />
                  {t("ChooseClockHard")}
                </label>
              </div>
              <p className="help">
                {clockHard ? t("HelpClockHard") : t("HelpClockSoft")}
              </p>
            </div>
            <div className="field">
              <div className="control">
                <label className="checkbox">
                  <input
                    type="checkbox"
                    id="noExplore"
                    checked={noExplore}
                    onChange={handleNoExploreChange}
                  />
                  {t("ChooseNoExplore")}
                </label>
              </div>
              <p className="help">
                {noExplore ? t("HelpNoExploreTrue") : t("HelpNoExploreFalse")}
              </p>
            </div>
            {lockTeachingFromPosition ? (
              <div className="field">
                <p className="help">
                  <strong>{t("challenge.startPosition.teachingLocked")}</strong>
                </p>
              </div>
            ) : teachingEligible ? (
              <div className="field">
                <div className="control">
                  <label className="checkbox">
                    <input
                      type="checkbox"
                      id="teachingMode"
                      checked={teachingMode === true}
                      onChange={handleTeachingModeChange}
                    />
                    {t("ChooseTeachingMode")}
                  </label>
                </div>
                <p className="help">
                  {teachingMode
                    ? t("HelpTeachingModeTrue")
                    : t("HelpTeachingModeFalse")}
                </p>
              </div>
            ) : null}
          </Fragment>
        )}
        {metaGame === null || playerCount !== 2 || soloHandoffPath ? null : (
          <div className="field">
            <div className="control">
              <label className="checkbox">
                <input
                  type="checkbox"
                  id="rated"
                  checked={rated}
                  onChange={handleRatedChange}
                  disabled={forceUnrated || teachingMode}
                />
                {t("ChooseRated")}
              </label>
            </div>
            <p className="help">
              {forceUnrated
                ? t("ForcedUnrated")
                : teachingMode
                ? t("ForcedTeachingUnrated")
                : rated
                ? t("HelpRated")
                : t("HelpUnRated")}
            </p>
          </div>
        )}
        {/* Comment to opponent */}
        {metaGame === null || playerCount !== 2 || soloHandoffPath ? null : (
          <div className="field">
            <label className="label" htmlFor="comment">
              {t("Note")}
            </label>
            <div className="control">
              <textarea
                className="textarea is-small"
                id="comment"
                name="comment"
                rows="2"
                maxLength="128"
                value={comment}
                onChange={handleCommentChange}
              ></textarea>
            </div>
            <p className="help">{t("NotesHelp")}</p>
          </div>
        )}
      </div>
      {error && (
        <div ref={errorRef} className="has-text-danger has-text-weight-bold">
          {error}
        </div>
      )}
        </div>
      </div>
    </Modal>
  );
});

export default NewChallengeModal;
