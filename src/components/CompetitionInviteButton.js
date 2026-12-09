import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import PlayerPickerModal from "./PlayerPickerModal";
import { useStore } from "../stores";
import { sendCompetitionInvite } from "../lib/competitionInvite";
import { ensureFullUserDirectory } from "../lib/fetchUserNames";

/**
 * @param {object} props
 * @param {"invite_to_ladder" | "invite_to_tournament"} props.inviteQuery
 * @param {Record<string, string>} props.invitePars
 * @param {string} props.metaGame
 * @param {string[]} [props.variants]
 * @param {boolean} [props.disabled]
 * @param {string} [props.className]
 */
function CompetitionInviteButton({
  inviteQuery,
  invitePars,
  metaGame,
  variants = [],
  disabled = false,
  className = "button apButton is-small",
}) {
  const { t } = useTranslation();
  const globalMe = useStore((state) => state.globalMe);
  const allUsers = useStore((state) => state.users);
  const highestMap = useStore((state) => state.highestMap);
  const summaryRatingsLoadState = useStore(
    (state) => state.summaryRatingsLoadState,
  );
  const [open, openSetter] = useState(false);
  const [busy, busySetter] = useState(false);
  const [feedback, feedbackSetter] = useState("");

  const users = useMemo(
    () => (Array.isArray(allUsers) ? allUsers.filter((u) => !u.bot) : []),
    [allUsers],
  );

  const ratingsReady = summaryRatingsLoadState !== "pending";

  const handleOpen = () => {
    feedbackSetter("");
    void ensureFullUserDirectory();
    openSetter(true);
  };

  const handleSelect = async ({ id: inviteeId }) => {
    if (!inviteeId || busy) {
      return;
    }
    busySetter(true);
    feedbackSetter("");
    const result = await sendCompetitionInvite(inviteQuery, invitePars, inviteeId);
    busySetter(false);
    if (result.ok) {
      openSetter(false);
      feedbackSetter(t("competitionInvite.sent"));
      return;
    }
    let msg = result.error;
    if (result.nextInviteAt) {
      const when = new Date(result.nextInviteAt);
      msg = `${msg} ${t("competitionInvite.retryAfter", { when: when.toLocaleString() })}`;
    }
    feedbackSetter(msg);
  };

  if (!globalMe?.id) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        className={className}
        disabled={disabled || busy}
        onClick={handleOpen}
      >
        {t("competitionInvite.invitePlayer")}
      </button>
      {feedback ? <p className="help has-text-centered">{feedback}</p> : null}
      <PlayerPickerModal
        show={open}
        value=""
        users={users}
        allUsers={allUsers}
        slotIndex={0}
        selectedOpponentIds={[]}
        metaGame={metaGame}
        selectedVariants={variants}
        playerCount={2}
        highestMap={highestMap}
        ratingsReady={ratingsReady}
        onSelect={handleSelect}
        onClose={() => {
          if (!busy) {
            openSetter(false);
          }
        }}
      />
    </>
  );
}

export default CompetitionInviteButton;