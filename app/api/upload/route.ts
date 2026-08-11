import { NextRequest, NextResponse } from "next/server";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import crypto from "crypto";

export const runtime = "nodejs";

const MAX_BYTES = 2 * 1024 * 1024; // 2 MB — logos are resized client-side anyway

const ALLOWED_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "application/json",
]);

/** Pin a file to IPFS via Pinata; returns a public gateway URL. */
async function uploadToPinata(
  file: Blob,
  filename: string,
  jwt: string
): Promise<string> {
  const form = new FormData();
  form.append("file", file, filename);
  form.append("pinataMetadata", JSON.stringify({ name: `coinblast/${filename}` }));
  // Pinata wraps single-file pins in a directory keyed by the upload
  // filename. Don't set wrapWithDirectory explicitly: that switches the
  // in-directory path to the pinataMetadata name instead of the filename.
  form.append("pinataOptions", JSON.stringify({ cidVersion: 1 }));

  const res = await fetch("https://api.pinata.cloud/pinning/pinFileToIPFS", {
    method: "POST",
    headers: { Authorization: `Bearer ${jwt}` },
    body: form,
  });
  if (!res.ok) {
    throw new Error(`Pinata upload failed (${res.status}): ${await res.text()}`);
  }
  const { IpfsHash } = (await res.json()) as { IpfsHash: string };
  const gateway = (
    process.env.PINATA_GATEWAY ?? "https://gateway.pinata.cloud"
  ).replace(/\/+$/, "");
  // Link the file inside the wrapping directory — the bare directory URL
  // serves an HTML listing, which breaks <img> tags and wallet previews.
  return `${gateway}/ipfs/${IpfsHash}/${encodeURIComponent(filename)}`;
}

export async function POST(req: NextRequest) {
  const form = await req.formData();
  const file = form.get("file");

  if (!(file instanceof Blob)) {
    return NextResponse.json({ error: "Missing file" }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "File too large (max 2 MB)" }, { status: 400 });
  }
  if (!ALLOWED_TYPES.has(file.type)) {
    return NextResponse.json({ error: "Unsupported file type" }, { status: 400 });
  }

  const ext =
    file.type === "application/json"
      ? "json"
      : file.type.replace("image/", "").replace("jpeg", "jpg");
  const filename = `${crypto.randomUUID()}.${ext}`;

  // Preferred: permanent, content-addressed storage on IPFS via Pinata.
  if (process.env.PINATA_JWT) {
    try {
      const url = await uploadToPinata(file, filename, process.env.PINATA_JWT);
      return NextResponse.json({ url });
    } catch (e) {
      // Fall through to Blob/local so a Pinata outage never blocks launches.
      console.error(e);
    }
  }

  if (process.env.BLOB_READ_WRITE_TOKEN) {
    const { put } = await import("@vercel/blob");
    const blob = await put(`tokens/${filename}`, file, {
      access: "public",
      contentType: file.type,
    });
    return NextResponse.json({ url: blob.url });
  }

  // Local dev fallback, served back via app/uploads/[name]/route.ts. Fine for
  // devnet testing; production should set PINATA_JWT (or a Blob token) so
  // URLs are permanent and publicly reachable by wallets and explorers.
  const dir = path.join(process.cwd(), ".uploads");
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, filename), Buffer.from(await file.arrayBuffer()));
  return NextResponse.json({ url: `${req.nextUrl.origin}/uploads/${filename}` });
}
