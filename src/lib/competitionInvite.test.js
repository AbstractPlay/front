import assert from "node:assert/strict";
import { test } from "vitest";

test("parseAuthResponse surfaces invite limit fields from envelope", async () => {
  const { parseAuthResponse } = await import("./parseAuthResponse.js");
  const res = new Response(
    JSON.stringify({
      statusCode: 409,
      body: JSON.stringify({
        message: "Too soon",
        inviteLimitCode: "h1_daily_target",
        nextInviteAt: 1_700_000_000_000,
      }),
    }),
    { status: 200 }
  );
  const parsed = await parseAuthResponse(res);
  assert.equal(parsed.ok, false);
  assert.equal(parsed.inviteLimitCode, "h1_daily_target");
  assert.equal(parsed.nextInviteAt, 1_700_000_000_000);
});