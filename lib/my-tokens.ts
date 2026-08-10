import type { Network } from "./network";

/** A token created on this device, kept in localStorage only. */
export interface MyToken {
  mint: string;
  name: string;
  symbol: string;
  image: string | null;
  network: Network;
  createdAt: number;
}

const KEY = "coinblast:my-tokens:v1";
const MAX = 50;
/** Fired on window whenever the list changes, so open components refresh. */
export const MY_TOKENS_EVENT = "coinblast:my-tokens-changed";

export function loadMyTokens(): MyToken[] {
  try {
    const raw = localStorage.getItem(KEY);
    const list = raw ? (JSON.parse(raw) as MyToken[]) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function save(list: MyToken[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX)));
    window.dispatchEvent(new Event(MY_TOKENS_EVENT));
  } catch {
    // storage full/blocked — the list is a convenience, never fail on it
  }
}

export function addMyToken(token: MyToken): void {
  save([token, ...loadMyTokens().filter((t) => t.mint !== token.mint)]);
}

export function removeMyToken(mint: string): void {
  save(loadMyTokens().filter((t) => t.mint !== mint));
}
