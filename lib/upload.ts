/** Client-side helpers: logo resizing and uploads to /api/upload. */

const LOGO_SIZE = 512;

/** Resize the logo to a 512×512 PNG so uploads stay small and square. */
export async function resizeLogo(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = LOGO_SIZE;
  canvas.height = LOGO_SIZE;
  const ctx = canvas.getContext("2d")!;

  // Cover-fit: crop to a centered square, then scale down.
  const side = Math.min(bitmap.width, bitmap.height);
  const sx = (bitmap.width - side) / 2;
  const sy = (bitmap.height - side) / 2;
  ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, LOGO_SIZE, LOGO_SIZE);
  bitmap.close();

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(new Error("Could not process image")),
      "image/png"
    );
  });
}

export async function uploadBlob(blob: Blob): Promise<string> {
  const form = new FormData();
  form.append("file", blob);
  const res = await fetch("/api/upload", { method: "POST", body: form });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error ?? "Upload failed");
  return body.url as string;
}

export interface TokenMetadataJson {
  name: string;
  symbol: string;
  description: string;
  image: string;
  extensions?: Record<string, string>;
}

export async function uploadMetadataJson(
  metadata: TokenMetadataJson
): Promise<string> {
  const blob = new Blob([JSON.stringify(metadata, null, 2)], {
    type: "application/json",
  });
  return uploadBlob(blob);
}
