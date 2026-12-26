"use client";

import React, { useState, useRef } from "react";
import {
  UploadCloud,
  X,
  CheckCircle2,
  AlertCircle,
  Link as LinkIcon,
  Sparkles,
  Plus,
} from "lucide-react";

interface ImageUploadDropzoneProps {
  value: string;
  onChange: (url: string) => void;
  extraUrls?: string[];
  onExtraUrlsChange?: (urls: string[]) => void;
  label?: string;
  helperText?: string;
}

/**
 * Compresses large smartphone camera photos client-side before upload so
 * multi-megabyte photos upload in under a second even on mobile networks.
 */
async function compressImageFile(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || file.size <= 220 * 1024) {
    return file;
  }

  try {
    const maxDim = 1600;
    let width = 0;
    let height = 0;
    let drawSource: CanvasImageSource;
    let revokeBitmap: (() => void) | undefined;

    if (typeof createImageBitmap === "function") {
      const bitmap = await createImageBitmap(file);
      width = bitmap.width;
      height = bitmap.height;
      drawSource = bitmap;
      revokeBitmap = () => bitmap.close();
    } else {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = dataUrl;
      });
      width = img.naturalWidth || img.width;
      height = img.naturalHeight || img.height;
      drawSource = img;
    }

    if (!width || !height) {
      revokeBitmap?.();
      return file;
    }

    const scale = Math.min(1, maxDim / Math.max(width, height));
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      revokeBitmap?.();
      return file;
    }

    ctx.drawImage(drawSource, 0, 0, targetW, targetH);
    revokeBitmap?.();

    const toBlob = (mime: string, quality: number) =>
      new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, quality));

    let compressed = await toBlob("image/webp", 0.84);
    let outMime = "image/webp";
    let outExt = "webp";

    if (!compressed || compressed.size === 0) {
      compressed = await toBlob("image/jpeg", 0.85);
      outMime = "image/jpeg";
      outExt = "jpg";
    }

    if (!compressed || compressed.size >= file.size) {
      return file;
    }

    const baseName = file.name.replace(/\.[^.]+$/, "") || "car-photo";
    return new File([compressed], `${baseName}.${outExt}`, {
      type: outMime,
      lastModified: Date.now(),
    });
  } catch {
    // Fall back to original file if browser canvas decoding fails
    return file;
  }
}

export default function ImageUploadDropzone({
  value,
  onChange,
  extraUrls = [],
  onExtraUrlsChange,
  label = "Primary Cover Photo",
  helperText = "Tap to click photo with phone camera or select from gallery (auto-optimized for fast upload)",
}: ImageUploadDropzoneProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const extraInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadStatusText, setUploadStatusText] = useState("Optimizing photo...");
  const [uploadError, setUploadError] = useState("");
  const [uploadSuccess, setUploadSuccess] = useState(false);
  const [previewFailed, setPreviewFailed] = useState(false);
  const [showUrlInput, setShowUrlInput] = useState(false);

  const uploadSingleFile = async (rawFile: File): Promise<string | null> => {
    setUploadStatusText("Optimizing camera photo...");
    const optimizedFile = await compressImageFile(rawFile);

    if (optimizedFile.size > 10 * 1024 * 1024) {
      throw new Error("Photo size exceeds 10MB even after compression. Please choose a smaller image.");
    }

    setUploadStatusText("Uploading to cloud storage...");
    const formData = new FormData();
    formData.append("file", optimizedFile);

    const res = await fetch("/api/admin/upload", {
      method: "POST",
      body: formData,
    });

    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || "Failed to upload image.");
    }

    return json.url || json.data?.[0]?.url || null;
  };

  const handleUploadFile = async (file: File) => {
    if (!file.type.startsWith("image/") && !/\.(jpe?g|png|webp|avif|heic|heif)$/i.test(file.name)) {
      setUploadError("Please select a valid image file (JPG, PNG, WebP).");
      return;
    }

    setIsUploading(true);
    setUploadError("");
    setUploadSuccess(false);
    setPreviewFailed(false);

    try {
      const uploadedUrl = await uploadSingleFile(file);
      if (uploadedUrl) {
        onChange(uploadedUrl);
        setUploadSuccess(true);
        setTimeout(() => setUploadSuccess(false), 3000);
      }
    } catch (err: any) {
      console.error("Dropzone upload error:", err);
      setUploadError(err.message || "Upload failed. Please check connection and try again.");
    } finally {
      setIsUploading(false);
    }
  };

  const handleExtraFiles = async (files: FileList | null) => {
    if (!files || files.length === 0 || !onExtraUrlsChange) return;
    setIsUploading(true);
    setUploadError("");
    const added: string[] = [];

    try {
      for (const file of Array.from(files).slice(0, 6)) {
        const url = await uploadSingleFile(file);
        if (url) added.push(url);
      }
      if (added.length > 0) {
        onExtraUrlsChange([...extraUrls, ...added]);
      }
    } catch (err: any) {
      setUploadError(err.message || "Gallery upload failed. Please try again.");
    } finally {
      setIsUploading(false);
      if (extraInputRef.current) extraInputRef.current.value = "";
    }
  };

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    handleUploadFile(files[0]);
    if (files.length > 1 && onExtraUrlsChange) {
      const rest = Array.from(files).slice(1, 6);
      (async () => {
        const extra: string[] = [];
        for (const f of rest) {
          try {
            const url = await uploadSingleFile(f);
            if (url) extra.push(url);
          } catch {
            // Skip failed extra image without blocking primary upload
          }
        }
        if (extra.length > 0) {
          onExtraUrlsChange([...extraUrls, ...extra]);
        }
      })();
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFiles(e.dataTransfer.files);
    }
  };

  const handleRemoveImage = () => {
    onChange("");
    setUploadError("");
    setUploadSuccess(false);
    setPreviewFailed(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider">
          {label}
        </label>
        <button
          type="button"
          onClick={() => setShowUrlInput(!showUrlInput)}
          className="text-xs text-slate-400 hover:text-white flex items-center gap-1 transition"
        >
          <LinkIcon className="w-3 h-3 text-slate-400" />
          <span>{showUrlInput ? "Hide Direct URL" : "Paste Image URL"}</span>
        </button>
      </div>

      {/* Hidden Native File Inputs */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => handleFiles(e.target.files)}
      />

      {onExtraUrlsChange && (
        <input
          ref={extraInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => handleExtraFiles(e.target.files)}
        />
      )}

      {/* Optional URL input toggle */}
      {showUrlInput && (
        <div className="p-3 bg-[#162032] border border-[#273549] rounded-xl flex items-center gap-2">
          <input
            type="url"
            value={value}
            onChange={(e) => {
              setPreviewFailed(false);
              onChange(e.target.value);
            }}
            placeholder="https://images.unsplash.com/... or cloud image URL"
            className="flex-1 bg-transparent text-xs text-white placeholder-slate-500 focus:outline-none"
          />
          {value && (
            <button
              type="button"
              onClick={handleRemoveImage}
              className="text-slate-400 hover:text-red-400 p-1"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Dropzone Container */}
      {!value ? (
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={() => !isUploading && fileInputRef.current?.click()}
          className={`border-2 border-dashed rounded-2xl p-6 sm:p-8 text-center cursor-pointer transition flex flex-col items-center justify-center gap-3 relative group ${
            isDragging
              ? "border-[#ED0000] bg-[#ED0000]/10 scale-[1.01]"
              : "border-[#273549] bg-[#0A0F1D]/80 hover:border-slate-500 hover:bg-[#162032]/60"
          }`}
        >
          {isUploading ? (
            <div className="py-4 flex flex-col items-center gap-2.5">
              <div className="w-9 h-9 border-3 border-[#ED0000] border-t-transparent rounded-full animate-spin" />
              <span className="text-xs font-semibold text-slate-300">
                {uploadStatusText}
              </span>
            </div>
          ) : (
            <>
              <div className="w-12 h-12 rounded-2xl bg-[#162032] border border-[#273549] flex items-center justify-center text-slate-300 group-hover:text-white group-hover:border-[#ED0000]/50 transition">
                <UploadCloud className="w-6 h-6 text-[#ED0000]" />
              </div>

              <div>
                <p className="text-sm font-bold text-white mb-1">
                  Tap to click photo / choose from gallery
                </p>
                <p className="text-xs text-slate-400 max-w-sm mx-auto">
                  {helperText}
                </p>
              </div>

              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#162032] border border-[#273549] text-[11px] font-semibold text-emerald-400 mt-1">
                <Sparkles className="w-3 h-3" />
                <span>Fast auto-compressed cloud upload</span>
              </div>
            </>
          )}
        </div>
      ) : (
        /* Image Preview Card with Quick Actions */
        <div className="relative group rounded-2xl overflow-hidden border border-[#273549] bg-[#0A0F1D] shadow-xl">
          <div className="aspect-video sm:aspect-21/9 w-full relative overflow-hidden bg-slate-950 flex items-center justify-center">
            {isUploading && (
              <div className="absolute inset-0 z-20 bg-black/75 flex flex-col items-center justify-center gap-2">
                <div className="w-8 h-8 border-2 border-[#ED0000] border-t-transparent rounded-full animate-spin" />
                <span className="text-xs font-semibold text-white">{uploadStatusText}</span>
              </div>
            )}
            {previewFailed ? (
              <div className="flex flex-col items-center justify-center text-center p-6 gap-2 text-slate-400">
                <AlertCircle className="w-7 h-7 text-amber-400" />
                <span className="text-xs font-semibold text-slate-300">
                  Image preview could not load. Tap &ldquo;Change Photo&rdquo; to re-upload.
                </span>
              </div>
            ) : (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={value}
                alt="Car Preview"
                className="w-full h-full object-cover"
                onError={() => setPreviewFailed(true)}
              />
            )}

            {/* Top Overlay Badge */}
            <div className="absolute top-3 left-3 flex items-center gap-2">
              <span className="bg-emerald-500/90 text-black text-[10px] font-black uppercase px-2.5 py-0.5 rounded shadow">
                Primary Photo Ready
              </span>
            </div>

            {/* Remove / Replace Overlay Actions */}
            <div className="absolute top-3 right-3 flex items-center gap-2">
              <button
                type="button"
                disabled={isUploading}
                onClick={() => fileInputRef.current?.click()}
                className="bg-[#0F1827]/80 hover:bg-[#0F1827] text-white text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-[#273549] backdrop-blur-md transition flex items-center gap-1.5 cursor-pointer shadow-lg"
              >
                <UploadCloud className="w-3.5 h-3.5 text-blue-400" />
                <span>Change Photo</span>
              </button>
              <button
                type="button"
                onClick={handleRemoveImage}
                className="bg-red-500/80 hover:bg-red-500 text-white p-1.5 rounded-lg backdrop-blur-md transition cursor-pointer shadow-lg"
                title="Remove photo"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="p-3 bg-[#162032]/80 border-t border-[#273549] flex items-center justify-between text-xs text-slate-400">
            <span className="truncate max-w-md font-mono text-[11px] text-slate-300">
              {value.startsWith("data:") ? "Embedded local image" : value}
            </span>
            <span className="text-emerald-400 font-medium shrink-0 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{uploadSuccess ? "Uploaded" : "Saved"}</span>
            </span>
          </div>
        </div>
      )}

      {/* Optional Additional Gallery Photos */}
      {onExtraUrlsChange && (
        <div className="pt-2 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-400">
              Additional Gallery Photos ({extraUrls.length}/6)
            </span>
            <button
              type="button"
              disabled={isUploading || extraUrls.length >= 6}
              onClick={() => extraInputRef.current?.click()}
              className="text-xs font-bold text-slate-200 hover:text-white bg-[#162032] border border-[#273549] px-3 py-1.5 rounded-lg flex items-center gap-1.5 disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5 text-[#ED0000]" />
              <span>Add More Photos</span>
            </button>
          </div>

          {extraUrls.length > 0 && (
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
              {extraUrls.map((url, idx) => (
                <div
                  key={`${url}-${idx}`}
                  className="relative aspect-[4/3] rounded-lg overflow-hidden border border-[#273549] bg-black"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={url} alt={`Gallery ${idx + 2}`} className="w-full h-full object-cover" />
                  <button
                    type="button"
                    onClick={() => onExtraUrlsChange(extraUrls.filter((_, i) => i !== idx))}
                    className="absolute top-1 right-1 bg-black/70 hover:bg-red-600 text-white p-1 rounded-full"
                    title="Remove photo"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Error Message */}
      {uploadError && (
        <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-xl flex items-center gap-2 text-xs text-red-400">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{uploadError}</span>
        </div>
      )}
    </div>
  );
}
