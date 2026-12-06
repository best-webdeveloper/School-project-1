import { db } from "@/lib/db";
import { requireUser, readJson, ApiError } from "@/lib/api";
import { ok, route } from "@/lib/api";
import { audit } from "@/lib/compute";

/**
 * Album publishing is open to the admin trio always, plus teachers who
 * have been granted canPostGallery by a director (flag on the Teacher row).
 */
async function requirePublisher(): Promise<{ id: string }> {
  const user = await requireUser();
  const admin = user.role === "ACADEMIC_ADMIN" || user.role === "SUPER_ADMIN" || user.role === "DIRECTOR";
  if (admin) return { id: user.id };
  if (user.teacher?.canPostGallery) return { id: user.id };
  throw new ApiError(403, "Gallery posting is not enabled for your account");
}

export const POST = route(async (req: Request) => {
  const user = await requirePublisher();
  const body = await readJson<{ title: string; description: string; category: string; coverPhoto: string; photos: string[]; featured?: boolean; eventDate?: string }>(req);
  if (!body.title?.trim() || !body.photos?.length) throw new ApiError(400, "Title and at least one photo are required");
  const album = await db.galleryAlbum.create({
    data: {
      title: body.title.trim(),
      description: body.description?.trim() ?? "",
      category: body.category ?? "CAMPUS",
      coverPhoto: body.coverPhoto || body.photos[0],
      photos: JSON.stringify(body.photos),
      featured: body.featured ?? false,
      eventDate: body.eventDate ? new Date(`${body.eventDate}T09:00:00Z`) : null,
    },
  });
  await audit(user.id, "GALLERY_ALBUM_CREATE", "GalleryAlbum", album.id, `Created album '${album.title}' with ${body.photos.length} photos`);
  return ok({ album: { ...album, photos: body.photos } });
});
