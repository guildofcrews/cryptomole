import { Suspense } from "react";
import { notFound } from "next/navigation";
import Link from "next/link";
import {
  getCategories,
  getCategoryBySlug,
  getCoinsByCategory,
  getApprovedPostsByCategory,
  getCoinSubcategorySlugs,
} from "@/lib/queries";
import { CategoryBrowser } from "@/components/CategoryBrowser";

export const revalidate = 300;
export const dynamicParams = true;

export async function generateStaticParams() {
  const categories = await getCategories();
  return categories.map((category) => ({ slug: category.slug }));
}

interface CategoryPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: CategoryPageProps) {
  const { slug } = await params;
  const category = await getCategoryBySlug(slug);

  if (!category) {
    return { title: "Category Not Found | cryptomole" };
  }

  return {
    title: `${category.name} News | cryptomole`,
    description: category.description || `Latest ${category.name} crypto news from official sources.`,
  };
}

export default async function CategoryPage({ params }: CategoryPageProps) {
  const { slug } = await params;
  const category = await getCategoryBySlug(slug);

  if (!category) {
    notFound();
  }

  const [posts, coinsList, coinSubcategorySlugs] = await Promise.all([
    getApprovedPostsByCategory(slug, 50),
    getCoinsByCategory(slug),
    getCoinSubcategorySlugs(),
  ]);

  return (
    <div className="max-w-4xl mx-auto px-4 py-6 sm:py-8">
      <Link
        href="/"
        className="inline-flex items-center gap-1 text-sm text-ui-muted hover:text-white mb-6 transition-colors group"
      >
        <svg
          className="w-4 h-4 transition-transform group-hover:-translate-x-0.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          viewBox="0 0 24 24"
        >
          <path d="m15 18-6-6 6-6" />
        </svg>
        Back to feed
      </Link>

      <header className="mb-6">
        <h1 className="text-2xl sm:text-3xl font-semibold gradient-text mb-2">
          {category.name}
        </h1>
        {category.description && (
          <p className="text-ui-muted">{category.description}</p>
        )}
      </header>

      <Suspense
        fallback={
          <div className="card p-8 text-center">
            <div className="spinner mx-auto mb-3" />
            <p className="text-ui-muted text-sm">Loading posts...</p>
          </div>
        }
      >
        <CategoryBrowser
          categorySlug={slug}
          subcategories={category.subcategories.map((sub) => ({
            slug: sub.slug,
            name: sub.name,
          }))}
          posts={posts}
          coins={coinsList}
          coinSubcategorySlugs={coinSubcategorySlugs}
        />
      </Suspense>
    </div>
  );
}
