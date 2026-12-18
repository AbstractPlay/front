import { ARENA_TABLE_LOBBY_STATES } from "./arenaTableActivity.js";

/**
 * Lobby tab prefix key for a seated viewer, or "" when the base title alone is enough.
 * @returns {'' | 'joined' | 'ready' | 'alert' | 'starting'}
 */
export function arenaTableTabTitlePrefix(table, viewerUserId) {
  if (!table || !viewerUserId || !table.viewer?.seated) {
    return "";
  }
  if (!ARENA_TABLE_LOBBY_STATES.has(table.state)) {
    return "";
  }

  const seats = table.seats ?? [];
  const opponents = seats.filter((s) => s.userId && s.userId !== viewerUserId);
  if (opponents.length === 0) {
    return "";
  }

  const swapBy = table.swapProposalUserId;
  if (swapBy && swapBy !== viewerUserId) {
    return "alert";
  }

  if (table.state === "launching") {
    return "starting";
  }

  const opponent = opponents[0];
  if (opponent.ready) {
    return "ready";
  }

  return "joined";
}

export function formatArenaTableDocumentTitle({
  table,
  viewerUserId,
  baseTitle,
  t,
}) {
  const prefixKey = arenaTableTabTitlePrefix(table, viewerUserId);
  if (!prefixKey) {
    return baseTitle;
  }
  const prefix = t(`Arena.tableTitlePrefix.${prefixKey}`);
  return `${prefix} ${baseTitle}`;
}