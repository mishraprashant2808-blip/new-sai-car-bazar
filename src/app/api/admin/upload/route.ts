import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireAdminAuth } from "@/lib/adminAuth";
import fs from "fs/promises";
import path from "path";

// Timeout wrapper for Supabase cloud calls
function withTimeout<T>(promise: PromiseLike<T>, ms = 2000): Promise<T> {
  return Promise.race([
    Promise.resolve(promise),
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error("Supabase storage timeout")), ms)),
  ]);
}

async function saveToLocalDisk(buffer: Buffer, filename: string): Promise<string> {
  const uploadDir = path.join(process.cwd(), "public", "uploads", "inventory");
  await fs.mkdir(uploadDir, { recursive: true });
  const filePath = path.join(uploadDir, filename);
  await fs.writeFile(filePath, buffer);
  return `/uploads/inventory/${filename}`;
}

export async function POST(request: NextRequest) {
  try {
    // Defense-in-depth: Validate admin credentials
    const isAuthed = await requireAdminAuth(request);
    if (!isAuthed) {
      return NextResponse.json(
        { success: false, error: "Unauthorized. Admin credentials required." },
        { status: 401 }
      );
    }

    const formData = await request.formData();

    // Support single 'file' or multiple 'files'
    const files: File[] = [];
    const singleFile = formData.get("file") as File | null;
    if (singleFile) {
      files.push(singleFile);
    }

    const multipleFiles = formData.getAll("files") as File[];
    if (multipleFiles && multipleFiles.length > 0) {
      for (const f of multipleFiles) {
        if (!files.includes(f)) files.push(f);
      }
    }

    if (files.length === 0) {
      return NextResponse.json(
        { success: false, error: "No image files were provided for upload." },
        { status: 400 }
      );
    }

    const uploadedUrls: { url: string; path: string; name: string; storage: string }[] = [];

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10MB
const ALLOWED_MIME_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
};

    for (const file of files) {
      // Strictly validate raster image MIME types (blocks XSS via image/svg+xml)
      const mappedExt = ALLOWED_MIME_TYPES[file.type.toLowerCase()];
      if (!mappedExt) {
        return NextResponse.json(
          { success: false, error: `Unsupported file type "${file.type}". Only JPG, PNG, WebP, and AVIF images are allowed.` },
          { status: 400 }
        );
      }

      if (file.size > MAX_FILE_SIZE_BYTES) {
        return NextResponse.json(
          { success: false, error: `File "${file.name}" exceeds the 10MB maximum upload limit.` },
          { status: 413 }
        );
      }

      // Read file buffer
      const arrayBuffer = await file.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);

      // Safe randomized filename with validated extension
      const timestamp = Date.now();
      const rand = Math.floor(1000 + Math.random() * 9000);
      const safeFilename = `${timestamp}_${rand}.${mappedExt}`;
      const storagePath = `inventory/${safeFilename}`;

      let fileUploaded = false;

      // ─── TIER 1: Attempt Supabase Storage (if configured & reachable) ────────
      if (supabaseAdmin) {
        try {
          const uploadPromise = supabaseAdmin.storage
            .from("vehicles")
            .upload(storagePath, buffer, {
              contentType: file.type || "image/webp",
              upsert: true,
            });

          const { data, error } = await withTimeout(uploadPromise, 2000);

          if (!error && data?.path) {
            const { data: pubData } = supabaseAdmin.storage
              .from("vehicles")
              .getPublicUrl(data.path);

            if (pubData?.publicUrl) {
              uploadedUrls.push({
                url: pubData.publicUrl,
                path: data.path,
                name: file.name,
                storage: "supabase",
              });
              fileUploaded = true;
            }
          }
        } catch {
          // Supabase timed out, DNS unresolved, or paused project — fall through to Tier 2
        }
      }

      // ─── TIER 2: Local Filesystem Storage Fallback ───────────────────────────
      if (!fileUploaded) {
        try {
          const localUrl = await saveToLocalDisk(buffer, safeFilename);
          uploadedUrls.push({
            url: localUrl,
            path: safeFilename,
            name: file.name,
            storage: "local-disk",
          });
          fileUploaded = true;
        } catch {
          // In serverless readonly environments, fall through to Tier 3
        }
      }

      // ─── TIER 3: Base64 / Data URI Fallback (Zero-failure guarantee) ─────────
      if (!fileUploaded) {
        const base64 = buffer.toString("base64");
        const dataUri = `data:${file.type || "image/jpeg"};base64,${base64}`;
        uploadedUrls.push({
          url: dataUri,
          path: safeFilename,
          name: file.name,
          storage: "data-uri",
        });
        fileUploaded = true;
      }
    }

    return NextResponse.json({
      success: true,
      data: uploadedUrls,
      // Convenience for single-file uploaders
      url: uploadedUrls[0]?.url,
    });
  } catch (err: any) {
    console.error("API /api/admin/upload error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Internal server error during upload" },
      { status: 500 }
    );
  }
}
