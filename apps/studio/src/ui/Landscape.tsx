/** A cut-paper view of the Beijiang valley. Shared by the cover and current trip rail. */
export function Landscape() {
  return (
    <svg
      className="landscape"
      aria-hidden="true"
      viewBox="0 0 760 350"
      preserveAspectRatio="xMaxYMid slice"
    >
      <defs>
        <pattern id="pines" width="36" height="34" patternUnits="userSpaceOnUse">
          <path fill="#204f43" d="m0 34 8-24 7 24Zm15 0L25 0l10 34Z" />
        </pattern>
        <pattern id="ripple" width="100" height="27" patternUnits="userSpaceOnUse">
          <path d="M8 3h42m4 12h24M19 22h11" stroke="#b9dbbd" strokeWidth="2" opacity=".6" />
        </pattern>
        <pattern id="span" width="47" height="100" patternUnits="userSpaceOnUse" y="208">
          <path fill="#ecddae" d="M0 100V0h47v100h-6V34a17.5 17.5 0 1 0-35 0v66Z" />
        </pattern>
        <filter id="paper">
          <feTurbulence
            type="fractalNoise"
            baseFrequency=".62"
            numOctaves="3"
            stitchTiles="stitch"
          />
        </filter>
      </defs>
      <path fill="#f6efd9" d="M0 0h760v350H0z" />
      <circle cx="474" cy="100" r="61" fill="#f49751" />
      <path
        fill="#fffaf0"
        d="M103 78h190q-22-5-42-5-12-29-42-14-27-31-60 10ZM461 89h186l-32-11q-21-29-50-8-23-8-41 10Z"
      />
      <path
        fill="#bed3ad"
        d="M0 233 86 208Q130 138 192 173L250 105Q270 89 290 111L341 157Q352 159 380 136T416 133L455 170Q493 183 555 118T670 98L760 125V295H0Z"
      />
      <path
        fill="#90b79b"
        d="M50 241Q112 213 144 164T191 151L217 183Q240 214 283 193L352 128Q372 100 399 156L456 206 562 168 632 117 760 134V300H0Z"
      />
      <path
        d="M760 13Q735 0 717 31L690 87Q680 102 662 71 636 18 613 72L588 132Q583 153 555 138T510 163L459 227H760Z"
        fill="#548b76"
      />
      <path d="M757 19 711 123 679 143 656 110 639 165 608 161 562 224H760V19Z" fill="#2b6458" />
      <path
        fill="#699d7b"
        d="M23 264Q62 229 135 222L235 154Q255 142 277 183L313 232 358 252 392 258Z"
      />
      <path fill="#77bdaa" d="M0 236H760V350H0z" />
      <path fill="url(#ripple)" d="M0 236H760V350H0z" />
      <path
        fill="#fff2cb"
        d="M440 236h82l-13 5-62 1Zm-41 13h101l-19 5h-61Zm14 13h63l-21 4Zm-12 17h50l-27 2Z"
      />
      <path d="M170 205h547v55H170Z" fill="url(#span)" />
      <path d="M170 208h550" stroke="#294f43" strokeWidth="7" />
      <g fill="#ef7545" stroke="#173f36" strokeWidth="2">
        {[290, 356, 422].map((x) => (
          <g key={x} transform={`translate(${x} 187)`}>
            <rect x="0" y="0" rx="4" width="64" height="17" />
            <path d="M0 4h63v8H0Z" fill="#ffe4a7" stroke="none" />
            <path d="M8 4v8m10-8v8m10-8v8m10-8v8m10-8v8m10-8v8" />
          </g>
        ))}
        <path d="M488 204v-17h34l18 13v4Z" />
        <path d="M514 190h8l8 7h-16Z" fill="#f9eccb" />
      </g>
      <path fill="#327562" d="M0 231Q58 210 116 214T226 181Q260 177 302 230T410 276L0 323Z" />
      <path fill="#224f43" d="M760 126Q710 115 670 186T565 243L477 286 760 277Z" />
      <path
        fill="#183f37"
        d="M760 220 626 281 589 288 567 308 442 350H760ZM0 250Q88 242 176 292T337 350H0Z"
      />
      <path d="M606 315v-20l14-42 11 36 13-63 19 58 28-100 24 75 28-120 23 98v80Z" fill="#183f37" />
      <path d="M338 317h45l-10 7h-27Z" fill="#9e482f" />
      <path fill="#fff4d3" d="M359 314h-17l17-25Zm3 0v-19l11 19Z" />
      <path
        d="M327 69q8-2 14 6 4-10 14-10m-49 25q5-3 10 3 5-7 11-6m69-42q6 0 10 5 3-8 11-7"
        fill="none"
        stroke="#2c5141"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path filter="url(#paper)" opacity=".14" d="M0 0h760v350H0z" />
    </svg>
  );
}
