/** True when API `get_ladder` / dashboard payload is OGS ordered-rank mode (not point-delta). */
export function isOgsLadderMatchmaking(matchmaking) {
  return matchmaking?.rankMode === "ogs";
}

export function isOgsLadderMembership(membership) {
  return membership?.rankMode === "ogs";
}