import { describe, expect, it } from "vitest";
import {
  computeTournamentStartDateMs,
  formatTournamentStartDate,
  isOpenForRegistration,
} from "./tournamentRegistration.js";

const t = (key) => key;

describe("tournamentRegistration", () => {
  it("isOpenForRegistration is true before start", () => {
    expect(isOpenForRegistration({ started: false })).toBe(true);
    expect(isOpenForRegistration({ started: true })).toBe(false);
    expect(isOpenForRegistration({ dateEnded: 1 })).toBe(false);
  });

  it("computeTournamentStartDateMs respects waiting and previous end", () => {
    const created = 1_000_000;
    const oneWeek = 7 * 24 * 60 * 60 * 1000;
    expect(computeTournamentStartDateMs({ waiting: true })).toBe(-1);
    expect(
      computeTournamentStartDateMs({
        dateCreated: created,
        datePreviousEnded: created + 10 * oneWeek,
      })
    ).toBe(created + 11 * oneWeek);
  });

  it("formatTournamentStartDate maps sentinel values", () => {
    expect(formatTournamentStartDate({ waiting: true }, t)).toBe(
      "Tournament.StartsWhen4"
    );
  });
});