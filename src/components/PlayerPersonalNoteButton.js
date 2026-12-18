import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useStore } from "../stores";
import { hasPlayerNote } from "../lib/playerPersonalNotes";
import PlayerPersonalNoteModal from "./PlayerPersonalNoteModal";

/**
 * Directory/profile notepad control (always shown when logged in).
 */
export default function PlayerPersonalNoteButton({
  subjectId,
  setError,
  className = "fabtn",
}) {
  const { t } = useTranslation();
  const globalMe = useStore((state) => state.globalMe);
  const [open, openSetter] = useState(false);

  if (!globalMe || !subjectId || subjectId === globalMe.id) {
    return null;
  }

  const noted = hasPlayerNote(globalMe, subjectId);

  return (
    <>
      <button
        type="button"
        className={className}
        title={t("PlayerPersonalNote.modalTitle")}
        aria-label={t("PlayerPersonalNote.modalTitle")}
        onClick={() => openSetter(true)}
      >
        {noted ? (
          <span className="highlight">
            <i className="fa fa-sticky-note" aria-hidden="true" />
          </span>
        ) : (
          <i className="fa fa-sticky-note" aria-hidden="true" />
        )}
      </button>
      <PlayerPersonalNoteModal
        show={open}
        subjectId={subjectId}
        onClose={() => openSetter(false)}
        setError={setError}
      />
    </>
  );
}