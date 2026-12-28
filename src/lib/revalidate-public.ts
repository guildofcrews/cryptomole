import { revalidatePath } from "next/cache";
import {
  publicContentPaths,
  type PublicContentRef,
} from "@/lib/public-content-paths";

export type { PublicContentRef, PublicRevalidateTarget } from "@/lib/public-content-paths";
export { publicContentPaths } from "@/lib/public-content-paths";

export function revalidatePublicContent(ref: PublicContentRef = {}) {
  try {
    for (const entry of publicContentPaths(ref)) {
      if (entry.type) {
        revalidatePath(entry.path, entry.type);
      } else {
        revalidatePath(entry.path);
      }
    }
  } catch (error) {
    console.error("Failed to revalidate public content:", error);
  }
}
