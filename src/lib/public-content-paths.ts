export type PublicContentRef = {
  postId?: string;
  coinSlugs?: string[];
};

export type PublicRevalidateTarget = {
  path: string;
  type?: "page" | "layout";
};

/** Paths and route patterns that should refresh when public news changes. */
export function publicContentPaths(
  ref: PublicContentRef = {},
): PublicRevalidateTarget[] {
  const entries: PublicRevalidateTarget[] = [
    { path: "/" },
    { path: "/coins" },
    { path: "/sources" },
    { path: "/advertise" },
    { path: "/feed.xml" },
    { path: "/atom.xml" },
    { path: "/sitemap.xml" },
    { path: "/coin/[slug]", type: "page" },
    { path: "/post/[id]", type: "page" },
    { path: "/category/[slug]", type: "page" },
  ];

  if (ref.postId) {
    entries.push({ path: `/post/${ref.postId}` });
  }

  for (const slug of ref.coinSlugs ?? []) {
    if (slug) {
      entries.push({ path: `/coin/${slug}` });
    }
  }

  return entries;
}
