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
}
