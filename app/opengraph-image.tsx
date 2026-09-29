import { ImageResponse } from "next/og";

export const alt = "CoinBlast — Blast your Solana meme coin into orbit";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const burst =
  "M12 1L13.99 7.2L19.78 4.22L16.8 10.01L23 12L16.8 13.99L19.78 19.78L13.99 16.8L12 23L10.01 16.8L4.22 19.78L7.2 13.99L1 12L7.2 10.01L4.22 4.22L10.01 7.2Z";

export default function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          background: "#070908",
          backgroundImage:
            "radial-gradient(ellipse 60% 55% at 50% 0%, rgba(0,229,122,0.18), transparent 70%)",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 28 }}>
          <div
            style={{
              width: 120,
              height: 120,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 32,
              border: "3px solid #00a95c",
              background: "linear-gradient(180deg, #45ffab 0%, #00e57a 55%, #00c065 100%)",
              boxShadow: "0 12px 60px -10px rgba(0,229,122,0.6)",
            }}
          >
            <svg width="82" height="82" viewBox="0 0 24 24">
              <path fill="#04170c" d={burst} />
              <circle cx="12" cy="12" r="4.25" fill="#45ffab" stroke="#04170c" strokeWidth="1.4" />
            </svg>
          </div>
          <div style={{ display: "flex", fontSize: 104, fontWeight: 800, letterSpacing: -4 }}>
            <span style={{ color: "#fafafa" }}>Coin</span>
            <span style={{ color: "#00e57a" }}>Blast</span>
            <span style={{ color: "#52525b", fontWeight: 600 }}>.fun</span>
          </div>
        </div>
        <div style={{ marginTop: 44, fontSize: 40, fontWeight: 700, color: "#fafafa" }}>
          Cook your coin. Blast it off.
        </div>
        <div style={{ marginTop: 20, fontSize: 27, color: "#a1a1aa" }}>
          Solana meme coins in 60 seconds · ~0.02 SOL · no code · no custody · no rug
        </div>
      </div>
    ),
    size
  );
}
