import { describe, expect, it } from "vitest";
import { arenaTableTabTitlePrefix } from "./arenaTableTabTitle.js";

describe("arenaTableTabTitle", () => {
  const table = (seats, state = "open", extras = {}) => ({
    tableId: "t1",
    metaGame: "abande",
    state,
    viewer: { seated: true },
    seats: seats.map((s, seatIndex) => ({ seatIndex, ready: false, ...s })),
    ...extras,
  });

  it("returns no prefix when alone or not seated", () => {
    expect(
      arenaTableTabTitlePrefix(
        table([{ userId: "me" }, { userId: "" }]),
        "me",
      ),
    ).toBe("");
    expect(
      arenaTableTabTitlePrefix(
        table([{ userId: "me" }, { userId: "" }], "open", {
          viewer: { seated: false },
        }),
        "me",
      ),
    ).toBe("");
    expect(arenaTableTabTitlePrefix(null, "me")).toBe("");
  });

  it("signals opponent join and ready", () => {
    expect(
      arenaTableTabTitlePrefix(
        table([
          { userId: "me", ready: false },
          { userId: "them", ready: false },
        ]),
        "me",
      ),
    ).toBe("joined");

    expect(
      arenaTableTabTitlePrefix(
        table([
          { userId: "me", ready: true },
          { userId: "them", ready: true },
        ]),
        "me",
      ),
    ).toBe("ready");

    expect(
      arenaTableTabTitlePrefix(
        table([
          { userId: "me", ready: false },
          { userId: "them", ready: true },
        ]),
        "me",
      ),
    ).toBe("ready");
  });

  it("prioritizes swap offer and launching state", () => {
    expect(
      arenaTableTabTitlePrefix(
        table(
          [
            { userId: "me", ready: false },
            { userId: "them", ready: false },
          ],
          "seated",
          { swapProposalUserId: "them" },
        ),
        "me",
      ),
    ).toBe("alert");

    expect(
      arenaTableTabTitlePrefix(
        table(
          [
            { userId: "me", ready: true },
            { userId: "them", ready: true },
          ],
          "launching",
        ),
        "me",
      ),
    ).toBe("starting");
  });

  it("ignores lobby prefixes once the game is playing", () => {
    expect(
      arenaTableTabTitlePrefix(
        table(
          [
            { userId: "me", ready: true },
            { userId: "them", ready: true },
          ],
          "playing",
        ),
        "me",
      ),
    ).toBe("");
  });
});