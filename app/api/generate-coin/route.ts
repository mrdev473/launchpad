import { NextRequest, NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";
import { generateImage, generateObject } from "ai";
import { z } from "zod";
import { refundCredit, spendCredit } from "@/lib/credits";

export const maxDuration = 60;

// Same free-tier-eligible fallback chain as lib/meta.ts: the free tier
// rate-limits per model, so trying the next model rides it out.
const TEXT_MODELS = [
  "google/gemini-2.5-flash-lite",
  "openai/gpt-5-nano",
  "openai/gpt-4.1-nano",
];

// Quality first — users pay per generation, so the best model is worth its
// ~$0.03; flux-schnell stays as the cheap last resort. All verified gateway
// image-model ids — language models (gemini-*-image) must never be passed
// to generateImage.
const IMAGE_MODELS = [
  "google/imagen-4.0-fast-generate-001",
  "bytedance/seedream-4.0",
  "openai/gpt-image-1-mini",
  "prodia/flux-fast-schnell",
];

// Per-IP fixed window — belt-and-braces on top of the credit gate, loose
// enough that a paying user burning through a bundle never hits it.
const WINDOW_MS = 10 * 60 * 1000;
const WINDOW_LIMIT = 15;
const hits = new Map<string, number[]>();

function rateLimited(ip: string): boolean {
  const now = Date.now();
  if (hits.size > 1000) {
    for (const [key, stamps] of hits) {
      if (stamps.every((t) => now - t >= WINDOW_MS)) hits.delete(key);
    }
  }
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= WINDOW_LIMIT) {
    hits.set(ip, recent);
    return true;
  }
  recent.push(now);
  hits.set(ip, recent);
  return false;
}

const coinSchema = z.object({
  name: z.string().min(1).max(32),
  symbol: z.string().min(2).max(12),
  description: z.string().min(1).max(300),
  imagePrompt: z.string().min(1).max(400),
});

const SYSTEM_PROMPT = `You are a meme-coin brander for a Solana launchpad. From the user's idea, invent one coin:
- name: catchy, memeable, max 32 chars.
- symbol: the ticker — 2 to 10 characters, UPPERCASE letters and digits only, punchy (e.g. DOGE, PEPE).
- description: 1-2 sentences of fun, degen-flavored lore for the coin. No financial promises, no "to the moon" price claims.
- imagePrompt: a prompt for an image model to create the coin's logo image. Describe the single subject of the user's idea as an adorable, expressive, ultra-detailed character or object in a photorealistic photography style (or a cinematic 3D-render style for fantastical subjects). Extreme close-up portrait that FILLS the entire square frame edge to edge, shallow depth of field, soft warm lighting, vivid colors, crisp focus. No text, no letters, no watermarks, no borders, no circular badge framing.`;

export async function POST(req: NextRequest) {
  // Fail fast when the AI Gateway has no credentials (local dev without a key).
  if (
    !process.env.AI_GATEWAY_API_KEY &&
    !process.env.VERCEL &&
    !process.env.VERCEL_OIDC_TOKEN
  ) {
    return NextResponse.json(
      { error: "AI generation is not configured on this server" },
      { status: 503 }
    );
  }

  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (rateLimited(ip)) {
    return NextResponse.json(
      { error: "Slow down — try again in a few minutes" },
      { status: 429 }
    );
  }

  let prompt: string;
  let wallet: string;
  try {
    const body = await req.json();
    prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
    wallet = typeof body.wallet === "string" ? body.wallet.trim() : "";
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (prompt.length < 3 || prompt.length > 200) {
    return NextResponse.json(
      { error: "Describe your coin idea in 3-200 characters" },
      { status: 400 }
    );
  }
  try {
    new PublicKey(wallet);
  } catch {
    return NextResponse.json(
      { error: "Connect your wallet to generate" },
      { status: 400 }
    );
  }

  // Generation costs real money: one credit is taken up-front (so parallel
  // requests can't ride one balance) and refunded if generation fails.
  const remaining = await spendCredit(wallet);
  if (remaining === null) {
    return NextResponse.json(
      { error: "No generations left — top up to continue" },
      { status: 402 }
    );
  }

  let coin: z.infer<typeof coinSchema> | null = null;
  let lastError: unknown;
  for (const model of TEXT_MODELS) {
    try {
      ({ object: coin } = await generateObject({
        model,
        schema: coinSchema,
        system: SYSTEM_PROMPT,
        prompt,
        temperature: 0.9,
      }));
      break;
    } catch (err) {
      lastError = err;
    }
  }
  if (!coin) {
    console.error("generate-coin text failed", lastError);
    await refundCredit(wallet).catch(() => {});
    return NextResponse.json(
      { error: "Generation failed — try again (you were not charged)" },
      { status: 502 }
    );
  }

  const symbol =
    coin.symbol
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "")
      .slice(0, 10) ||
    coin.name
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "")
      .slice(0, 6);

  // Logo generation is best-effort: a coin without a logo is still usable
  // (the form asks for one), so image failure never fails the request.
  let image: string | null = null;
  for (const model of IMAGE_MODELS) {
    try {
      const result = await generateImage({
        model,
        prompt: coin.imagePrompt,
        size: "1024x1024",
      });
      image = `data:${result.image.mediaType};base64,${result.image.base64}`;
      break;
    } catch (err) {
      lastError = err;
    }
  }
  if (!image) console.error("generate-coin image failed", lastError);

  return NextResponse.json({
    name: coin.name.trim().slice(0, 32),
    symbol,
    description: coin.description.trim().slice(0, 300),
    image,
    credits: remaining,
  });
}
