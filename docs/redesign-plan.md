# Home & token page redesign (StonkFun-grade, CoinBlast brand)

Not a copy: keep CoinBlast's green-on-black identity, Geist type and rounded
"glass" cards, but adopt the information hierarchy that makes StonkFun's
home read well. Effort ≈ 5 dev-days. Data prerequisites are listed first
because the visual polish depends on them.

## 0. Data the new home needs (rollup job, 0.5 day)
- `price_change_24h_pct`: from Raydium 1m klines (close now vs close 24 h ago).
- `sparkline`: 24 sampled closes over the last 24 h, stored as a small JSON array.
- Platform totals for the hero strip: coins launched, 24h volume, fees paid to
  creators (from `fee_claims` once the claim job exists).
- Featured coin: top 24h-volume coin (or newest graduate).

## 1. Header (0.5 day)
- Left: logo. Center: 4–5 links max — Coins, Launch, Revenue, How it works
  (drop Explore/Copy/Liquidity from the main nav; keep them under a "More"
  menu or footer).
- Right: search field with ⌘K, Telegram and X icon buttons (links needed),
  primary **Launch a coin** button, wallet button restyled as secondary.
- Sticky, blurred; mobile: hamburger.

## 2. Hero (1 day)
- One big rounded card: headline ("Launch coins. Trade from second one."),
  one-line sub, primary CTA, secondary "How it works".
- Right side: decorative animated curve line (SVG) and a **featured coin
  card** (logo, name, "Paired with SOL", market cap, 24h change) linking to
  its page.
- Under the hero: a slim stats strip (coins launched · 24h volume · paid to
  creators · graduated) fed by the totals above.

## 3. Discovery controls (0.5 day)
- Row 1: search (full width on mobile) + sort segmented control (Market cap /
  Newest / 24h volume).
- Row 2: chips. Today: All / On curve / Graduating soon (>50%) / Graduated.
  When Phase 2 lands: "Paired with" chips per quote asset (SOL, USDC, …),
  same component.

## 4. Coin cards (1.5 days)
- Layout like StonkFun: logo top-left, action icons top-right (copy CA,
  share), ticker + name, **big market cap**, "Paired with SOL" chip + status
  badge, bottom row: Vol · 24h change (green/red) · **sparkline**, and a large
  faded logo watermark bottom-right.
- Progress ring around the logo for curve coins (replaces the bar).
- Skeleton cards while loading; empty state with a launch CTA.

## 5. Token page polish (1 day)
- Same card language; hero header with logo, status, quote chip, CA copy,
  Jupiter/Raydium/share buttons; stat tiles; chart; holders; about.
- "Graduated" state shows the Raydium pool id and links.

## 6. Global polish (0.5 day)
- Spacing/typography pass, consistent surfaces (3 levels), hover states,
  focus rings, mobile QA at 390 px, favicon/OG image refresh.

Decisions needed: Telegram and X links to show in the header; whether
Explore/Copy Coins/Liquidity stay reachable from the header or move to the
footer; name of the site if the CoinFast merge happens later.
