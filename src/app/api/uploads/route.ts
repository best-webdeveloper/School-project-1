import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { db } from "@/lib/db";
import { requireUser, ApiError, ok, route } from "@/lib/api";

/**
 * POST /api/uploads — multipart FormData (field `file`).
 * Saves to uploads/ at the project root and returns FileAsset metadata.
 * Max 15 MB. Must be parsed with request.formData(), never JSON.
 */
const MAX_BYTES = 15 * 1024 * 1024;
const UPLOAD_DIR = path.join(process.cwd(), "uploads");

export const POST = route(async (req: Request) => {
  const user = await requireUser();

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw new ApiError(400, "Expected multipart form data");
  }
  const file = form.get("file");
  if (!(file instanceof File)) throw new ApiError(400, "No file provided (field must be named `file`)");
  if (file.size === 0) throw new ApiError(400, "The file is empty");
  if (file.size > MAX_BYTES) throw new ApiError(413, "Files must be 15 MB or smaller");

  // sanitize: keep a readable name, strip path separators & control chars
  const safeName = (file.name || "file")
    .replace(/[/\\]/g, "_")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .slice(0, 180) || "file";

  const bytes = Buffer.from(await file.arrayBuffer());
  const ext = path.extname(safeName).slice(0, 12); // includes the dot

  await mkdir(UPLOAD_DIR, { recursive: true });

  // create the row first so the cuid id names the file on disk
  const asset = await db.fileAsset.create({
    data: {
      name: safeName,
      mime: file.type || "application/octet-stream",
      size: bytes.length,
      path: "", // filled below — the row id defines the filename
      uploadedById: user.id,
    },
  });
  const relPath = path.join("uploads", `${asset.id}${ext}`);
  const absPath = path.join(process.cwd(), relPath);
  await writeFile(absPath, bytes);
  await db.fileAsset.update({ where: { id: asset.id }, data: { path: relPath } });

  return ok({ id: asset.id, name: safeName, mime: asset.mime, size: bytes.length });
});
