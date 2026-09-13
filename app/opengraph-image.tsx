import { ImageResponse } from "next/og";

export const alt = "CoinBlast — Blast your Solana meme coin into orbit";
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
            <svg width="84" height="84" viewBox="0 0 24 24">
              <g transform="rotate(45 12 12)">
                <path fill="#04170c" d="M12 1.6c2.6 2 4 5.1 4 8.9v3.6H8v-3.6c0-3.8 1.4-6.9 4-8.9z" />
                <path fill="#04170c" d="M8 9.8 4.6 14.6h3.4zM16 9.8l3.4 4.8H16z" />
                <path fill="#04170c" d="M9.4 14.1h5.2l-.8 2.2h-3.6z" />
                <circle cx="12" cy="8.6" r="1.9" fill="#45ffab" stroke="#04170c" strokeWidth="1.2" />
                <path fill="#04170c" d="M10.3 16.9h3.4L12 22.4z" />
                <path fill="#45ffab" d="M11.1 17.1h1.8L12 20.4z" />
              </g>
            </svg>
          </div>
          <div style={{ display: "flex", fontSize: 104, fontWeight: 800, letterSpacing: -4 }}>
            <span style={{ color: "#fafafa" }}>Coin</span>
            <span style={{ color: "#00e57a" }}>Blast</span>
            <span style={{ color: "#52525b", fontWeight: 600 }}>.fun</span>
          </div>
        </div>
        <div style={{ marginTop: 44, fontSize: 40, fontWeight: 700, color: "#fafafa" }}>
          Launch a meme coin in a minute. Free.
        </div>
        <div style={{ marginTop: 20, fontSize: 27, color: "#a1a1aa" }}>
          Bonding-curve launches on Solana · locked liquidity · creators earn 0.25% of every trade
        </div>
      </div>
    ),
    size
  );
}
