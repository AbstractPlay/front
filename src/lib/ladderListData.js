import { getGameDisplayName } from "./gameOptions";
import { formatVariantsJoined } from "./expandVariants";

/**
 * Map `me_dashboard.ladderMemberships` items to dashboard table rows.
 */
export function dashboardLaddersToRows(memberships) {
  if (!Array.isArray(memberships)) {
    return [];
  }
  return memberships.map((m) => {
    const ladderStatus = m.ladderStatus ?? "active";
    const activeCount = m.activeLadderGameCount ?? 0;
    return {
      ladderId: m.ladderId,
      displayName: m.displayName,
      realMeta: m.metaGame,
      metaGame: getGameDisplayName(m.metaGame, "Unknown"),
      variantUids: [...(m.variants ?? [])],
      variants: formatVariantsJoined(m.metaGame, m.variants),
      rank: m.rank,
      activeLadderGameCount: activeCount,
      ladderStatus,
    };
  });
}

/** Split dashboard ladder rows: active ladders first, forming/suspended second. */
export function partitionDashboardLadderRows(rows) {
  if (!Array.isArray(rows) || rows.length === 0) {
    return { active: [], inactive: [] };
  }
  const active = [];
  const inactive = [];
  for (const row of rows) {
    if (row.ladderStatus === "active") {
      active.push(row);
    } else {
      inactive.push(row);
    }
  }
  return { active, inactive };
}