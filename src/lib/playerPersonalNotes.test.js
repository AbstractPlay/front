import { describe, expect, it } from "vitest";
import {
  hasPlayerNote,
  utf8ByteLength,
  PLAYER_NOTE_MAX_BYTES,
} from "./playerPersonalNotes";

describe("hasPlayerNote", () => {
  it("returns false when logged out", () => {
    expect(hasPlayerNote(null, "p1")).toBe(false);
  });

  it("returns true when subject id is listed", () => {
    expect(
      hasPlayerNote({ playerNoteSubjects: ["a", "b"] }, "b")
    ).toBe(true);
  });

  it("returns false when subject id is missing", () => {
    expect(
      hasPlayerNote({ playerNoteSubjects: ["a"] }, "b")
    ).toBe(false);
  });
});

describe("utf8ByteLength", () => {
  it("counts UTF-8 bytes", () => {
    expect(utf8ByteLength("a")).toBe(1);
    expect(utf8ByteLength("é")).toBe(2);
    expect(utf8ByteLength("a".repeat(PLAYER_NOTE_MAX_BYTES))).toBe(
      PLAYER_NOTE_MAX_BYTES
    );
  });
});