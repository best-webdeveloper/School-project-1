import { readFile, stat } from "fs/promises";
import path from "path";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireUser, ApiError, route } from "@/lib/api";

/**
 * GET /api/files/[id] — auth-required byte stream of an uploaded FileAsset.
 * Images render inline, everything else downloads as an attachment.
 */

const MIME_EXTENSIONS: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/gif": ".gif",
  "image/webp": ".webp",
  "image/svg+xml": ".svg",
  "application/pdf": ".pdf",
};

export const GET = route<{ params: Promise<{ id: string }> }>(async (_req, ctx) => {
  await requireUser();
  const { id } = await ctx.params;

  const asset = await db.fileAsset.findUnique({ where: { id } });
  if (!asset || !asset.path) throw new ApiError(404, "File not found");

  const absPath = path.join(process.cwd(), asset.path);
  try {
    const info = await stat(absPath);
    if (!info.isFile()) throw new Error("not a file");
  } catch {
    throw new ApiError(404, "File bytes are missing");
  }
  const buffer = await readFile(absPath);

  const inline = asset.mime.startsWith("image/");
  // make the browser suggest the right extension when downloading
  const fallbackExt = MIME_EXTENSIONS[asset.mime] ?? path.extname(asset.name) ?? "";
  const dispositionName = encodeURIComponent(asset.name.includes(".")
    ? asset.name
    : asset.name + fallbackExt);

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": asset.mime,
      "Content-Length": String(buffer.length),
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${dispositionName}`,
      "Cache-Control": "private, max-age=86400",
    },
  });
});
