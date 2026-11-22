import { NextResponse, type NextRequest } from "next/server";
import { put } from "@vercel/blob";
import { AppError } from "@/lib/auction";
import { isAdmin } from "@/lib/auth";
import { errorResponse } from "@/lib/http";

export const dynamic = "force-dynamic";

const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

export async function POST(req: NextRequest) {
  try {
    if (!isAdmin(req)) throw new AppError("Entre no painel do condutor de novo.");
    if (!process.env.BLOB_READ_WRITE_TOKEN)
      throw new AppError("O Blob da Vercel não está conectado (falta BLOB_READ_WRITE_TOKEN).");
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new AppError("Nenhuma foto enviada.");
    const ext = TYPES[file.type];
    if (!ext) throw new AppError("Use uma foto JPG, PNG ou WEBP.");
    if (file.size > 4 * 1024 * 1024) throw new AppError("Foto grande demais (máximo 4 MB).");
    const blob = await put(`fotos/${Date.now()}.${ext}`, file, { access: "public", addRandomSuffix: true });
    return NextResponse.json({ url: blob.url });
  } catch (e) {
    return errorResponse(e);
  }
}
