/**
 * Illustrated icons for the card hubs. They are drawn on a 56 grid and coloured
 * with classes (see `.art` in globals.css) so they follow the practice's brand
 * colour. Parts with an `a-*` class move when the surrounding card is hovered.
 */

const shadow = <ellipse className="sh" cx="28" cy="50.5" rx="15" ry="2.4" />;

const ART = {
  invoice: (
    <>
      {shadow}
      <rect className="pp" x="13" y="6" width="27" height="40" rx="3.5" />
      <path className="p" d="M16.5 6h20a3.5 3.5 0 0 1 3.5 3.5V15H13V9.5A3.5 3.5 0 0 1 16.5 6Z" />
      <rect className="w" x="17" y="9.5" width="9" height="2.2" rx="1.1" opacity=".85" />
      <rect className="l" x="18" y="20" width="13" height="2.6" rx="1.3" />
      <rect className="l" x="18" y="26" width="17" height="2.6" rx="1.3" />
      <rect className="l" x="18" y="32" width="10" height="2.6" rx="1.3" />
      <rect className="m" x="25" y="38.5" width="10" height="3" rx="1.5" />
      <g className="a-bob">
        <circle className="gd" cx="41" cy="41" r="8.5" />
        <circle className="g" cx="41" cy="40" r="8.5" />
        <circle className="gd" cx="41" cy="40" r="5.6" opacity=".35" />
        <rect className="w" x="40" y="36" width="2" height="8" rx="1" opacity=".9" />
      </g>
    </>
  ),
  quote: (
    <>
      {shadow}
      <rect className="pp" x="10" y="6" width="28" height="40" rx="3.5" />
      <path className="p" d="M13.5 6h21a3.5 3.5 0 0 1 3.5 3.5V14H10V9.5A3.5 3.5 0 0 1 13.5 6Z" />
      <rect className="w" x="14" y="9" width="10" height="2.2" rx="1.1" opacity=".85" />
      <rect className="l" x="15" y="19" width="18" height="2.6" rx="1.3" />
      <rect className="l" x="15" y="25" width="13" height="2.6" rx="1.3" />
      <rect className="m" x="23" y="30.5" width="10" height="3" rx="1.5" />
      <path className="sp" d="M14.5 40.5c2-3 3.5-3 4 0s2.5 2.8 4.5-.5" style={{ strokeWidth: 1.8 }} />
      <g className="a-write">
        <path className="g" d="m37.5 22.5 6 6L31 41l-7.2 1.4 1.4-7.2Z" />
        <path className="gd" d="m40.5 19.5 6 6-2.5 2.5-6-6Z" />
        <path className="d" d="m25.2 35.2 5.8 5.8-7.2 1.4Z" opacity=".8" />
      </g>
    </>
  ),
  claim: (
    <>
      {shadow}
      <rect className="m" x="11" y="9" width="30" height="38" rx="4.5" />
      <rect className="pp" x="14.5" y="13.5" width="23" height="30" rx="2.5" />
      <rect className="p" x="19.5" y="6" width="13" height="7.5" rx="2.5" />
      <rect className="p" x="23.5" y="18" width="5" height="14" rx="1.6" />
      <rect className="p" x="19" y="22.5" width="14" height="5" rx="1.6" />
      <rect className="l" x="19" y="36.5" width="14" height="2.6" rx="1.3" />
      <g className="a-pop">
        <circle className="gr" cx="42" cy="41" r="8" />
        <path className="sw" d="m38.3 41.2 2.6 2.6 5-5.2" />
      </g>
    </>
  ),
  payment: (
    <>
      {shadow}
      <g className="a-rise">
        <rect className="grl" x="14" y="9" width="25" height="15" rx="2" transform="rotate(-9 26 16)" />
        <rect className="gr" x="16" y="12" width="25" height="15" rx="2" transform="rotate(-3 28 19)" />
        <circle className="w" cx="28.5" cy="19.5" r="3.2" opacity=".7" />
      </g>
      <rect className="p" x="8" y="20" width="38" height="27" rx="5.5" />
      <rect className="d" x="8" y="20" width="38" height="5" rx="2.5" opacity=".35" />
      <rect className="m" x="31" y="28" width="18" height="12" rx="3.5" />
      <circle className="w" cx="37.5" cy="34" r="2.3" />
    </>
  ),
  debtors: (
    <>
      {shadow}
      <circle className="m" cx="20" cy="16" r="6.5" />
      <path className="p" d="M8 43a12 12 0 0 1 24 0v1.5a1.5 1.5 0 0 1-1.5 1.5h-21A1.5 1.5 0 0 1 8 44.5Z" />
      <ellipse className="gd" cx="40" cy="45" rx="8" ry="3" />
      <rect className="gd" x="32" y="40" width="16" height="5" />
      <ellipse className="g" cx="40" cy="40" rx="8" ry="3" />
      <ellipse className="gd" cx="40" cy="38" rx="8" ry="3" />
      <rect className="gd" x="32" y="33" width="16" height="5" />
      <ellipse className="g" cx="40" cy="33" rx="8" ry="3" />
      <g className="a-bob">
        <ellipse className="gd" cx="40" cy="27" rx="8" ry="3" />
        <rect className="gd" x="32" y="22" width="16" height="5" />
        <ellipse className="g" cx="40" cy="22" rx="8" ry="3" />
      </g>
    </>
  ),
  cashbook: (
    <>
      {shadow}
      <rect className="pp" x="17" y="9" width="26" height="37" rx="2.5" />
      <rect className="p" x="12" y="7" width="27" height="40" rx="3.5" />
      <rect className="d" x="12" y="7" width="6" height="40" rx="2.5" opacity=".45" />
      <rect className="w" x="22" y="14" width="13" height="9" rx="1.8" />
      <rect className="l" x="24.5" y="17" width="8" height="1.6" rx=".8" />
      <rect className="l" x="24.5" y="19.6" width="5" height="1.6" rx=".8" />
      <path className="r a-sway" d="M31 44h6v8.5l-3-2.4-3 2.4Z" />
      <g className="a-bob">
        <circle className="gd" cx="42" cy="31" r="6.5" />
        <circle className="g" cx="42" cy="30" r="6.5" />
        <rect className="w" x="41.1" y="27" width="1.8" height="6" rx=".9" opacity=".9" />
      </g>
    </>
  ),
  expense: (
    <>
      {shadow}
      <path className="pp" d="M14 6.5h25a1.5 1.5 0 0 1 1.5 1.5v38l-3.6-2.6-3.6 2.6-3.6-2.6-3.6 2.6-3.6-2.6-3.6 2.6-3.6-2.6V8A1.5 1.5 0 0 1 14 6.5Z" />
      <rect className="l" x="17.5" y="12" width="12" height="2.6" rx="1.3" />
      <rect className="l" x="17.5" y="18" width="18" height="2.6" rx="1.3" />
      <rect className="l" x="17.5" y="24" width="14" height="2.6" rx="1.3" />
      <rect className="p" x="17.5" y="32" width="18" height="3.4" rx="1.7" />
      <g className="a-drop">
        <circle className="r" cx="42" cy="40" r="8" />
        <path className="sw" d="M42 35.5v8.2m-3.4-3.3 3.4 3.4 3.4-3.4" />
      </g>
    </>
  ),
  accounts: (
    <>
      {shadow}
      <rect className="p" x="13" y="6" width="30" height="42" rx="5" />
      <rect className="l" x="17" y="10" width="22" height="10" rx="2.2" />
      <rect className="p" x="27" y="14.4" width="9" height="2.4" rx="1.2" opacity=".7" />
      {[0, 1, 2].map((row) =>
        [0, 1, 2].map((col) => (
          <rect
            key={`${row}${col}`}
            className={row === 2 && col === 2 ? "g a-pop" : "w"}
            opacity={row === 2 && col === 2 ? 1 : 0.88}
            x={17 + col * 7.6}
            y={24 + row * 7.4}
            width="5.8"
            height="5.4"
            rx="1.4"
          />
        )),
      )}
    </>
  ),
  reports: (
    <>
      {shadow}
      <rect className="pp" x="8" y="8" width="40" height="37" rx="4" />
      <rect className="l a-grow" x="14" y="28" width="6" height="12" rx="1.5" />
      <rect className="m a-grow" x="23" y="22" width="6" height="18" rx="1.5" style={{ animationDelay: "60ms" }} />
      <rect className="p a-grow" x="32" y="16" width="6" height="24" rx="1.5" style={{ animationDelay: "120ms" }} />
      <path className="sg" d="m13 23 9-6 8 3 11-8" />
      <circle className="g" cx="41" cy="12" r="2.8" />
    </>
  ),
  rules: (
    <>
      {shadow}
      <path className="p" d="M28 5.5 44 11v13.5c0 10-6.8 17.6-16 21.5-9.2-3.9-16-11.5-16-21.5V11Z" />
      <path className="m" d="M28 10.5 39.5 14.6v10c0 7.4-4.8 13-11.5 16.1-6.7-3.1-11.5-8.7-11.5-16.1v-10Z" opacity=".55" />
      <path className="sw a-draw" d="m21.5 25.5 4.6 4.6 9-9.6" style={{ strokeWidth: 3.4 }} />
    </>
  ),
  audit: (
    <>
      {shadow}
      <rect className="pp" x="9" y="7" width="27" height="37" rx="3" />
      <rect className="p" x="13" y="12" width="12" height="2.8" rx="1.4" />
      <rect className="l" x="13" y="19" width="18" height="2.4" rx="1.2" />
      <rect className="l" x="13" y="24.5" width="15" height="2.4" rx="1.2" />
      <rect className="l" x="13" y="30" width="17" height="2.4" rx="1.2" />
      <g className="a-scan">
        <circle className="l" cx="36" cy="32" r="8" opacity=".75" />
        <circle className="sp" cx="36" cy="32" r="8" style={{ strokeWidth: 3.2 }} />
        <path className="sp" d="m41.8 37.8 5.6 5.6" style={{ strokeWidth: 4.2 }} />
      </g>
    </>
  ),
  practice: (
    <>
      {shadow}
      <rect className="pp" x="12" y="19" width="32" height="27" rx="1.5" />
      <rect className="p" x="9.5" y="16" width="37" height="6" rx="2" />
      <g className="a-pop">
        <rect className="p" x="20.5" y="3.5" width="15" height="14" rx="3.5" />
        <rect className="w" x="26.4" y="6.5" width="3.2" height="8" rx="1" />
        <rect className="w" x="24" y="8.9" width="8" height="3.2" rx="1" />
      </g>
      <rect className="l" x="16" y="26" width="6" height="5" rx="1" />
      <rect className="l" x="34" y="26" width="6" height="5" rx="1" />
      <rect className="l" x="16" y="35" width="6" height="5" rx="1" />
      <rect className="l" x="34" y="35" width="6" height="5" rx="1" />
      <path className="m" d="M24 46V35.5a1.5 1.5 0 0 1 1.5-1.5h5a1.5 1.5 0 0 1 1.5 1.5V46Z" />
    </>
  ),
  providers: (
    <>
      {shadow}
      <path className="sp" d="M16 7v11a8 8 0 0 0 16 0V7" style={{ strokeWidth: 3.2 }} />
      <circle className="m" cx="16" cy="7" r="2.6" />
      <circle className="m" cx="32" cy="7" r="2.6" />
      <g className="a-swing">
        <path className="sp" d="M24 26v5.5c0 7.5 5 11 11.5 9.5" style={{ strokeWidth: 3.2 }} />
        <circle className="p" cx="39.5" cy="36.5" r="7.2" />
        <circle className="l" cx="39.5" cy="36.5" r="4" />
        <circle className="p" cx="39.5" cy="36.5" r="1.6" />
      </g>
    </>
  ),
  team: (
    <>
      {shadow}
      <circle className="l" cx="14" cy="19" r="5" />
      <path className="l" d="M5 41a9 9 0 0 1 18 0v2H5Z" />
      <circle className="l" cx="42" cy="19" r="5" />
      <path className="l" d="M33 41a9 9 0 0 1 18 0v2H33Z" />
      <g className="a-bob">
        <circle className="m" cx="28" cy="15.5" r="6.8" />
        <path className="p" d="M15.5 44.5a12.5 12.5 0 0 1 25 0v1H15.5Z" />
      </g>
    </>
  ),
  hours: (
    <>
      {shadow}
      <rect className="pp" x="7" y="10" width="32" height="32" rx="4" />
      <path className="p" d="M11 10h24a4 4 0 0 1 4 4v5H7v-5a4 4 0 0 1 4-4Z" />
      <rect className="d" x="13" y="6.5" width="3" height="7" rx="1.5" />
      <rect className="d" x="30" y="6.5" width="3" height="7" rx="1.5" />
      {[0, 1, 2].map((col) => (
        <rect key={col} className="l" x={12 + col * 7} y="24" width="4.5" height="4" rx="1" />
      ))}
      <rect className="l" x="12" y="32" width="4.5" height="4" rx="1" />
      <circle className="w" cx="39" cy="37" r="10.5" />
      <circle className="sp" cx="39" cy="37" r="9" style={{ strokeWidth: 2.6 }} />
      <path className="sp" d="M39 37v-4.8" style={{ strokeWidth: 2.6 }} />
      <path className="sg a-spin" d="M39 37h5" style={{ strokeWidth: 2.6 }} />
      <circle className="p" cx="39" cy="37" r="1.6" />
    </>
  ),
  prices: (
    <>
      {shadow}
      <g className="a-swing-tag">
        <path className="sp" d="M33.5 9.5c3-4 8.5-3 9 1.5" style={{ strokeWidth: 1.8 }} />
        <path className="p" d="M12.5 26.5 28.6 10.4a3 3 0 0 1 2.2-.9H41a2.5 2.5 0 0 1 2.5 2.5v10.2a3 3 0 0 1-.9 2.2L26.5 40.5a3 3 0 0 1-4.2 0l-9.8-9.8a3 3 0 0 1 0-4.2Z" />
        <circle className="w" cx="36.5" cy="16.5" r="3" />
        <rect className="w" x="20" y="27" width="11" height="2.8" rx="1.4" opacity=".85" transform="rotate(-45 25.5 28.4)" />
      </g>
      <circle className="gd" cx="40" cy="42" r="6" />
      <circle className="g" cx="40" cy="41" r="6" />
    </>
  ),
  tax: (
    <>
      {shadow}
      <path className="p" d="m27 6 19 9.5v3H8v-3Z" />
      {[0, 1, 2, 3].map((index) => (
        <rect key={index} className="m" x={11.5 + index * 8.6} y="21" width="5" height="17" rx="1.2" />
      ))}
      <rect className="p" x="8" y="39" width="38" height="4.5" rx="1.5" />
      <rect className="d" x="6" y="43.5" width="42" height="3.5" rx="1.5" opacity=".55" />
      <g className="a-pop">
        <circle className="g" cx="44" cy="12" r="7.5" />
        <circle className="w" cx="41.6" cy="9.6" r="1.5" />
        <circle className="w" cx="46.4" cy="14.4" r="1.5" />
        <path className="sw" d="m46.6 9.4-5.2 5.2" style={{ strokeWidth: 1.8 }} />
      </g>
    </>
  ),
  look: (
    <>
      {shadow}
      <path className="pp" d="M28 6C15.8 6 7 14.6 7 25.5 7 36 15 44.5 26 44.5c3.4 0 4.6-2 3.4-4.6-1.3-2.9.4-5.4 3.6-5.4H38c6 0 11-4 11-10.5C49 13.8 39.8 6 28 6Z" />
      <circle className="p a-pop" cx="17.5" cy="24.5" r="4" />
      <circle className="g a-pop" cx="23" cy="15" r="4" style={{ animationDelay: "60ms" }} />
      <circle className="r a-pop" cx="33.5" cy="13.5" r="4" style={{ animationDelay: "120ms" }} />
      <circle className="gr a-pop" cx="41" cy="21.5" r="4" style={{ animationDelay: "180ms" }} />
      <circle className="m a-pop" cx="18.5" cy="35" r="3.4" style={{ animationDelay: "240ms" }} />
    </>
  ),
  documents: (
    <>
      {shadow}
      <rect className="l a-fan" x="17" y="7" width="26" height="35" rx="3" />
      <rect className="pp" x="11" y="11" width="27" height="36" rx="3" />
      <path className="p" d="M14 11h21a3 3 0 0 1 3 3v4H11v-4a3 3 0 0 1 3-3Z" />
      <circle className="g" cx="16.5" cy="14.6" r="2" />
      <rect className="l" x="15" y="23" width="13" height="2.4" rx="1.2" />
      <rect className="l" x="15" y="28.5" width="19" height="2.4" rx="1.2" />
      <rect className="l" x="15" y="34" width="16" height="2.4" rx="1.2" />
      <rect className="m" x="25" y="40" width="9" height="3" rx="1.5" />
    </>
  ),
  customise: (
    <>
      {shadow}
      <rect className="pp" x="7" y="8" width="42" height="37" rx="5" />
      {[15.5, 26.5, 37.5].map((y) => (
        <rect key={y} className="l" x="13" y={y - 1.5} width="30" height="3" rx="1.5" />
      ))}
      <circle className="p a-slide" cx="34" cy="15.5" r="4.4" />
      <circle className="g a-slide-back" cx="20" cy="26.5" r="4.4" />
      <circle className="m a-slide" cx="29" cy="37.5" r="4.4" style={{ animationDelay: "80ms" }} />
    </>
  ),
  stock: (
    <>
      {shadow}
      <rect className="m" x="9" y="26" width="19" height="19" rx="2.5" />
      <rect className="p" x="28" y="26" width="19" height="19" rx="2.5" />
      <rect className="l" x="15.5" y="26" width="6" height="7" opacity=".7" />
      <rect className="l" x="34.5" y="26" width="6" height="7" opacity=".6" />
      <g className="a-bob">
        <rect className="pp" x="18" y="8" width="20" height="18" rx="2.5" />
        <rect className="g" x="25" y="8" width="6" height="7" />
      </g>
    </>
  ),
} as const;

export type ArtName = keyof typeof ART;

export function ArtIcon({ name, className = "size-12" }: { name: ArtName; className?: string }) {
  return (
    <svg viewBox="0 0 56 56" aria-hidden="true" className={`art ${className}`}>
      {ART[name]}
    </svg>
  );
}
