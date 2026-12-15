import { useCallback, useEffect, useMemo } from "react";
import { useStorageState } from "react-use-storage-state";
import { minSeenFromOnlySee } from "../lib/challengeOpponentOptions";
import { ensureFullUserDirectory } from "../lib/fetchUserNames";

/** Persisted only for opponent pickers (challenge modal, arena, etc.). */
export const PLAYER_PICKER_ACTIVITY_STORAGE_KEY =
  "player-picker-opponent-activity";
/** Separate from standing-challenge list match filters on `/challenges`. */
export const PLAYER_PICKER_MATCH_STORAGE_KEY = "player-picker-match-filter";

export function useChallengeOpponentFilters() {
  const [onlySee, setOnlySeeStored] = useStorageState(
    PLAYER_PICKER_ACTIVITY_STORAGE_KEY,
    "month"
  );
  const [matchFilter, setMatchFilter] = useStorageState(
    PLAYER_PICKER_MATCH_STORAGE_KEY,
    "all"
  );

  const setOnlySee = useCallback(
    (value) => {
      setOnlySeeStored(value);
      if (value === "all") {
        void ensureFullUserDirectory();
      }
    },
    [setOnlySeeStored]
  );

  useEffect(() => {
    if (onlySee === "all") {
      void ensureFullUserDirectory();
    }
  }, [onlySee]);

  const minSeen = useMemo(() => minSeenFromOnlySee(onlySee), [onlySee]);

  return {
    onlySee,
    setOnlySee,
    matchFilter,
    setMatchFilter,
    minSeen,
  };
}
