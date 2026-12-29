import {
  db,
  coins,
  posts,
  categories,
  subcategories,
  coinCategories,
  coinSubcategories,
  type Coin,
  type Post,
  type Category,
  type Subcategory,
} from "@/db";
import { desc, eq, and, inArray, sql, isNotNull, gte, notInArray } from "drizzle-orm";

export type PostWithCoin = Post & { coin: Coin };

export type CategoryWithSubcategories = Category & {
  subcategories: Subcategory[];
};

export type CoinWithCategories = Coin & {
  categories: Category[];
  subcategories: Subcategory[];
};

export async function getCoins(): Promise<Coin[]> {
  try {
    return await db.select().from(coins).orderBy(coins.name);
  } catch (error) {
    console.error("Failed to fetch coins:", error);
    return [];
  }
}

export async function getCoinBySlug(slug: string): Promise<CoinWithCategories | null> {
  try {
    const results = await db.select().from(coins).where(eq(coins.slug, slug));
    const coin = results[0];
    if (!coin) return null;

    const catLinks = await db
      .select({ category: categories })
      .from(coinCategories)
      .innerJoin(categories, eq(coinCategories.categoryId, categories.id))
      .where(eq(coinCategories.coinId, coin.id));

    const subLinks = await db
      .select({ subcategory: subcategories })
      .from(coinSubcategories)
      .innerJoin(subcategories, eq(coinSubcategories.subcategoryId, subcategories.id))
      .where(eq(coinSubcategories.coinId, coin.id));

    return {
      ...coin,
      categories: catLinks.map((l) => l.category),
      subcategories: subLinks.map((l) => l.subcategory),
    };
  } catch (error) {
    console.error(`Failed to fetch coin with slug "${slug}":`, error);
    return null;
  }
}

export async function getCategories(): Promise<CategoryWithSubcategories[]> {
  try {
    const cats = await db.select().from(categories).orderBy(categories.name);
    const subs = await db.select().from(subcategories);

    return cats.map((cat) => ({
      ...cat,
      subcategories: subs.filter((s) => s.categoryId === cat.id),
    }));
  } catch (error) {
    console.error("Failed to fetch categories:", error);
    return [];
  }
}

export async function getCategoryBySlug(slug: string): Promise<CategoryWithSubcategories | null> {
  try {
    const results = await db.select().from(categories).where(eq(categories.slug, slug));
    const category = results[0];
    if (!category) return null;

    const subs = await db
      .select()
      .from(subcategories)
      .where(eq(subcategories.categoryId, category.id));

    return { ...category, subcategories: subs };
  } catch (error) {
    console.error(`Failed to fetch category with slug "${slug}":`, error);
    return null;
  }
}

export async function getSubcategoryBySlug(slug: string): Promise<Subcategory | null> {
  try {
    const results = await db.select().from(subcategories).where(eq(subcategories.slug, slug));
    return results[0] ?? null;
  } catch (error) {
    console.error(`Failed to fetch subcategory with slug "${slug}":`, error);
    return null;
  }
}

export async function getCoinsByCategory(categorySlug: string): Promise<Coin[]> {
  try {
    const cat = await db.select().from(categories).where(eq(categories.slug, categorySlug));
    if (!cat[0]) return [];

    const links = await db
      .select({ coinId: coinCategories.coinId })
      .from(coinCategories)
      .where(eq(coinCategories.categoryId, cat[0].id));

    if (links.length === 0) return [];

    const coinIds = links.map((l) => l.coinId);
    return await db
      .select()
      .from(coins)
      .where(inArray(coins.id, coinIds))
      .orderBy(coins.name);
  } catch (error) {
    console.error(`Failed to fetch coins for category "${categorySlug}":`, error);
    return [];
  }
}

export async function getCoinCategorySlugs(): Promise<Record<string, string[]>> {
  try {
    const rows = await db
      .select({
        coinSlug: coins.slug,
        categorySlug: categories.slug,
      })
      .from(coinCategories)
      .innerJoin(coins, eq(coinCategories.coinId, coins.id))
      .innerJoin(categories, eq(coinCategories.categoryId, categories.id));

    const map: Record<string, string[]> = {};
    for (const row of rows) {
      const list = map[row.coinSlug] ?? [];
      list.push(row.categorySlug);
      map[row.coinSlug] = list;
    }
    return map;
  } catch (error) {
    console.error("Failed to fetch coin category slugs:", error);
    return {};
  }
}

export async function getCoinSubcategorySlugs(): Promise<Record<string, string[]>> {
  try {
    const rows = await db
      .select({
        coinSlug: coins.slug,
        subcategorySlug: subcategories.slug,
      })
      .from(coinSubcategories)
      .innerJoin(coins, eq(coinSubcategories.coinId, coins.id))
      .innerJoin(subcategories, eq(coinSubcategories.subcategoryId, subcategories.id));

    const map: Record<string, string[]> = {};
    for (const row of rows) {
      const list = map[row.coinSlug] ?? [];
      list.push(row.subcategorySlug);
      map[row.coinSlug] = list;
    }
    return map;
  } catch (error) {
    console.error("Failed to fetch coin subcategory slugs:", error);
    return {};
  }
}

export async function getCoinsBySubcategory(subcategorySlug: string): Promise<Coin[]> {
  try {
    const sub = await db.select().from(subcategories).where(eq(subcategories.slug, subcategorySlug));
    if (!sub[0]) return [];

    const links = await db
      .select({ coinId: coinSubcategories.coinId })
      .from(coinSubcategories)
      .where(eq(coinSubcategories.subcategoryId, sub[0].id));

    if (links.length === 0) return [];

    const coinIds = links.map((l) => l.coinId);
    return await db
      .select()
      .from(coins)
      .where(inArray(coins.id, coinIds))
      .orderBy(coins.name);
  } catch (error) {
    console.error(`Failed to fetch coins for subcategory "${subcategorySlug}":`, error);
    return [];
  }
}

export async function getApprovedPosts(limit = 50): Promise<PostWithCoin[]> {
  try {
    const results = await db
      .select({
        id: posts.id,
        coinId: posts.coinId,
        title: posts.title,
        summary: posts.summary,
        body: posts.body,
        sourceType: posts.sourceType,
        sourceUrl: posts.sourceUrl,
        publishedAt: posts.publishedAt,
        status: posts.status,
        topics: posts.topics,
        createdAt: posts.createdAt,
        updatedAt: posts.updatedAt,
        coin: coins,
      })
      .from(posts)
      .innerJoin(coins, eq(posts.coinId, coins.id))
      .where(eq(posts.status, "approved"))
      .orderBy(desc(posts.publishedAt))
      .limit(limit);

    return results.map((r) => ({
      id: r.id,
      coinId: r.coinId,
      title: r.title,
      summary: r.summary,
      body: r.body,
      sourceType: r.sourceType,
      sourceUrl: r.sourceUrl,
      publishedAt: r.publishedAt,
      status: r.status,
      topics: r.topics,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      coin: r.coin,
    }));
  } catch (error) {
    console.error("Failed to fetch approved posts:", error);
    return [];
  }
}

export async function getApprovedPostsByCategory(
  categorySlug: string,
  limit = 50
): Promise<PostWithCoin[]> {
  try {
    const cat = await db.select().from(categories).where(eq(categories.slug, categorySlug));
    if (!cat[0]) return [];

    const links = await db
      .select({ coinId: coinCategories.coinId })
      .from(coinCategories)
      .where(eq(coinCategories.categoryId, cat[0].id));

    if (links.length === 0) return [];

    const coinIds = links.map((l) => l.coinId);

    const results = await db
      .select({
        id: posts.id,
        coinId: posts.coinId,
        title: posts.title,
        summary: posts.summary,
        body: posts.body,
        sourceType: posts.sourceType,
        sourceUrl: posts.sourceUrl,
        publishedAt: posts.publishedAt,
        status: posts.status,
        topics: posts.topics,
        createdAt: posts.createdAt,
        updatedAt: posts.updatedAt,
        coin: coins,
      })
      .from(posts)
      .innerJoin(coins, eq(posts.coinId, coins.id))
      .where(and(eq(posts.status, "approved"), inArray(posts.coinId, coinIds)))
      .orderBy(desc(posts.publishedAt))
      .limit(limit);

    return results.map((r) => ({
      id: r.id,
      coinId: r.coinId,
      title: r.title,
      summary: r.summary,
      body: r.body,
      sourceType: r.sourceType,
      sourceUrl: r.sourceUrl,
      publishedAt: r.publishedAt,
      status: r.status,
      topics: r.topics,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      coin: r.coin,
    }));
  } catch (error) {
    console.error(`Failed to fetch posts for category "${categorySlug}":`, error);
    return [];
  }
}

export async function getApprovedPostsBySubcategory(
  subcategorySlug: string,
  limit = 50
): Promise<PostWithCoin[]> {
  try {
    const sub = await db.select().from(subcategories).where(eq(subcategories.slug, subcategorySlug));
    if (!sub[0]) return [];

    const links = await db
      .select({ coinId: coinSubcategories.coinId })
      .from(coinSubcategories)
      .where(eq(coinSubcategories.subcategoryId, sub[0].id));

    if (links.length === 0) return [];

    const coinIds = links.map((l) => l.coinId);

    const results = await db
      .select({
        id: posts.id,
        coinId: posts.coinId,
        title: posts.title,
        summary: posts.summary,
        body: posts.body,
        sourceType: posts.sourceType,
        sourceUrl: posts.sourceUrl,
        publishedAt: posts.publishedAt,
        status: posts.status,
        topics: posts.topics,
        createdAt: posts.createdAt,
        updatedAt: posts.updatedAt,
        coin: coins,
      })
      .from(posts)
      .innerJoin(coins, eq(posts.coinId, coins.id))
      .where(and(eq(posts.status, "approved"), inArray(posts.coinId, coinIds)))
      .orderBy(desc(posts.publishedAt))
      .limit(limit);

    return results.map((r) => ({
      id: r.id,
      coinId: r.coinId,
      title: r.title,
      summary: r.summary,
      body: r.body,
      sourceType: r.sourceType,
      sourceUrl: r.sourceUrl,
      publishedAt: r.publishedAt,
      status: r.status,
      topics: r.topics,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      coin: r.coin,
    }));
  } catch (error) {
    console.error(`Failed to fetch posts for subcategory "${subcategorySlug}":`, error);
    return [];
  }
}

export async function getApprovedPostsByCoin(
  coinSlug: string,
  limit = 50
): Promise<PostWithCoin[]> {
  try {
    const results = await db
      .select({
        id: posts.id,
        coinId: posts.coinId,
        title: posts.title,
        summary: posts.summary,
        body: posts.body,
        sourceType: posts.sourceType,
        sourceUrl: posts.sourceUrl,
        publishedAt: posts.publishedAt,
        status: posts.status,
        topics: posts.topics,
        createdAt: posts.createdAt,
        updatedAt: posts.updatedAt,
        coin: coins,
      })
      .from(posts)
      .innerJoin(coins, eq(posts.coinId, coins.id))
      .where(and(eq(posts.status, "approved"), eq(coins.slug, coinSlug)))
      .orderBy(desc(posts.publishedAt))
      .limit(limit);

    return results.map((r) => ({
      id: r.id,
      coinId: r.coinId,
      title: r.title,
      summary: r.summary,
      body: r.body,
      sourceType: r.sourceType,
      sourceUrl: r.sourceUrl,
      publishedAt: r.publishedAt,
      status: r.status,
      topics: r.topics,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      coin: r.coin,
    }));
  } catch (error) {
    console.error(`Failed to fetch posts for coin "${coinSlug}":`, error);
    return [];
  }
}

export async function getPostById(id: string): Promise<PostWithCoin | null> {
  try {
    const results = await db
      .select({
        id: posts.id,
        coinId: posts.coinId,
        title: posts.title,
        summary: posts.summary,
        body: posts.body,
        sourceType: posts.sourceType,
        sourceUrl: posts.sourceUrl,
        publishedAt: posts.publishedAt,
        status: posts.status,
        topics: posts.topics,
        createdAt: posts.createdAt,
        updatedAt: posts.updatedAt,
        coin: coins,
      })
      .from(posts)
      .innerJoin(coins, eq(posts.coinId, coins.id))
      .where(eq(posts.id, id));

    const r = results[0];
    if (!r) return null;

    return {
      id: r.id,
      coinId: r.coinId,
      title: r.title,
      summary: r.summary,
      body: r.body,
      sourceType: r.sourceType,
      sourceUrl: r.sourceUrl,
      publishedAt: r.publishedAt,
      status: r.status,
      topics: r.topics,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      coin: r.coin,
    };
  } catch (error) {
    console.error(`Failed to fetch post with id "${id}":`, error);
    return null;
  }
}

export async function getPendingPosts(): Promise<PostWithCoin[]> {
  try {
    const results = await db
      .select({
        id: posts.id,
        coinId: posts.coinId,
        title: posts.title,
        summary: posts.summary,
        body: posts.body,
        sourceType: posts.sourceType,
        sourceUrl: posts.sourceUrl,
        publishedAt: posts.publishedAt,
        status: posts.status,
        topics: posts.topics,
        createdAt: posts.createdAt,
        updatedAt: posts.updatedAt,
        coin: coins,
      })
      .from(posts)
      .innerJoin(coins, eq(posts.coinId, coins.id))
      .where(eq(posts.status, "draft"))
      .orderBy(desc(posts.createdAt));

    return results.map((r) => ({
      id: r.id,
      coinId: r.coinId,
      title: r.title,
      summary: r.summary,
      body: r.body,
      sourceType: r.sourceType,
      sourceUrl: r.sourceUrl,
      publishedAt: r.publishedAt,
      status: r.status,
      topics: r.topics,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      coin: r.coin,
    }));
  } catch (error) {
    console.error("Failed to fetch pending posts:", error);
    return [];
  }
}

export async function getCoinCount(): Promise<number> {
  try {
    const result = await db.select({ count: sql<number>`count(*)` }).from(coins);
    return Number(result[0]?.count ?? 0);
  } catch (error) {
    console.error("Failed to count coins:", error);
    return 0;
  }
}

export async function getCoinCountsForPosts(
  since?: Date,
): Promise<Record<string, number>> {
  try {
    const results = await db
      .select({
        coinSlug: coins.slug,
        count: sql<number>`count(*)::int`,
      })
      .from(posts)
      .innerJoin(coins, eq(posts.coinId, coins.id))
      .where(
        since
          ? and(eq(posts.status, "approved"), gte(posts.publishedAt, since))
          : eq(posts.status, "approved"),
      )
      .groupBy(coins.slug);

    const counts: Record<string, number> = {};
    for (const r of results) {
      counts[r.coinSlug] = r.count;
    }
    return counts;
  } catch (error) {
    console.error("Failed to count posts by coin:", error);
    return {};
  }
}

export type FeedPost = {
  id: string;
  title: string;
  sourceType: string;
  publishedAt: Date | null;
  coin: { slug: string; name: string; ticker: string };
};

export async function getFeedPosts(options: {
  slugs?: string[];
  sourceType?: string;
  limit?: number;
  offset?: number;
}): Promise<{ posts: FeedPost[]; total: number }> {
  const limit = Math.min(Math.max(options.limit ?? 20, 1), 50);
  const offset = Math.max(options.offset ?? 0, 0);

  try {
    const conditions = [eq(posts.status, "approved")];
    if (options.slugs) {
      if (options.slugs.length === 0) return { posts: [], total: 0 };
      conditions.push(inArray(coins.slug, options.slugs));
    }
    if (options.sourceType && options.sourceType !== "all") {
      const allowed = posts.sourceType.enumValues as readonly string[];
      if (!allowed.includes(options.sourceType)) {
        return { posts: [], total: 0 };
      }
      conditions.push(
        eq(posts.sourceType, options.sourceType as (typeof posts.sourceType.enumValues)[number]),
      );
    }

    const where = and(...conditions);
    const [rows, totalRows] = await Promise.all([
      db
        .select({
          id: posts.id,
          title: posts.title,
          sourceType: posts.sourceType,
          publishedAt: posts.publishedAt,
          coinSlug: coins.slug,
          coinName: coins.name,
          coinTicker: coins.ticker,
        })
        .from(posts)
        .innerJoin(coins, eq(posts.coinId, coins.id))
        .where(where)
        .orderBy(desc(posts.publishedAt))
        .limit(limit)
        .offset(offset),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(posts)
        .innerJoin(coins, eq(posts.coinId, coins.id))
        .where(where),
    ]);

    return {
      posts: rows.map((row) => ({
        id: row.id,
        title: row.title,
        sourceType: row.sourceType,
        publishedAt: row.publishedAt,
        coin: { slug: row.coinSlug, name: row.coinName, ticker: row.coinTicker },
      })),
      total: Number(totalRows[0]?.count ?? 0),
    };
  } catch (error) {
    console.error("Failed to fetch feed posts:", error);
    return { posts: [], total: 0 };
  }
}

export async function countTodayPostsOutsideSlugs(slugs: string[]): Promise<number> {
  try {
    const start = new Date();
    start.setUTCHours(0, 0, 0, 0);
    const conditions = [eq(posts.status, "approved"), gte(posts.publishedAt, start)];
    if (slugs.length > 0) {
      conditions.push(notInArray(coins.slug, slugs));
    }
    const result = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(posts)
      .innerJoin(coins, eq(posts.coinId, coins.id))
      .where(and(...conditions));
    return Number(result[0]?.count ?? 0);
  } catch (error) {
    console.error("Failed to count other-coin stories:", error);
    return 0;
  }
}

export async function getApprovedPostsWithTopics(limit = 50): Promise<PostWithCoin[]> {
  try {
    const results = await db
      .select({
        id: posts.id,
        coinId: posts.coinId,
        title: posts.title,
        summary: posts.summary,
        body: posts.body,
        sourceType: posts.sourceType,
        sourceUrl: posts.sourceUrl,
        publishedAt: posts.publishedAt,
        status: posts.status,
        topics: posts.topics,
        createdAt: posts.createdAt,
        updatedAt: posts.updatedAt,
        coin: coins,
      })
      .from(posts)
      .innerJoin(coins, eq(posts.coinId, coins.id))
      .where(and(
        eq(posts.status, "approved"),
        isNotNull(posts.topics),
        sql`array_length(${posts.topics}, 1) > 0`
      ))
      .orderBy(desc(posts.publishedAt))
      .limit(limit);

    return results.map((r) => ({
      id: r.id,
      coinId: r.coinId,
      title: r.title,
      summary: r.summary,
      body: r.body,
      sourceType: r.sourceType,
      sourceUrl: r.sourceUrl,
      publishedAt: r.publishedAt,
      status: r.status,
      topics: r.topics,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      coin: r.coin,
    }));
  } catch (error) {
    console.error("Failed to fetch posts with topics:", error);
    return [];
  }
}
