import React from "react";
import { useTranslation } from "react-i18next";
import { useStore } from "../stores";
import { hasPlayerNote } from "../lib/playerPersonalNotes";

/**
 * Game play: highlighted notepad only when a private note already exists.
 */
export default function PlayerPersonalNoteGameChip({
  subjectId,
  onOpen,
  className = "player-personal-note-game-chip",
}) {
  const { t } = useTranslation();
  const globalMe = useStore((state) => state.globalMe);

  if (
    !globalMe ||
    !subjectId ||
    subjectId === globalMe.id ||
    !hasPlayerNote(globalMe, subjectId) ||
    !onOpen
  ) {
    return null;
  }

  return (
    <button
      type="button"
      className={className ? `${className} fabtn` : "fabtn"}
      title={t("PlayerPersonalNote.gameIndicatorTitle")}
      aria-label={t("PlayerPersonalNote.gameIndicatorTitle")}
      onClick={() => onOpen(subjectId)}
    >
      <span className="highlight">
        <i className="fa fa-sticky-note" aria-hidden="true" />
      </span>
    </button>
  );
}