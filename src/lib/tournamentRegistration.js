/** @param {{ waiting?: boolean; dateCreated?: number; datePreviousEnded?: number }} tournament */
export function computeTournamentStartDateMs(tournament) {
  const oneWeek = 1000 * 60 * 60 * 24 * 7;
  const twoWeeks = oneWeek * 2;
  if (tournament?.waiting === true) {
    return -1;
  }
  let date1 = (tournament?.dateCreated ?? 0) + twoWeeks;
  const date2 =
    tournament?.datePreviousEnded !== undefined
      ? tournament.datePreviousEnded + oneWeek
      : undefined;
  if (date2 && date2 > date1) {
    date1 = date2;
  }
  return date1;
}

/**
 * @param {{ waiting?: boolean; dateCreated?: number; datePreviousEnded?: number }} tournament
 * @param {(key: string) => string} t — i18next `t`
 */
export function formatTournamentStartDate(tournament, t) {
  const date1 = computeTournamentStartDateMs(tournament);
  if (date1 < 0) {
    return t("Tournament.StartsWhen4");
  }
  if (date1 > 3000000000000) {
    return t("Tournament.StartsWhenPreviousDone");
  }
  return new Date(date1).toLocaleDateString();
}

/** @param {{ started?: boolean; dateEnded?: number } | null | undefined} tournament */
export function isOpenForRegistration(tournament) {
  return (
    tournament !== null &&
    tournament !== undefined &&
    tournament.started !== true &&
    tournament.dateEnded === undefined
  );
}