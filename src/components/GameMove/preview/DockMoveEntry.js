import Modal from "../../Modal";
import MoveEntryField from "../MoveEntryField";
import { useDockMoveEntry } from "./useDockMoveEntry";
import ExplorationToolbar from "./ExplorationToolbar";
import { NoMoves, safeGetButtons, sortLenAlpha } from "./moveEntryUtils";
import { resolveCustomButtonLabel } from "../../../lib/customButtonLabel";
import TeachingMoveControls from "../TeachingMoveControls";
import { showPieSeatSwapNotice } from "../../../lib/teachingModeChallenge";
import { shouldShowCompleteMoveButton } from "../../../lib/GameMove/completePartialMove";

function TurnIndicator({ img, mover, isMyTurn, className = "" }) {
  return (
    <p
      className={`game-move-dock-entry__turn${
        isMyTurn ? " game-move-dock-entry__turn--active" : ""
      }${className ? ` ${className}` : ""}`}
    >
      {img == null ? null : img.isImage ? (
        <img
          className="toMoveImage"
          src={`data:image/svg+xml;utf8,${encodeURIComponent(img.value)}`}
          alt=""
        />
      ) : (
        <span className="game-move-dock-entry__colour">{img.value}:</span>
      )}
      <span className="playerName">{mover}</span>
    </p>
  );
}

function DockMoveEntry(props) {
  const {
    expanded = false,
    pinExplorationToolbar = false,
    layoutVariant,
    primaryOnly = false,
    extrasOnly = false,
  } = props;
  const state = useDockMoveEntry(props);

  if (!state.ready) {
    return null;
  }

  const {
    t,
    move,
    game,
    moves,
    exploration,
    focus,
    engine,
    submitting,
    teachingBusy,
    teachingMoveHandlers,
    globalMe,
    uiState,
    mover,
    img,
    moveToSubmit,
    canClaimTimeout,
    canDraw,
    drawoffer,
    gameOverNonLeafNode,
    moveState,
    moveDraft,
    onDraftChange,
    onCommit,
    textareaMode,
    onTextareaModeChange,
    showMoveControls,
    showBotPing,
    handlers,
    showDrawOfferConfirm,
    drawOffered,
    teachingReview,
  } = state;

  const isMyTurn = game.canSubmit && uiState === 0 && !teachingReview;
  const showInlineTurn = uiState === 0 && mover;
  const showPrimaryRow = focus.canExplore && !teachingReview;
  const suppressMainlineExplore =
    layoutVariant === "live" && uiState === 0 && focus.exPath.length === 0;
  const showExplorationToolbar =
    !teachingReview &&
    !suppressMainlineExplore &&
    ((focus.exPath.length > 0 && game.canExplore) || uiState !== 0);

  const pendingSubmitKind =
    moveToSubmit !== null && !submitting
      ? focus.exPath.length === 1
        ? "submit"
        : focus.exPath.length > 1
          ? "tosubmit"
          : null
      : null;

  const showCommitBarSplit =
    pinExplorationToolbar &&
    focus.exPath.length > 0 &&
    pendingSubmitKind !== null &&
    !teachingReview;

  const submitButton =
    pendingSubmitKind === "submit" ? (
      <button
        type="button"
        className={`button is-small apButton tooltipped${
          showCommitBarSplit ? " game-move-dock-entry__commit-submit" : ""
        }`}
        onClick={() => handlers.handleSubmit(drawoffer ? "drawoffer" : "")}
      >
        {t("Submit")}
        <span className="tooltiptext">
          {t("SubmitMove", { move: moveToSubmit })}
        </span>
      </button>
    ) : pendingSubmitKind === "tosubmit" ? (
      <button
        type="button"
        className={`button is-small apButton tooltipped${
          showCommitBarSplit ? " game-move-dock-entry__commit-submit" : ""
        }`}
        onClick={handlers.handleToSubmit}
      >
        {t("ToSubmit")}
        <span className="tooltiptext">{t("ToSubmitMove")}</span>
      </button>
    ) : null;

  const explorationToolbar = showExplorationToolbar ? (
    <ExplorationToolbar
      t={t}
      game={game}
      focus={focus}
      exploration={exploration}
      gameOverNonLeafNode={gameOverNonLeafNode}
      handlers={handlers}
      omitReset={showCommitBarSplit}
      className={
        pinExplorationToolbar
          ? "game-move-dock-entry__explore-tools game-move-dock-entry__explore-tools--pinned game-move-explore-mark-tools submitOrMark"
          : "game-move-dock-entry__explore-tools game-move-explore-mark-tools submitOrMark"
      }
    />
  ) : null;

  const expandedSection =
    !teachingReview && (extrasOnly || (expanded && !primaryOnly)) ? (
      <div className="game-move-dock-entry__expanded">
        {showPieSeatSwapNotice(game, engine) ? (
          <p className="game-move-dock-entry__note">{t("CanPie")}</p>
        ) : null}

        {showMoveControls && moves !== null ? (
          <div className="game-move-dock-entry__chooser">
            <div className="field is-grouped is-grouped-multiline">
              <div className="control">
                <div className="select is-small">
                  <select
                    name="moves"
                    id={extrasOnly ? "selectmove-live-more" : "selectmove"}
                    value=""
                    onChange={(e) => handlers.handleMove(e.target.value)}
                  >
                    <option value="">{t("ChooseMove")}</option>
                    {moves.sort(sortLenAlpha).map((moveOption, index) => (
                      <option key={index} value={moveOption}>
                        {moveOption}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {game.customButtons ||
              !Array.isArray(moves) ||
              !moves.includes("pass") ? null : (
                <div className="control">
                  <button
                    type="button"
                    className="button is-small apButton"
                    onClick={() => handlers.handleMove("pass")}
                  >
                    Pass
                  </button>
                </div>
              )}
              {game.customButtons
                ? safeGetButtons(engine).map(({ label, move: btnMove }, idx) => (
                    <div className="control" key={`MoveButton|${idx}`}>
                      <button
                        type="button"
                        className="button is-small apButton"
                        onClick={() => handlers.handleMove(btnMove)}
                      >
                        {resolveCustomButtonLabel(label, t)}
                      </button>
                    </div>
                  ))
                : null}
            </div>
          </div>
        ) : null}

        {showBotPing ? (
          <div className="control">
            <button
              type="button"
              className="button is-small apButtonNeutral"
              onClick={handlers.pingBot}
            >
              Ping Bot
            </button>
          </div>
        ) : null}

        {moveToSubmit !== null &&
        focus.exPath.length === 1 &&
        !drawOffered ? (
          <div className="field game-move-dock-entry__draw-offer">
            <label className="checkbox">
              <input
                type="checkbox"
                onChange={(e) =>
                  handlers.handleDrawOfferChange(e.target.checked, {
                    confirmOffer: true,
                  })
                }
                checked={drawoffer}
              />
              {t("IncludeDrawOffer")}
            </label>
          </div>
        ) : moveToSubmit !== null &&
          focus.exPath.length === 1 &&
          drawOffered &&
          !canDraw ? (
          <div className="field game-move-dock-entry__draw-offer">
            <label className="checkbox">
              <input
                type="checkbox"
                onChange={(e) =>
                  handlers.handleDrawOfferChange(e.target.checked)
                }
                checked={drawoffer}
              />
              {t("IncludeAcceptDrawOffer")}
            </label>
          </div>
        ) : null}

        {uiState === 0 && game.canSubmit && !submitting && game.canPie ? (
          <button
            type="button"
            className="button is-small apButton"
            onClick={handlers.handlePie}
          >
            {t("InvokePie")}
          </button>
        ) : null}

        {!pinExplorationToolbar && explorationToolbar}
      </div>
    ) : null;

  if (extrasOnly) {
    return expandedSection;
  }

  return (
    <div className="game-move-dock-entry">
      {uiState !== 0 ? (
        <p
          className={
            uiState === -1
              ? "historyState"
              : "exploreState game-move-dock-entry__mode"
          }
        >
          {uiState === -1 ? t("History") : t("Explore")}
        </p>
      ) : null}

      {!showInlineTurn && mover ? (
        <TurnIndicator img={img} mover={mover} isMyTurn={isMyTurn} />
      ) : null}

      {!teachingReview && moveToSubmit !== null ? (
        <p className="game-move-dock-entry__pending">{t("PendingSubmit")}</p>
      ) : null}

      <div className="game-move-dock-entry__primary">
        {showInlineTurn ? (
          <TurnIndicator
            img={img}
            mover={mover}
            isMyTurn={isMyTurn}
            className="game-move-dock-entry__turn--inline"
          />
        ) : null}
        {showPrimaryRow ? (
          <div className="game-move-dock-entry__input-row">
            {moves === null ? (
              <NoMoves
                engine={engine}
                game={game}
                handleMove={handlers.handleMove}
                t={t}
              />
            ) : null}
            {!move.valid || (move.valid && move.complete !== 1) ? (
              <p
                className={`help game-move-dock-entry__help ${
                  move.valid ? "is-link" : "is-danger"
                }`}
                dangerouslySetInnerHTML={{ __html: move.message }}
              />
            ) : null}
            <MoveEntryField
              move={move}
              moveDraft={moveDraft}
              onDraftChange={onDraftChange}
              onCommit={onCommit}
              textareaMode={textareaMode}
              onTextareaModeChange={onTextareaModeChange}
              moveState={moveState}
              inputId="enterAMove"
              inputSize="is-small"
              wrapperClassName="control input-icon game-move-dock-entry__input"
              t={t}
            />
          </div>
        ) : null}

        {teachingMoveHandlers ? (
          <TeachingMoveControls
            game={game}
            globalMe={globalMe}
            uiState={uiState}
            submitting={submitting}
            teachingBusy={teachingBusy}
            onGrant={teachingMoveHandlers.grant}
            onKeep={teachingMoveHandlers.keep}
            onUndo={teachingMoveHandlers.undo}
            t={t}
          />
        ) : null}

        {teachingReview ? null : (
        <div className="game-move-dock-entry__actions submitOrMark">
          {showCommitBarSplit && submitButton ? (
            <div className="game-move-dock-entry__commit-bar">
              {submitButton}
              <button
                type="button"
                className="button is-small apButtonNeutral game-move-dock-entry__reset tooltipped"
                onClick={() => handlers.handleReset()}
                aria-label={t("ResetExploration")}
              >
                <span
                  className="game-move-dock-entry__reset-icon"
                  aria-hidden="true"
                >
                  {"\u21A9"}
                </span>
                <span className="game-move-dock-entry__reset-label">
                  {t("gameMove.explore.resetShort")}
                </span>
                <span className="tooltiptext">{t("ResetExploration")}</span>
              </button>
            </div>
          ) : (
            submitButton
          )}
          {uiState === 0 && game.canSubmit && !submitting ? (
            canDraw ? (
              <button
                type="button"
                className="button is-small apButtonAlert"
                onClick={() => handlers.handleSubmit("drawaccepted")}
              >
                {t("AcceptDraw")}
              </button>
            ) : (
              <button
                type="button"
                className="button is-small apButtonAlert"
                onClick={handlers.handleResign}
              >
                {t("Resign")}
              </button>
            )
          ) : null}
          {canClaimTimeout ? (
            <button
              type="button"
              className="button is-small apButton"
              onClick={handlers.handleTimeOut}
            >
              {t("ClaimTimeOut")}
            </button>
          ) : null}
          {shouldShowCompleteMoveButton(move, moveDraft) ? (
            <button
              type="button"
              className="button is-small apButton"
              onClick={handlers.handleView}
            >
              {t("CompleteMove")}
            </button>
          ) : null}
        </div>
        )}
      </div>

      {pinExplorationToolbar ? explorationToolbar : null}

      {expandedSection}

      <Modal
        show={showDrawOfferConfirm}
        title={t("ConfirmDrawOffer")}
        buttons={[
          { label: t("Confirm"), action: handlers.handleDrawOfferConfirmed },
          { label: t("Cancel"), action: handlers.handleCloseDrawOfferConfirm },
        ]}
      >
        <div className="content">
          <p>{t("ConfirmDrawOfferDesc")}</p>
        </div>
      </Modal>
    </div>
  );
}

export default DockMoveEntry;
