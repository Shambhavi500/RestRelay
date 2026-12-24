/** Every drawing on the site. They are decoration; the words carry the meaning. */

const ICONS = {
  home: "M4 15 16 5l12 10M7 13v14h7v-8h4v8h7V13",
  walk: "M5 27h6c4 0 4-7 8-7h3a5 5 0 0 0 0-10h-8M9 5a4 4 0 0 1 4 4c0 3-4 7-4 7s-4-4-4-7a4 4 0 0 1 4-4z",
  seat: "M9 4v14h14V4M9 11h14M6 18h20v4H6zM8 22v6M24 22v6",
  offer: "M5 13h22v15H5zM5 13 7 5h18l2 8M12 28v-8h8v8",
  help: "M11 12a5 5 0 1 1 7 4.5c-1.5.8-2 1.8-2 3.5M16 25v.5M16 3a13 13 0 1 0 0 26 13 13 0 0 0 0-26z",
  size: "M3 26 11 6l8 20M6 19h10M20 26l4.5-12L29 26M21.5 22h6",
  print: "M9 12V4h14v8M9 23H4V12h24v11h-5M9 18h14v10H9z",
  speak: "M5 12v8h5l7 6V6l-7 6zM21 12a6 6 0 0 1 0 8M24 8a11 11 0 0 1 0 16",
  stop: "M8 8h16v16H8z",
  clock: "M16 3a13 13 0 1 0 0 26 13 13 0 0 0 0-26zM16 9v8l5 3",
  tick: "M6 17l7 7L26 9",
  cross: "M8 8l16 16M24 8L8 24",
  warning: "M16 4 30 28H2zM16 13v7M16 24v.5",
  again: "M26 16a10 10 0 1 1-3-7M24 3v7h-7",
  back: "M19 6 9 16l10 10",
  message: "M4 6h24v17H15l-7 6v-6H4z",
  stairs: "M4 27h6v-6h6v-6h6V9h6",
  ramp: "M3 25h26M3 25 27 12v13",
  key: "M20 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM14 18 4 28M8 24l4 4",
} as const;

export type IconName = keyof typeof ICONS;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className="icon" viewBox="0 0 32 32" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

/** Awning colour, sign and wall for each kind of place. */
const SHOPS: Record<string, { awning: string; sign: string }> = {
  bakery: { awning: "#c8641b", sign: "M4 13c0-5 4-7 8-7s8 2 8 7v6H4zM9 10v3M12 9v4M15 10v3" },
  tailor: {
    awning: "#8c2f5b",
    sign: "M7 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM17 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM8.5 15.5 16 4M15.5 15.5 8 4",
  },
  pharmacy: { awning: "#0b6b4f", sign: "M9 4h6v5h5v6h-5v5H9v-5H4V9h5z" },
  library: {
    awning: "#1f5b86",
    sign: "M12 6C9 4 6 4 4 5v13c2-1 5-1 8 1 3-2 6-2 8-1V5c-2-1-5-1-8 1zM12 6v13",
  },
  "tea stall": {
    awning: "#b3341f",
    sign: "M5 8h11v6a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM16 9h2a2.5 2.5 0 0 1 0 5h-2M9 2v3M12 2v3",
  },
  market: { awning: "#3f7a24", sign: "M3 10h18l-2 9H5zM8 10l3-6M16 10l-3-6" },
  "post office": { awning: "#a81e1e", sign: "M3 6h18v12H3zM3 7l9 7 9-7" },
  "flower shop": {
    awning: "#a23a78",
    sign: "M12 13V21M12 9a2 2 0 1 0 0 .01M12 7c-3-5 3-5 0 0M10 9c-5-3-5 3 0 0M14 9c5-3 5 3 0 0M12 11c-3 5 3 5 0 0",
  },
  "health centre": {
    awning: "#1d6f7a",
    sign: "M12 20C5 15 3 11 4.5 7.5 6 4.5 10 4.5 12 8c2-3.5 6-3.5 7.5-.5C21 11 19 15 12 20z",
  },
};
const UNKNOWN = { awning: "#5b665f", sign: "M8 9a4 4 0 1 1 5 4c-1 .5-1 1-1 2M12 19v.5" };

function Shopfront({ label }: { label: string }) {
  const shop = SHOPS[label.toLowerCase()] ?? UNKNOWN;
  return (
    <>
      <path d="M8 28h64v46H8z" fill="#fff" stroke="#17211c" strokeWidth="2.5" />
      <path d="M8 28h64v7H8z" fill="#d5ddd7" />
      <path
        d="M10 12h60l6 18a6 6 0 0 1-12 0 6 6 0 0 1-12 0 6 6 0 0 1-12 0 6 6 0 0 1-12 0 6 6 0 0 1-12 0 6 6 0 0 1-12 0z"
        fill={shop.awning}
        stroke="#17211c"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <path d="M22 12h9l-3 18a6 6 0 0 1-12 0zM49 12h9l6 18a6 6 0 0 1-12 0z" fill="#fff" />
      <g transform="translate(22 37) scale(1.5)">
        <path
          d={shop.sign}
          fill="none"
          stroke={shop.awning}
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    </>
  );
}

function GateArt() {
  return (
    <>
      <path d="M8 24h14v50H8zM58 24h14v50H58z" fill="#e0a800" stroke="#17211c" strokeWidth="2.5" />
      <path d="M5 16h20v9H5zM55 16h20v9H55z" fill="#ffc72c" stroke="#17211c" strokeWidth="2.5" />
      <path
        d="M22 40q18-22 36 0M22 40v34M31 33v41M40 30v44M49 33v41M58 40v34M22 58h36"
        fill="none"
        stroke="#0b4b39"
        strokeWidth="3.5"
      />
    </>
  );
}

export function PlacePicture({ label }: { label: string }) {
  return (
    <svg className="place-picture" viewBox="0 0 80 80" aria-hidden="true">
      {label.toLowerCase() === "gate" ? <GateArt /> : <Shopfront label={label} />}
      <path d="M2 75h76" stroke="#17211c" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

function Tree({ x, y, size }: { x: number; y: number; size: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`}>
      <path d="M-6 0-3-70h7L8 0z" fill="#6d4a2f" />
      <path
        d="M0-160c30-6 52 14 50 38 18 14 12 48-16 50C18-56-24-54-38-70c-26-4-30-36-12-48-4-26 22-46 50-42z"
        fill="#2f7a4d"
      />
      <path d="M2-60c18 0 24-4 32-12 28-2 34-36 16-50 1-14-6-27-18-33 14 40 4 80-30 95z" fill="#1f5f3a" />
    </g>
  );
}

function StreetShop(props: { x: number; label: string; height: number; wall: string }) {
  const { x, label, height, wall } = props;
  const top = 330 - height;
  return (
    <g>
      <path d={`M${x} ${top}h170v${height}H${x}z`} fill={wall} />
      <path d={`M${x + 120} ${top}h50v${height}h-50z`} fill="#17211c" opacity=".08" />
      <path d={`M${x + 18} ${top + 20}h38v44h-38zM${x + 112} ${top + 20}h38v44h-38z`} fill="#5f7f8c" />
      <path d={`M${x + 18} ${top + 20}h38v12h-38zM${x + 112} ${top + 20}h38v12h-38z`} fill="#46636f" />
      <svg x={x + 5} y={170} width="160" height="164" viewBox="4 8 74 68">
        <Shopfront label={label} />
      </svg>
    </g>
  );
}

/** The opening picture: a street with somewhere to sit, and a milestone. */
export function StreetScene() {
  return (
    <svg
      className="scene"
      viewBox="0 0 1200 430"
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#8cc9e6" />
          <stop offset="1" stopColor="#e4f3f5" />
        </linearGradient>
      </defs>
      <path d="M0 0h1200v430H0z" fill="url(#sky)" />
      <circle cx="985" cy="84" r="42" fill="#ffd95e" />
      <path
        d="M0 330V190h90v-40h70v60h110V130h60v80h120v-50h100v60h140V140h70v70h120v-50h90v60h110V170h120v160z"
        fill="#b5d5dc"
      />
      <Tree x={70} y={334} size={1.15} />
      <StreetShop x={160} label="Bakery" height={250} wall="#f0c987" />
      <StreetShop x={345} label="Tailor" height={215} wall="#d8a7a0" />
      <Tree x={590} y={334} size={0.95} />
      <StreetShop x={690} label="Library" height={235} wall="#c9d6b4" />
      <StreetShop x={875} label="Pharmacy" height={205} wall="#f3e3b6" />
      <Tree x={1120} y={334} size={1.25} />
      <path d="M0 330h1200v52H0z" fill="#e3ddd0" />
      <path d="M0 330h1200v5H0z" fill="#c6beac" />
      <path d="M0 382h1200v48H0z" fill="#4a5450" />
      <path d="M0 382h1200v8H0z" fill="#a39c8c" />
      <path d="M20 412h90M190 412h90M360 412h90M530 412h90M700 412h90M870 412h90M1040 412h90" stroke="#fff" strokeWidth="5" />

      <ellipse cx="600" cy="374" rx="150" ry="7" fill="#17211c" opacity=".18" />
      <path d="M492 372v-48M708 372v-48M492 330l-12-66M708 330l12-66" stroke="#17211c" strokeWidth="9" strokeLinecap="round" />
      <path d="M476 262h248v15H476zM480 284h240v15H480z" fill="#0f6a4e" />
      <path d="M476 262h248v5H476zM480 284h240v5H480z" fill="#2a8f6e" />
      <path d="M470 318h260v15H470z" fill="#0b4b39" />
      <path d="M470 318h260v5H470z" fill="#2a8f6e" />
      <path d="M640 318v-34h48v34z" fill="#b3341f" />
      <path d="M640 294h48v7h-48z" fill="#ffc72c" />
      <path d="M650 284c0-22 28-22 28 0" fill="none" stroke="#7d2113" strokeWidth="5" />
      <path d="M748 373 724 276c-4-16 16-22 22-8" fill="none" stroke="#6d4a2f" strokeWidth="7" strokeLinecap="round" />

      <ellipse cx="318" cy="374" rx="52" ry="6" fill="#17211c" opacity=".18" />
      <path d="M276 374v-66a42 42 0 0 1 84 0v66z" fill="#fff" stroke="#17211c" strokeWidth="3" />
      <path d="M277.5 306a40.5 40.5 0 0 1 81 0v4h-81z" fill="#ffc72c" />
      <path d="M342 374v-70c0-14-6-24-14-30 18 2 32 18 32 34v66z" fill="#17211c" opacity=".1" />
      <text x="318" y="300" textAnchor="middle" fontSize="22" fontWeight="800" fill="#17211c">
        Seat
      </text>
      <text x="318" y="342" textAnchor="middle" fontSize="33" fontWeight="800" fill="#17211c">
        130
      </text>
      <text x="318" y="363" textAnchor="middle" fontSize="16" fontWeight="600" fill="#17211c">
        metres
      </text>
    </svg>
  );
}

/** A stick-free picture of three waiting seats, for empty lists. */
export function BenchPicture() {
  return (
    <svg className="bench-picture" viewBox="0 0 240 110" aria-hidden="true">
      <path d="M30 100V56M210 100V56M30 62 20 12M210 62l10-50" stroke="#17211c" strokeWidth="7" strokeLinecap="round" />
      <path d="M16 10h208v12H16zM20 29h200v12H20z" fill="#0f6a4e" />
      <path d="M12 54h216v13H12z" fill="#0b4b39" />
      <path d="M2 103h236" stroke="#17211c" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}
