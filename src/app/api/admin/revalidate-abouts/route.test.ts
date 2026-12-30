import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { handleRevalidateAbouts } from "./route";

const CRON_SECRET = "cron-test-secret";

describe("POST /api/admin/revalidate-abouts", () => {
  it("returns 401 without the CRON_SECRET bearer", async () => {
    const missing = await handleRevalidateAbouts(
      new Request("https://cryptomole.ai/api/admin/revalidate-abouts", { method: "POST" }),
      { cronSecret: CRON_SECRET },
    );
    assert.equal(missing.status, 401);

    const wrong = await handleRevalidateAbouts(
      new Request("https://cryptomole.ai/api/admin/revalidate-abouts", {
        method: "POST",
        headers: { authorization: "Bearer nope" },
      }),
      { cronSecret: CRON_SECRET },
    );
    assert.equal(wrong.status, 401);

    const unset = await handleRevalidateAbouts(
      new Request("https://cryptomole.ai/api/admin/revalidate-abouts", {
        method: "POST",
        headers: { authorization: `Bearer ${CRON_SECRET}` },
      }),
      { cronSecret: "" },
    );
    assert.equal(unset.status, 401);
  });

  it("revalidates abouts when the bearer matches", async () => {
    let called = 0;
    const response = await handleRevalidateAbouts(
      new Request("https://cryptomole.ai/api/admin/revalidate-abouts", {
        method: "POST",
        headers: { authorization: `Bearer ${CRON_SECRET}` },
      }),
      {
        cronSecret: CRON_SECRET,
        revalidateAbouts: () => {
          called += 1;
        },
      },
    );
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true });
    assert.equal(called, 1);
  });
});
