import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useStore } from "../../../stores";
import { getLivePlayerClockChips } from "./moveEntryUtils";
import { isArenaGame } from "../../../lib/arena/arenaGame";
import PlayerColourChip from "./PlayerColourChip";
import QueueNavButtons from "./QueueNavButtons";
import LastMoveChip from "./LastMoveChip";
import LayoutPickerTrigger from "../LayoutPickerTrigger";
import PlayerOnlineIcon from "./PlayerOnlineIcon";
import PlayerVacationPauseIcon from "./PlayerVacationPauseIcon";
import PlayerPersonalNoteGameChip from "../../PlayerPersonalNoteGameChip";

const MOBILE_PANEL_MAX_WIDTH = 768;

function StripContextStrip({ session, layoutContext }) {
  const {
    t,
    handleNextGame,
    game,
    metaGame,
    liveClockTicking,
    liveClockNow,
    openPlayerPersonalNote,
  } = session;
  const liveToMove = game?.toMove ?? "";
  const users = useStore((state) => state.users);
  const [localNow, setLocalNow] = useState(() => Date.now());
  const compact =
    (session.screenWidth ?? MOBILE_PANEL_MAX_WIDTH) <= MOBILE_PANEL_MAX_WIDTH;

  const {
    gameName,
    parenthetical,
    queueCount,
    lastMoveNotation,
    lastMovePlayerName,
    myColourLabel,
    myColour,
    moveNumber,
  } = layoutContext;

  const now = liveClockTicking ? liveClockNow : localNow;

  const clockChips =
    uiStateActive(game, liveToMove) && game
      ? getLivePlayerClockChips(game, users, now)
      : [];

  useEffect(() => {
    if (liveClockTicking || !game || liveToMove === "") {
      return undefined;
    }
    const id = window.setInterval(() => setLocalNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [game, liveClockTicking, liveToMove]);

  return (
    <header className="game-move-context-strip game-move-strip-context">
      <div className="game-move-context-strip__primary">
        <span className="game-move-context-strip__game">
          <strong>
            <Link to={`/games/${metaGame}`}>{gameName}</Link>
          </strong>
          {parenthetical.length === 0 ? null : (
            <span className="game-move-context-strip__meta">
              {" "}
              ({parenthetical.reduce((a, b) => [a, ", ", b])})
            </span>
          )}
        </span>
        {myColourLabel ? (
          <PlayerColourChip colour={myColour} label={myColourLabel} />
        ) : null}
        {queueCount > 0 ? (
          <span className="game-move-context-strip__chip">
            {t("gameMove.layout.queueWaiting", { count: queueCount })}
          </span>
        ) : null}
        <span className="game-move-context-strip__chip">
          {t("gameMove.layout.movePly", { n: moveNumber })}
        </span>
        {clockChips.map((chip) => (
          <span
            key={chip.key}
            className={`game-move-context-strip__chip game-move-context-strip__chip--clock${
              chip.active ? " is-active" : ""
            }`}
            title={chip.label}
          >
            <span className="game-move-strip-context__clock-name">
              {chip.label}
              <PlayerPersonalNoteGameChip
                subjectId={chip.playerId}
                onOpen={openPlayerPersonalNote}
              />
              <PlayerOnlineIcon
                playerId={chip.playerId}
                className="game-move-player-online--chip"
              />
            </span>
            <span className="game-move-strip-context__clock-time">
              {chip.clockPaused && chip.active
                ? `${chip.time} · ${t("ClockPaused")}`
                : chip.time}
              {chip.onVacation ? (
                <PlayerVacationPauseIcon className="game-move-player-vacation-pause--chip" />
              ) : null}
            </span>
          </span>
        ))}
      </div>
      <div className="game-move-context-strip__secondary">
        {lastMoveNotation ? (
          <LastMoveChip
            t={t}
            lastMoveNotation={lastMoveNotation}
            lastMovePlayerName={lastMovePlayerName}
          />
        ) : null}
        {game ? (
          <QueueNavButtons
            t={t}
            waitingCount={queueCount}
            onNextGame={handleNextGame}
            arenaBack={isArenaGame(game) && game.gameOver}
          />
        ) : null}
        <LayoutPickerTrigger compact={compact} />
      </div>
    </header>
  );
}

function uiStateActive(game, toMove) {
  return Boolean(game && toMove !== "");
}

export default StripContextStrip;
