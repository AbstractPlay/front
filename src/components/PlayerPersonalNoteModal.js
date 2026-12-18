import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import Modal from "./Modal";
import PlayerPersonalNoteMarkdownPreview from "./PlayerPersonalNoteMarkdownPreview";
import {
  fetchPlayerPersonalNote,
  savePlayerPersonalNote,
  PLAYER_NOTE_MAX_BYTES,
  utf8ByteLength,
} from "../lib/playerPersonalNotes";
import { MOVE_TREE_KEYBOARD_SKIP_ATTR } from "../lib/GameMove/moveTreeKeyboard";

export default function PlayerPersonalNoteModal({
  show,
  subjectId,
  onClose,
  setError,
}) {
  const { t } = useTranslation();
  const [savedNote, savedNoteSetter] = useState(null);
  const [draft, draftSetter] = useState("");
  const [loading, loadingSetter] = useState(false);
  const [saving, savingSetter] = useState(false);

  useEffect(() => {
    if (!show || !subjectId) {
      return;
    }
    let cancelled = false;
    loadingSetter(true);
    savedNoteSetter(null);
    draftSetter("");
    fetchPlayerPersonalNote(subjectId).then((res) => {
      if (cancelled) {
        return;
      }
      loadingSetter(false);
      if (!res.ok) {
        if (!res.cancelled && setError) {
          setError(res.error || t("PlayerPersonalNote.loadFailed"));
        }
        return;
      }
      const note = res.note;
      savedNoteSetter(note);
      draftSetter(note ?? "");
    });
    return () => {
      cancelled = true;
    };
  }, [show, subjectId, setError, t]);

  const byteLen = utf8ByteLength(draft);
  const overLimit = byteLen > PLAYER_NOTE_MAX_BYTES;
  const unchanged =
    draft === (savedNote ?? "") ||
    (draft === "" && (savedNote === null || savedNote === ""));

  const handleClose = useCallback(() => {
    onClose();
  }, [onClose]);

  const handleSave = useCallback(async () => {
    if (!subjectId || overLimit || unchanged) {
      return;
    }
    savingSetter(true);
    const res = await savePlayerPersonalNote(subjectId, draft);
    savingSetter(false);
    if (!res.ok) {
      if (!res.cancelled && setError) {
        setError(res.error || t("PlayerPersonalNote.saveFailed"));
      }
      return;
    }
    savedNoteSetter(res.note);
    draftSetter(res.note ?? "");
  }, [subjectId, overLimit, unchanged, draft, setError, t]);

  return (
    <Modal
      show={show}
      title={t("PlayerPersonalNote.modalTitle")}
      buttons={[
        {
          label: t("Close"),
          action: handleClose,
        },
      ]}
    >
      <div {...{ [MOVE_TREE_KEYBOARD_SKIP_ATTR]: "" }}>
      <div className="content">
        <p>{t("PlayerPersonalNote.privacyBlurb")}</p>
      </div>
      {loading ? null : (
        <>
          <div className="field">
            <div className="control">
              <textarea
                id="playerPersonalNoteInput"
                rows={6}
                className="textarea"
                value={draft}
                placeholder={t("PlayerPersonalNote.placeholder")}
                onChange={(e) => draftSetter(e.target.value)}
              />
            </div>
            {overLimit ? (
              <p className="help is-danger" style={{ textAlign: "right" }}>
                {byteLen} / {PLAYER_NOTE_MAX_BYTES}
              </p>
            ) : (
              <p className="help" style={{ textAlign: "right" }}>
                {byteLen} / {PLAYER_NOTE_MAX_BYTES}
              </p>
            )}
          </div>
          {draft.trim().length > 0 ? (
            <button
              type="button"
              className="button is-small"
              disabled={unchanged || overLimit || saving}
              onClick={handleSave}
            >
              {t("PlayerPersonalNote.save")}
            </button>
          ) : (
            <button
              type="button"
              className="button is-small"
              disabled={unchanged || saving}
              onClick={handleSave}
            >
              {t("PlayerPersonalNote.clear")}
            </button>
          )}
          {draft.trim().length > 0 ? (
            <div className="player-personal-note-modal-preview">
              <p className="heading is-size-7">
                {t("PlayerPersonalNote.preview")}
              </p>
              <PlayerPersonalNoteMarkdownPreview text={draft} />
            </div>
          ) : null}
        </>
      )}
      </div>
    </Modal>
  );
}