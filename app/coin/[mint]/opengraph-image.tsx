import { ImageResponse } from "next/og";
import { getLaunch } from "@/lib/launches";

export const alt = "Coin launched on CoinBlast";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Satori can't be trusted with remote URLs (slow gateways hang the render),
 *  so the logo is fetched with a hard timeout and inlined — or dropped. */
async function logoDataUrl(url: string): Promise<string | null> {
  try {
    const parsed = new URL(url);
    if (
      parsed.protocol !== "https:" ||
      /^[\d.]+$/.test(parsed.hostname) ||
      parsed.hostname.includes(":") ||
      parsed.hostname === "localhost" ||
      parsed.hostname.endsWith(".local") ||
      parsed.hostname.endsWith(".internal")
    ) {
      return null;
    }
    const res = await fetch(parsed.href, {
      signal: AbortSignal.timeout(3000),
      redirect: "error",
    });
    if (!res.ok) return null;
    const type = res.headers.get("content-type") ?? "image/png";
    if (!type.startsWith("image/")) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 3_000_000) return null;
    return `data:${type};base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}

const bg = {
  width: "100%",
  height: "100%",
  display: "flex",
  flexDirection: "column" as const,
  alignItems: "center",
  justifyContent: "center",
  background: "#0b0d11",
  fontFamily: "sans-serif",
};

function BrandIcon({ box, icon }: { box: number; icon: number }) {
  return (
    <div
      style={{
        width: box,
        height: box,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        borderRadius: Math.round(box * 0.24),
        border: "2px solid rgba(255,255,255,0.12)",
        background: "#161a22",
      }}
    >
      <svg width={icon} height={icon} viewBox="0 0 32 32" fill="none">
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
  );
}

export default async function Image({
  params,
}: {
  params: Promise<{ mint: string }>;
}) {
  const { mint } = await params;
  let launch = null;
  try {
    launch = await getLaunch(mint);
  } catch (err) {
    console.error("coin og: getLaunch failed", err);
  }

  if (!launch) {
    return new ImageResponse(
      (
        <div style={bg}>
          <BrandIcon box={112} icon={78} />
          <div
            style={{
              marginTop: 32,
              display: "flex",
              fontSize: 84,
              fontWeight: 800,
              letterSpacing: -3,
            }}
          >
            <span style={{ color: "#f4f4f5" }}>Coin</span>
            <span style={{ color: "#00dc72" }}>Blast</span>
            <span style={{ color: "#52525b", fontWeight: 600 }}>.fun</span>
          </div>
        </div>
      ),
      size
    );
  }

  const logo = await logoDataUrl(launch.image);
  const name =
    launch.name.length > 24 ? `${launch.name.slice(0, 23)}…` : launch.name;

  return new ImageResponse(
    (
      <div style={bg}>
        <div style={{ display: "flex", alignItems: "center", gap: 44 }}>
          {logo ? (
            <img
              src={logo}
              alt=""
              width={196}
              height={196}
              style={{
                width: 196,
                height: 196,
                borderRadius: 28,
                objectFit: "cover",
                border: "3px solid rgba(255,255,255,0.14)",
              }}
            />
          ) : (
            <BrandIcon box={196} icon={130} />
          )}
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div
              style={{
                fontSize: 84,
                fontWeight: 800,
                letterSpacing: -3,
                color: "#f4f4f5",
              }}
            >
              {name}
            </div>
            <div
              style={{
                marginTop: 6,
                fontSize: 56,
                fontWeight: 700,
                color: "#00dc72",
              }}
            >
              {`$${launch.symbol.toUpperCase()}`}
            </div>
          </div>
        </div>
        <div
          style={{
            marginTop: 64,
            display: "flex",
            alignItems: "center",
            gap: 16,
            fontSize: 30,
            color: "#9ca3af",
          }}
        >
          <BrandIcon box={44} icon={30} />
          <div style={{ display: "flex" }}>
            <span>Launched on</span>
            <span style={{ color: "#f4f4f5", fontWeight: 700, marginLeft: 8 }}>
              CoinBlast.fun
            </span>
          </div>
        </div>
      </div>
    ),
    size
  );
}
