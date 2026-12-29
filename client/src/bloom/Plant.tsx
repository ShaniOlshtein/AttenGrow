/* Animated SVG plant: seed → sprout → leaves → bud → opening → full bloom (level 0..12, continuous).
   Four species (the seed is chosen before each session); flower tone by average score; posture by live score. */
import { ReactNode, useId } from "react";
import { useTween } from "./useTween";

export type Species = "sunflower" | "lotus" | "tulip" | "lavender";
export type Mood = "grow" | "still" | "droop" | "sleep";
/** shade of the petals: pale → regular → rich */
export type FlowerTone = "lemon" | "sun" | "gold";

export const SPECIES: Species[] = ["sunflower", "lotus", "tulip", "lavender"];
export const SPECIES_NAME: Record<Species, string> = {
  sunflower: "חמניית שמש",
  lotus: "לוטוס שקט",
  tulip: "צבעוני זוהר",
  lavender: "לבנדר זן",
};
export const SPECIES_HINT: Record<Species, string> = {
  sunflower: "קלאסי וממריץ",
  lotus: "ללמידה עמוקה",
  tulip: "אנרגטי וקצר",
  lavender: "מרתון קריאה",
};

const LEGACY: Record<string, Species> = { fern: "lotus", cactus: "tulip" };
/** Species as sent by the server; names used before the four-seed design are mapped to their successors. */
export const toSpecies = (s: string | null | undefined): Species =>
  SPECIES.includes(s as Species) ? (s as Species) : (LEGACY[s ?? ""] ?? "sunflower");

const STAGE_NAME: Record<string, string> = { seed: "זרע", sprout: "נבט", leaves: "עלים", bud: "ניצן", flower: "פריחה" };

/** level of a fully bloomed plant (the server's BLOOM_LEVEL) */
export const FULL_BLOOM = 12;
/** the petals start to open here: a visual step inside the server's "bud" stage */
export const OPENING_LEVEL = 0.78 * FULL_BLOOM;

export const stageLabel = (stage: string, level: number) =>
  stage === "bud" && level >= OPENING_LEVEL ? "נפתח" : (STAGE_NAME[stage] ?? STAGE_NAME.seed);

type Look = { petals: number; back: number; length: number; width: number; centre: number; centreFill: [string, string]; spark: string };
const LOOK: Record<Species, Look> = {
  sunflower: { petals: 14, back: 14, length: 58, width: 13, centre: 20, centreFill: ["#5b3416", "#3b200c"], spark: "#ffd75c" },
  lotus: { petals: 7, back: 6, length: 60, width: 24, centre: 11, centreFill: ["#ffd24a", "#e59800"], spark: "#ffb3d1" },
  tulip: { petals: 3, back: 0, length: 58, width: 29, centre: 0, centreFill: ["", ""], spark: "#ffb08a" },
  lavender: { petals: 0, back: 0, length: 0, width: 0, centre: 0, centreFill: ["", ""], spark: "#c8b3ff" },
};

/** petal gradient, base → tip */
const PETALS: Record<Species, Record<FlowerTone, [string, string, string]>> = {
  sunflower: {
    lemon: ["#f7d336", "#fbe573", "#fff8b0"],
    sun: ["#ff9f00", "#ffd21f", "#fff07c"],
    gold: ["#e87100", "#ffb300", "#ffe169"],
  },
  lotus: {
    lemon: ["#e58bb0", "#ffb9d3", "#fff0f6"],
    sun: ["#d84f86", "#ff8fb8", "#ffe3ee"],
    gold: ["#b52a68", "#f56a9f", "#ffc9de"],
  },
  tulip: {
    lemon: ["#f08a5e", "#ffb08a", "#ffe6cc"],
    sun: ["#e0432a", "#ff7a52", "#ffd4a8"],
    gold: ["#b9261a", "#f0532f", "#ffb877"],
  },
  lavender: {
    lemon: ["#8a75cf", "#b8a4f3", "#ebe4ff"],
    sun: ["#5d42b8", "#9678ef", "#dfd3ff"],
    gold: ["#43289c", "#7a58e0", "#c6b3ff"],
  },
};

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** smooth 0 → 1 while x goes from a to b */
const ramp = (x: number, a: number, b: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

const petalPath = (l: number, w: number) =>
  `M0 0C${w * 0.55} ${-l * 0.22} ${w * 1.12} ${-l * 0.64} ${w * 0.68} ${-l * 0.92}Q${w * 0.3} ${-l * 1.04} 0 ${-l * 0.98}` +
  `Q${-w * 0.3} ${-l * 1.04} ${-w * 0.68} ${-l * 0.92}C${-w * 1.12} ${-l * 0.64} ${-w * 0.55} ${-l * 0.22} 0 0Z`;

function Leaf({ length: l, bend, light, dark, transform }: { length: number; bend: number; light: string; dark: string; transform: string }) {
  const w = l * 0.28;
  const half = `M0 0C${w} ${-l * 0.26} ${w + bend} ${-l * 0.72} ${bend} ${-l}`;
  return (
    <g className="leaf" transform={transform}>
      <path d={`${half}C${bend - w} ${-l * 0.72} ${-w} ${-l * 0.3} 0 0Z`} fill={light} />
      <path d={`${half}Q${bend * 0.2} ${-l * 0.5} 0 0Z`} fill={dark} />
    </g>
  );
}

/** The flower head around (0,0). size: 0..1 bud growth, open: 0..1 petals opening. */
function FlowerHead({ species, size: b, open, sleep, fill }: { species: Species; size: number; open: number; sleep: number; fill: string }) {
  const look = LOOK[species];
  if (species === "lavender")
    return (
      <>
        {Array.from({ length: 7 }, (_, i) => {
          const y = -i * 13 * b;
          const s = mix(1.05, 0.55, i / 7) * b * (1 - 0.3 * sleep);
          return (
            <g key={i}>
              {[-1, 1].map((side) => (
                <ellipse key={side} cx={side * 9 * s} cy={y} rx={8 * s} ry={10 * s} fill={fill} opacity="0.95"
                  transform={`rotate(${side * 26} ${side * 9 * s} ${y})`} />
              ))}
              <ellipse cx="0" cy={y - 3} rx={6.5 * s} ry={9 * s} fill="#fff" opacity="0.28" />
            </g>
          );
        })}
      </>
    );

  if (species === "tulip") {
    const spread = mix(0.2, 1, open);
    const l = look.length * mix(0.62, 1, open) * b;
    const w = look.width * mix(0.6, 1, open) * b;
    return (
      <>
        <path className="petal" d={petalPath(l, w)} transform={`rotate(${-26 * spread})`} fill={fill} />
        <path className="petal" d={petalPath(l, w)} transform={`rotate(${26 * spread})`} fill={fill} />
        <path className="petal" d={petalPath(l * 1.04, w * 1.05)} fill={fill} stroke="#ffd2a6" strokeOpacity="0.55" />
      </>
    );
  }

  const spread = mix(0.08, 1, open);
  const l = look.length * mix(0.55, 1, open) * b;
  const w = look.width * mix(0.55, 1, open) * b;
  const layer = (n: number, offset: number, scale: number, edge: number) =>
    Array.from({ length: n }, (_, i) => (((i + 0.5) / n) * 2 - 1) * 180 * spread + offset * spread)
      .sort((x, y) => Math.abs(y) - Math.abs(x)) // front petals last
      .map((angle, i) => (
        <path key={`${scale}-${i}`} className="petal" d={petalPath(l * scale, w)} transform={`rotate(${angle})`} fill={fill}
          stroke="#fff" strokeOpacity={edge} strokeWidth="0.9" />
      ));
  const c = look.centre * ramp(open, 0.32, 0.85);
  return (
    <>
      {layer(look.back, 180 / look.back, 1.06, 0.35)}
      {layer(look.petals, 0, 0.96, 0.5)}
      {c > 0 && (
        <>
          <circle r={c} fill={look.centreFill[0]} />
          <circle r={c * 0.68} fill={look.centreFill[1]} />
          {species === "sunflower" &&
            Array.from({ length: 14 }, (_, i) => {
              const a = (i / 14) * 2 * Math.PI;
              return <circle key={i} cx={Math.cos(a) * c * 0.76} cy={Math.sin(a) * c * 0.76} r={c * 0.09} fill="#ffd75c" />;
            })}
        </>
      )}
    </>
  );
}

type Props = {
  level: number;
  species?: Species;
  mood?: Mood;
  color?: FlowerTone;
  size?: number;
  reviving?: boolean;
  label?: string;
  pot?: boolean;
};

const GROUND = 338;
const STEM = 236;
const POSTURE_MS = 1400;
const SPARKS = [[-48, -36], [46, -42], [30, -74], [-32, -70]];

/** level may be fractional (0..FULL_BLOOM): the plant grows continuously, not in jumps. */
export default function Plant({ level, species = "sunflower", mood = "still", color = "sun", size = 160, reviving, label, pot = true }: Props) {
  const id = useId().replace(/:/g, "");
  const petalId = `petal-${id}`;
  const potId = `pot-${id}`;
  const d = useTween(mood === "droop" ? 1 : 0, POSTURE_MS); // bends and straightens gently
  const s = useTween(mood === "sleep" ? 1 : 0, POSTURE_MS);
  const lv = Math.max(0, Math.min(FULL_BLOOM, level));
  const p = lv / FULL_BLOOM;

  // stem: a cubic curve from the soil to the flower head
  const height = p < 0.03 ? 0 : STEM * Math.pow(clamp((p - 0.03) / 0.95), 0.9);
  const k = height / STEM;
  const curve = [
    [150, GROUND],
    [150 - 14 * k, GROUND - height * 0.36],
    [mix(150 + 16 * k, 154, d), GROUND - height * mix(0.7, 1.02, d)],
    [mix(150 + 3 * k, 150 + height * 0.34, d), GROUND - height * mix(1, 0.74, d)],
  ];
  const at = (t: number) =>
    [0, 1].map((i) => (1 - t) ** 3 * curve[0][i] + 3 * (1 - t) ** 2 * t * curve[1][i] + 3 * (1 - t) * t * t * curve[2][i] + t ** 3 * curve[3][i]);
  const [x, y] = curve[3];
  const angle = height ? ((Math.atan2(x - curve[2][0], curve[2][1] - y) * 180) / Math.PI) * 0.9 : 0;
  const stem = `M${curve[0]}C${curve[1]} ${curve[2]} ${curve[3]}`;

  const light = s > 0.5 ? "#82a88d" : "#5ab857";
  const dark = s > 0.5 ? "#648b70" : "#2f8a3e";
  const spark = LOOK[species].spark;
  const seed = 1 - ramp(p, 0.03, 0.1);
  const seedLeaves = ramp(p, 0.03, 0.13) * (1 - ramp(p, 0.44, 0.58));
  const bud = ramp(p, 0.5, 0.8);
  const grownOpen = ramp(p, 0.76, 1);
  const open = grownOpen * (1 - 0.72 * s) * (1 - 0.22 * d);
  const calyx = bud * (1 - ramp(open, 0.5, 0.9));
  const halo = ramp(p, 0.78, 1) * (1 - 0.7 * s) * (1 - 0.5 * d);

  const leaves: ReactNode[] = [];
  if (height)
    for (let i = 0; i < 6; i++) {
      const g = ramp(p, 0.1 + i * 0.1, 0.28 + i * 0.1);
      if (!g) continue;
      const [lx, ly] = at(0.14 + i * 0.115);
      const side = i % 2 ? 1 : -1;
      const l = (68 - i * 6.5) * g;
      leaves.push(
        <Leaf key={i} length={l} bend={side * l * 0.16} light={light} dark={dark}
          transform={`translate(${lx} ${ly}) rotate(${side * (mix(20, 56, g) + d * 44 + s * 18)})`} />,
      );
    }

  return (
    <svg className={`plant mood-${mood}${reviving ? " reviving" : ""}${pot ? "" : " natural"}`} width={size}
      height={(size * (pot ? 400 : 352)) / 300} viewBox={`0 0 300 ${pot ? 400 : 352}`} role="img"
      aria-label={label ?? `צמח בשלב ${Math.floor(lv)}`} data-species={species}>
      <defs>
        <linearGradient id={petalId} x1="0" y1="1" x2="0" y2="0">
          {PETALS[species][color].map((c, i) => (
            <stop key={i} offset={i * 0.5 + (i === 1 ? 0.05 : 0)} stopColor={c} />
          ))}
        </linearGradient>
        {pot && (
          <linearGradient id={potId}>
            <stop stopColor="#f2a27c" />
            <stop offset="1" stopColor="#c95d34" />
          </linearGradient>
        )}
      </defs>
      {pot && (
        <g className="pot">
          <path d="M96 342H204L191 392Q190 398 182 398H118Q110 398 109 392Z" fill={`url(#${potId})`} />
          <rect x="88" y="332" width="124" height="18" rx="9" fill="#f3a682" />
          <ellipse cx="150" cy="337" rx="51" ry="5" fill="#6b442a" />
        </g>
      )}
      <g className="plant-body">
        {seed > 0 && (
          <g className="seed" opacity={seed}>
            <ellipse cx="150" cy="330" rx="14" ry="10.5" fill="#c08046" />
            <path d="M141 327q8-7 17-2" stroke="#f4cb96" strokeWidth="3" fill="none" strokeLinecap="round" />
          </g>
        )}
        {halo > 0 && (
          <g opacity={halo}>
            <circle className="plant-halo" cx={x} cy={y - 6} r={52 + 22 * halo} fill={spark} />
          </g>
        )}
        {height > 0 && (
          <>
            <path className="stem" d={stem} fill="none" stroke={dark} strokeWidth={3 + 2.2 * k} strokeLinecap="round" />
            <path d={stem} fill="none" stroke="#a6e28e" strokeWidth="1.5" strokeLinecap="round" transform="translate(-1.2 0)" />
          </>
        )}
        {leaves}
        {seedLeaves > 0 &&
          [-42, 42].map((a) => (
            <Leaf key={a} length={24 * seedLeaves} bend={a * 0.08} light="#91d973" dark="#5bb552"
              transform={`translate(${x} ${y}) rotate(${angle + a + Math.sign(a) * d * 28})`} />
          ))}
        {bud > 0 && (
          <g className={grownOpen > 0 ? "flower" : "bud"} transform={`translate(${x} ${y}) rotate(${angle})`}>
            <FlowerHead species={species} size={bud} open={open} sleep={s} fill={`url(#${petalId})`} />
            {calyx > 0 && species !== "lavender" && (
              <path transform={`scale(${calyx})`} fill={dark}
                d="M0 5C-15 3-15-12-10-24Q-6-15-4-13Q-2-22 0-28Q2-22 4-13Q6-15 10-24C15-12 15 3 0 5Z" />
            )}
          </g>
        )}
        {halo > 0.25 &&
          SPARKS.map(([dx, dy], i) => (
            <circle key={i} className="plant-spark" cx={x + dx} cy={y + dy} r={3.5 + (i % 2)} fill={spark} />
          ))}
        {mood === "sleep" && (
          <text x={x + 34} y={y - 32} className="zzz" fontSize="25">
            z<tspan dy="-12" fontSize="18">z</tspan>
          </text>
        )}
      </g>
      {!pot && (
        <g className="soil">
          <path d="M108 349Q150 318 192 349Z" fill="#6b442a" />
          <path d="M102 349l-5-14 10 12 2-17 5 19ZM186 349l3-17 5 14 9-10-5 13Z" fill="#4f9f44" />
        </g>
      )}
    </svg>
  );
}
