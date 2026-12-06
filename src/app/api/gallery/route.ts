import { db } from "@/lib/db";
import { requireUser } from "@/lib/api";
import { ok, route } from "@/lib/api";

export const GET = route(async (req: Request) => {
  await requireUser();
  const url = new URL(req.url);
  const category = url.searchParams.get("category");
  const albums = await db.galleryAlbum.findMany({
    where: category ? { category } : {},
    orderBy: [{ featured: "desc" }, { eventDate: "desc" }],
  });
  const categories = [...new Set((await db.galleryAlbum.findMany({ select: { category: true } })).map((a) => a.category))];
  return ok({
    albums: albums.map((a) => ({ ...a, photos: JSON.parse(a.photos) as string[] })),
    categories,
  });
});
