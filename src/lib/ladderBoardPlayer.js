import { lookupDirectoryName } from "../components/Bots/botUtils";

/** Prefer live directory name; fall back to API `displayName` or userid. */
export function ladderBoardPlayerName(row, users) {
  const id = row?.userid;
  if (!id) {
    return "";
  }
  const fromApi =
    typeof row.displayName === "string" ? row.displayName.trim() : "";
  return lookupDirectoryName(users, id) ?? (fromApi !== "" ? fromApi : id);
}