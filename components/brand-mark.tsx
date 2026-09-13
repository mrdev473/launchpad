/**
 * The CoinBlast mark: a rocket lifting off at 45°, dark on the candy-green
 * tile. Also drawn in app/icon.svg and app/opengraph-image.tsx — keep the
 * three in sync when the shape changes.
 */
export function BrandMark({ className = "size-[19px]" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <g transform="rotate(45 12 12)">
        {/* body */}
        <path fill="#04170c" d="M12 1.6c2.6 2 4 5.1 4 8.9v3.6H8v-3.6c0-3.8 1.4-6.9 4-8.9z" />
        {/* fins */}
        <path fill="#04170c" d="M8 9.8 4.6 14.6h3.4zM16 9.8l3.4 4.8H16z" />
        {/* nozzle */}
        <path fill="#04170c" d="M9.4 14.1h5.2l-.8 2.2h-3.6z" />
        {/* window */}
        <circle cx="12" cy="8.6" r="1.9" fill="#45ffab" stroke="#04170c" strokeWidth="1.2" />
        {/* flame */}
        <path fill="#04170c" d="M10.3 16.9h3.4L12 22.4z" />
        <path fill="#45ffab" d="M11.1 17.1h1.8L12 20.4z" />
      </g>
    </svg>
  );
}
