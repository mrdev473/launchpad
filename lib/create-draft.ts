/**
 * The token creator's form/draft contract, shared so other pages (e.g. the
 * Copy Coins page) can hand a pre-filled draft to the creator via
 * localStorage — TokenCreator restores it once on mount.
 */

export interface FormState {
  name: string;
  symbol: string;
  description: string;
  supply: string;
  decimals: number;
  website: string;
  twitter: string;
  telegram: string;
  revokeMint: boolean;
  revokeFreeze: boolean;
  revokeUpdate: boolean;
}

export const INITIAL_FORM: FormState = {
  name: "",
  symbol: "",
  description: "",
  supply: "1000000000",
  decimals: 9,
  website: "",
  twitter: "",
  telegram: "",
  revokeMint: true,
  revokeFreeze: true,
  revokeUpdate: true,
};

export const CREATE_DRAFT_KEY = "coinblast:create-draft:v1";

export interface CreateDraft {
  form: FormState;
  wizardStep: number;
  showSocials: boolean;
  logo: { dataUrl: string; name: string } | null;
  /** Set when arriving from /copy so the creator can offer a 1-click jump to Step 3. */
  copiedFrom?: string;
}

/**
 * Compact base64url encoding of text form fields so mobile Safari/Chrome users
 * keep their coin details when deep-linking into Phantom or Solflare's in-app
 * browser (which has a separate localStorage).
 */
export function encodeDraftParam(form: FormState): string | null {
  try {
    const slim: Record<string, unknown> = {};
    if (form.name) slim.n = form.name.slice(0, 32);
    if (form.symbol) slim.s = form.symbol.slice(0, 10);
    if (form.description) slim.d = form.description.slice(0, 500);
    if (form.supply && form.supply !== INITIAL_FORM.supply)
      slim.q = form.supply.replace(/\D/g, "").slice(0, 20);
    if (form.decimals !== INITIAL_FORM.decimals) slim.c = form.decimals;
    if (form.website) slim.w = form.website.slice(0, 200);
    if (form.twitter) slim.x = form.twitter.slice(0, 200);
    if (form.telegram) slim.t = form.telegram.slice(0, 200);
    if (!form.revokeMint) slim.rm = 0;
    if (!form.revokeFreeze) slim.rf = 0;
    if (!form.revokeUpdate) slim.ru = 0;
    if (Object.keys(slim).length === 0) return null;
    const bytes = new TextEncoder().encode(JSON.stringify(slim));
    let bin = "";
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  } catch {
    return null;
  }
}

export function decodeDraftParam(param: string): Partial<FormState> | null {
  try {
    if (!param || param.length > 2000) return null;
    const padded =
      param.replace(/-/g, "+").replace(/_/g, "/") +
      "=".repeat((4 - (param.length % 4)) % 4);
    const bin = atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as Record<
      string,
      unknown
    >;
    if (!parsed || typeof parsed !== "object") return null;
    const out: Partial<FormState> = {};
    if (typeof parsed.n === "string") out.name = parsed.n.slice(0, 32);
    if (typeof parsed.s === "string")
      out.symbol = parsed.s.replace(/[^a-zA-Z0-9]/g, "").slice(0, 10);
    if (typeof parsed.d === "string") out.description = parsed.d.slice(0, 500);
    if (typeof parsed.q === "string" && /^\d{1,20}$/.test(parsed.q))
      out.supply = parsed.q;
    if (
      typeof parsed.c === "number" &&
      Number.isInteger(parsed.c) &&
      parsed.c >= 0 &&
      parsed.c <= 9
    )
      out.decimals = parsed.c;
    if (typeof parsed.w === "string") out.website = parsed.w.slice(0, 200);
    if (typeof parsed.x === "string") out.twitter = parsed.x.slice(0, 200);
    if (typeof parsed.t === "string") out.telegram = parsed.t.slice(0, 200);
    if (parsed.rm === 0) out.revokeMint = false;
    if (parsed.rf === 0) out.revokeFreeze = false;
    if (parsed.ru === 0) out.revokeUpdate = false;
    return Object.keys(out).length ? out : null;
  } catch {
    return null;
  }
}
