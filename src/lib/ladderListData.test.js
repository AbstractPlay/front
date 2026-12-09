import { describe, expect, it } from "vitest";
import {
  dashboardLaddersToRows,
  partitionDashboardLadderRows,
} from "./ladderListData";

describe("partitionDashboardLadderRows", () => {
  it("splits active from forming and suspended", () => {
    const rows = dashboardLaddersToRows([
      { ladderId: "a", displayName: "A", metaGame: "chess", ladderStatus: "active" },
      { ladderId: "b", displayName: "B", metaGame: "go", ladderStatus: "forming" },
      { ladderId: "c", displayName: "C", metaGame: "go", ladderStatus: "suspended" },
    ]);
    const { active, inactive } = partitionDashboardLadderRows(rows);
    expect(active.map((r) => r.ladderId)).toEqual(["a"]);
    expect(inactive.map((r) => r.ladderId)).toEqual(["b", "c"]);
  });

  it("treats missing ladderStatus as active", () => {
    const rows = dashboardLaddersToRows([
      { ladderId: "a", displayName: "A", metaGame: "chess" },
    ]);
    const { active, inactive } = partitionDashboardLadderRows(rows);
    expect(active).toHaveLength(1);
    expect(inactive).toHaveLength(0);
  });
});