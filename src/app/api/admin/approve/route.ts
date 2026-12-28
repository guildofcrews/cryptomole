import { NextRequest, NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { posts, coins, postCoins } from "@/db/schema";
import { eq } from "drizzle-orm";
import { revalidatePublicContent } from "@/lib/revalidate-public";

type ApiKeyValidation = 
  | { valid: true }
  | { valid: false; error: string; status: 401 | 503 };

function validateApiKey(request: NextRequest): ApiKeyValidation {
  const apiKey = process.env.INGEST_API_KEY;
  
  if (!apiKey) {
    return {
      valid: false,
      error: "Admin API not configured. Set INGEST_API_KEY environment variable.",
      status: 503,
    };
  }
  
  const authHeader = request.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return {
      valid: false,
      error: "Unauthorized. Provide a valid Bearer token.",
      status: 401,
    };
  }
  
  const token = authHeader.slice(7);
  if (token !== apiKey) {
    return {
      valid: false,
      error: "Unauthorized. Invalid API key.",
      status: 401,
    };
  }
  
  return { valid: true };
}

export async function POST(request: NextRequest) {
  const validation = validateApiKey(request);
  if (!validation.valid) {
    return NextResponse.json(
      { error: validation.error },
      { status: validation.status }
    );
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    return NextResponse.json(
      { error: "Database not configured" },
      { status: 500 }
    );
  }

  try {
    const body = await request.json();
    const { postId, action } = body;

    if (!postId) {
      return NextResponse.json(
        { error: "Missing required field: postId" },
        { status: 400 }
      );
    }

    if (!action || !["approve", "reject"].includes(action)) {
      return NextResponse.json(
        { error: "Invalid action. Must be 'approve' or 'reject'" },
        { status: 400 }
      );
    }

    const sql = neon(connectionString);
    const db = drizzle(sql);

    const existingPosts = await db
      .select()
      .from(posts)
      .where(eq(posts.id, postId));
    const existingPost = existingPosts[0];

    if (!existingPost) {
      return NextResponse.json(
        { error: `Post with id '${postId}' not found` },
        { status: 404 }
      );
    }

    const newStatus = action === "approve" ? "approved" : "rejected";

    const updatedPosts = await db
      .update(posts)
      .set({
        status: newStatus,
        updatedAt: new Date(),
      })
      .where(eq(posts.id, postId))
      .returning();

    const updatedPost = updatedPosts[0];

    const primaryCoin = await db
      .select({ slug: coins.slug })
      .from(coins)
      .where(eq(coins.id, existingPost.coinId));
    const linkedCoins = await db
      .select({ slug: coins.slug })
      .from(postCoins)
      .innerJoin(coins, eq(postCoins.coinId, coins.id))
      .where(eq(postCoins.postId, postId));

    revalidatePublicContent({
      postId,
      coinSlugs: [
        ...new Set(
          [primaryCoin[0]?.slug, ...linkedCoins.map((coin) => coin.slug)].filter(
            (slug): slug is string => Boolean(slug),
          ),
        ),
      ],
    });

    return NextResponse.json({
      success: true,
      message: `Post ${action}d successfully`,
      post: {
        id: updatedPost.id,
        title: updatedPost.title,
        status: updatedPost.status,
      },
    });
  } catch (error) {
    console.error("Error updating post status:", error);
    return NextResponse.json(
      { error: "Failed to update post status" },
      { status: 500 }
    );
  }
}
