import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { GET, POST } from "./route";

describe("/api/track", () => {
  it("returns 204 for POST without writing analytics rows", async () => {
    const response = await POST();
    assert.equal(response.status, 204);
    assert.equal(await response.text(), "");
  });

  it("returns 204 for GET so leftover probes stay cheap", async () => {
    const response = await GET();
    assert.equal(response.status, 204);
  });

  it("does not import the database or page_views table", () => {
    const source = readFileSync(join(process.cwd(), "src/app/api/track/route.ts"), "utf8");
    assert.doesNotMatch(source, /@\/db/);
    assert.doesNotMatch(source, /pageViews/);
    assert.doesNotMatch(source, /insert\(/);
    assert.match(source, /status: 204/);
  });
});
