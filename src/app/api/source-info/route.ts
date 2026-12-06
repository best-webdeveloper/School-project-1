import { NextResponse } from "next/server";
import { stat } from "node:fs/promises";
import path from "node:path";

/**
 * GET /api/source-info — public metadata for the downloadable source package.
 * Returns whether the zip exists, its byte size and the snapshot timestamp,
 * so the UI can render "18.4 MB · snapshotted Jan 7" without hardcoding.
 */
export const dynamic = "force-dynamic";

const PACKAGE_FILE = "comboni-school-os-src.zip";

export async function GET() {
  const file = path.join(process.cwd(), "public", "downloads", PACKAGE_FILE);
  try {
    const s = await stat(file);
    return NextResponse.json({
      available: true,
      sizeBytes: s.size,
      generatedAt: s.mtime.toISOString(),
      downloadUrl: `/downloads/${PACKAGE_FILE}`,
      version: "1.0.0",
    });
  } catch {
    return NextResponse.json({
      available: false,
      sizeBytes: 0,
      generatedAt: null,
      downloadUrl: `/downloads/${PACKAGE_FILE}`,
      version: "1.0.0",
    });
  }
}
