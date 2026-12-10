import { ImageResponse } from "next/og";

export const alt = "CoinBlast — Launch your Solana token in seconds";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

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
          background: "#0b0d11",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 28 }}>
          <div
            style={{
              width: 112,
              height: 112,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 24,
              border: "2px solid rgba(255,255,255,0.12)",
              background: "#161a22",
            }}
          >
            <svg width="78" height="78" viewBox="0 0 32 32" fill="none">
              <path
                d="M16 6.5C10.753 6.5 6.5 10.753 6.5 16C6.5 21.247 10.753 25.5 16 25.5C19.65 25.5 22.82 23.44 24.41 20.42"
                stroke="#F4F4F5"
                strokeWidth="2.75"
                strokeLinecap="round"
              />
              <path
                d="M12.5 19.5L22.5 9.5M22.5 9.5H16.5M22.5 9.5V15.5"
                stroke="#00DC72"
                strokeWidth="2.75"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <div
            style={{
              display: "flex",
              fontSize: 98,
              fontWeight: 800,
              letterSpacing: -4,
            }}
          >
            <span style={{ color: "#f4f4f5" }}>Coin</span>
            <span style={{ color: "#00dc72" }}>Blast</span>
            <span style={{ color: "#52525b", fontWeight: 600 }}>.fun</span>
          </div>
        </div>
        <div
          style={{
            marginTop: 40,
            fontSize: 40,
            fontWeight: 700,
            color: "#f4f4f5",
          }}
        >
          Cook your coin. Blast it off.
        </div>
        <div style={{ marginTop: 18, fontSize: 26, color: "#9ca3af" }}>
          Launch your own Solana token in seconds · ~0.02 SOL · Token-2022
        </div>
      </div>
    ),
    size
  );
}
