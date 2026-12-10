import { ImageResponse } from "next/og";
import { getLaunch } from "@/lib/launches";

export const alt = "Coin launched on CoinBlast";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const burst =
  "M12 1L13.99 7.2L19.78 4.22L16.8 10.01L23 12L16.8 13.99L19.78 19.78L13.99 16.8L12 23L10.01 16.8L4.22 19.78L7.2 13.99L1 12L7.2 10.01L4.22 4.22L10.01 7.2Z";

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
  background: "#070908",
  backgroundImage:
    "radial-gradient(ellipse 60% 55% at 50% 0%, rgba(0,229,122,0.18), transparent 70%)",
  fontFamily: "sans-serif",
};

function BurstIcon({ box, icon }: { box: number; icon: number }) {
  return (
    <div
      style={{
        width: box,
        height: box,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        borderRadius: box / 2,
        border: "3px solid #00a95c",
        background:
          "linear-gradient(180deg, #45ffab 0%, #00e57a 55%, #00c065 100%)",
        boxShadow: "0 12px 60px -10px rgba(0,229,122,0.6)",
      }}
    >
      <svg width={icon} height={icon} viewBox="0 0 24 24">
        <path fill="#04170c" d={burst} />
        <circle
          cx="12"
          cy="12"
          r="4.25"
          fill="#45ffab"
          stroke="#04170c"
          strokeWidth="1.4"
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
    // Unknown mint: fall back to the generic site card.
    return new ImageResponse(
      (
        <div style={bg}>
          <BurstIcon box={120} icon={82} />
          <div
            style={{
              marginTop: 36,
              display: "flex",
              fontSize: 84,
              fontWeight: 800,
              letterSpacing: -3,
            }}
          >
            <span style={{ color: "#fafafa" }}>Coin</span>
            <span style={{ color: "#00e57a" }}>Blast</span>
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
              width={200}
              height={200}
              style={{
                width: 200,
                height: 200,
                borderRadius: 100,
                objectFit: "cover",
                border: "5px solid rgba(0,229,122,0.5)",
                boxShadow: "0 12px 60px -10px rgba(0,229,122,0.5)",
              }}
            />
          ) : (
            <BurstIcon box={200} icon={130} />
          )}
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div
              style={{
                fontSize: 84,
                fontWeight: 800,
                letterSpacing: -3,
                color: "#fafafa",
              }}
            >
              {name}
            </div>
            <div
              style={{
                marginTop: 6,
                fontSize: 56,
                fontWeight: 700,
                color: "#00e57a",
              }}
            >
              {/* One expression child: adjacent text nodes would need flex */}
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
            color: "#a1a1aa",
          }}
        >
          <BurstIcon box={44} icon={30} />
          <div style={{ display: "flex" }}>
            <span>Launched on</span>
            <span style={{ color: "#fafafa", fontWeight: 700, marginLeft: 8 }}>
              CoinBlast.fun
            </span>
          </div>
        </div>
      </div>
    ),
    size
  );
}
