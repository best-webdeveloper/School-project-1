import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { db } from "@/lib/db";

/* ============================================================
   Shared file ingestion for the AI assistants (LUMEN + MENTOR).
   Saves the upload to disk, extracts its text (PDF → pdf-parse,
   Word → mammoth, CSV/TXT → utf8, images → vision OCR, scanned
   PDFs → vision fallback), and returns a typed result.
   ============================================================ */

export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
export const MAX_TEXT_CHARS = 120_000;
const UPLOAD_DIR = path.join(process.cwd(), "uploads");

export type ParsedFile = { kind: "pdf" | "docx" | "text" | "image" | "other"; text: string; note?: string };

async function extractViaVision(buf: Buffer, mime: string): Promise<ParsedFile> {
  const ZAI = (await import("z-ai-web-dev-sdk")).default;
  const zai = await ZAI.create();
  const url = `data:${mime};base64,${buf.toString("base64")}`;
  const content: any[] = [
    { type: "text", text: "Extract ALL text from this school document (roster, marks sheet, table, list). Preserve every row: names, scores, sex, grade/section, guardian, phone. Output plain text only, one row per line. Do not summarize — copy faithfully." },
    mime.startsWith("image/") ? { type: "image_url", image_url: { url } } : { type: "file_url", file_url: { url } },
  ];
  const completion = await zai.chat.completions.createVision({
    messages: [{ role: "user", content }],
    thinking: { type: "disabled" },
  });
  return { kind: mime.startsWith("image/") ? "image" : "pdf", text: (completion.choices?.[0]?.message?.content ?? "").trim() };
}

async function extractPdfText(buf: Buffer): Promise<ParsedFile> {
  try {
    const { PDFParse } = await import("pdf-parse");
    const parser = new PDFParse({ data: new Uint8Array(buf) });
    try {
      const result = await parser.getText();
      const text = (result?.text ?? "").replace(/\n-- \d+ of \d+ --/g, "").trim();
      if (text.length < 40) {
        const vlm = await extractViaVision(buf, "application/pdf").catch(() => null);
        if (vlm && vlm.text.length > text.length) return { kind: "pdf", text: vlm.text, note: "Text layer was empty — read the document visually instead." };
        return { kind: "pdf", text, note: text ? undefined : "This PDF has no extractable text layer (likely a scan). Try uploading an image export or paste the text." };
      }
      return { kind: "pdf", text };
    } finally {
      await parser.destroy().catch(() => {});
    }
  } catch (e) {
    return { kind: "pdf", text: "", note: `PDF parse failed: ${e instanceof Error ? e.message : "unknown error"}` };
  }
}

async function extractDocxText(buf: Buffer): Promise<ParsedFile> {
  try {
    const mammoth: any = await import("mammoth");
    const result = await (mammoth.default ?? mammoth).extractRawText({ buffer: buf });
    return { kind: "docx", text: (result?.value ?? "").trim() };
  } catch (e) {
    return { kind: "docx", text: "", note: `Word parse failed: ${e instanceof Error ? e.message : "unknown error"}` };
  }
}

export async function parseFile(name: string, mime: string, buf: Buffer): Promise<ParsedFile> {
  const ext = path.extname(name).toLowerCase();
  if (mime === "application/pdf" || ext === ".pdf") return extractPdfText(buf);
  if (mime.includes("wordprocessingml") || ext === ".docx") return extractDocxText(buf);
  if (mime.startsWith("image/") || [".png", ".jpg", ".jpeg", ".webp", ".bmp", ".gif"].includes(ext)) {
    return extractViaVision(buf, mime.startsWith("image/") ? mime : "image/png").catch((e) => ({
      kind: "image" as const,
      text: "",
      note: `Vision OCR failed: ${e instanceof Error ? e.message : "unknown error"}`,
    }));
  }
  if (mime.startsWith("text/") || [".txt", ".csv", ".json", ".md"].includes(ext)) {
    return { kind: "text", text: buf.toString("utf8").replace(/\r\n/g, "\n").trim() };
  }
  // last resort: try utf8, then give up
  const asText = buf.toString("utf8");
  if (asText && !asText.includes("\u0000")) return { kind: "text", text: asText.trim() };
  return { kind: "other", text: "", note: `Unsupported file type (${mime || ext || "unknown"}). PDF, Word, text/CSV and images are supported.` };
}

/** sanitize a client filename for disk + display */
export function safeFileName(raw: string): string {
  return (raw || "file").replace(/[/\\]/g, "_").replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 180) || "file";
}

/** persist bytes to uploads/<assetId><ext>, wire the FileAsset.path, return parsed text */
export async function saveUploadFile(file: File, uploadedById: string) {
  const safeName = safeFileName(file.name);
  const bytes = Buffer.from(await file.arrayBuffer());
  const ext = path.extname(safeName).slice(0, 12);

  await mkdir(UPLOAD_DIR, { recursive: true });
  const asset = await db.fileAsset.create({
    data: { name: safeName, mime: file.type || "application/octet-stream", size: bytes.length, path: "", uploadedById },
  });
  const relPath = path.join("uploads", `${asset.id}${ext}`);
  await writeFile(path.join(process.cwd(), relPath), bytes);
  await db.fileAsset.update({ where: { id: asset.id }, data: { path: relPath } });

  const parsed = await parseFile(safeName, asset.mime, bytes);
  const text = parsed.text.slice(0, MAX_TEXT_CHARS);
  return { asset, safeName, bytes, parsed, text };
}
