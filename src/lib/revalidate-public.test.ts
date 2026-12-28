import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { publicContentPaths } from "./public-content-paths";

describe("publicContentPaths", () => {
  it("revalidates listing pages, feeds, and dynamic public routes", () => {
    const paths = publicContentPaths().map((entry) => entry.path);
    for (const path of [
      "/",
      "/coins",
      "/sources",
      "/feed.xml",
      "/atom.xml",
      "/sitemap.xml",
      "/coin/[slug]",
      "/post/[id]",
      "/category/[slug]",
    ]) {
      assert.ok(paths.includes(path), `missing ${path}`);
    }
  });

  it("also revalidates the specific post and coin pages when ids are known", () => {
    const entries = publicContentPaths({
      postId: "post-1",
      coinSlugs: ["render", "near"],
    });
    const paths = entries.map((entry) => entry.path);
    assert.ok(paths.includes("/post/post-1"));
    assert.ok(paths.includes("/coin/render"));
    assert.ok(paths.includes("/coin/near"));
    assert.equal(
      entries.find((entry) => entry.path === "/coin/[slug]")?.type,
      "page",
    );
  });
});
