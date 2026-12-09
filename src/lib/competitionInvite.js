import { callAuthApi } from "./api";
import { parseAuthResponse } from "./parseAuthResponse";

/**
 * @param {"invite_to_ladder" | "invite_to_tournament"} query
 * @param {Record<string, string>} pars
 * @param {string} inviteeId
 * @returns {Promise<
 *   | { ok: true }
 *   | { ok: false; error: string; inviteLimitCode?: string; nextInviteAt?: number; retryAfterSec?: number }
 * >}
 */
export async function sendCompetitionInvite(query, pars, inviteeId) {
  const res = await callAuthApi(query, { ...pars, inviteeId });
  const parsed = await parseAuthResponse(res);
  if (parsed.ok) {
    return { ok: true };
  }
  return {
    ok: false,
    error: parsed.error ?? "Request failed",
    inviteLimitCode: parsed.inviteLimitCode,
    nextInviteAt: parsed.nextInviteAt,
    retryAfterSec: parsed.retryAfterSec,
  };
}