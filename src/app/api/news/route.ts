import { db } from "@/lib/db";
import { requireUser, ApiError } from "@/lib/api";
import { ok, route } from "@/lib/api";

/** News — magazine feed. */
export const GET = route(async (req: Request) => {
  await requireUser();
  const url = new URL(req.url);
  const category = url.searchParams.get("category");
  const articles = await db.newsArticle.findMany({
    where: category ? { category } : {},
    orderBy: [{ featured: "desc" }, { publishedAt: "desc" }],
  });
  const categories = [...new Set((await db.newsArticle.findMany({ select: { category: true } })).map((a) => a.category))];
  return ok({ articles, categories });
});
