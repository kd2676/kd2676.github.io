import { memo } from 'react';

/**
 * Original moonlit winter scene for the Christmas season: night sky with aurora, snowy
 * mountains, a medieval castle with lit windows, pine forests and a decorated Christmas tree.
 * Pure SVG (no external images), fixed behind the page content.
 */

// Small deterministic pseudo-random generator so the scene looks the same on every render.
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const STARS = (() => {
  const r = rng(7);
  return Array.from({ length: 90 }, () => ({
    x: r() * 1600,
    y: r() * 420,
    s: 0.6 + r() * 1.6,
    o: 0.35 + r() * 0.6,
    d: r() * 4,
  }));
})();

type Pine = { x: number; y: number; h: number };

function pineRow(seed: number, count: number, y0: number, yJitter: number, hMin: number, hMax: number, x0 = -40, x1 = 1640): Pine[] {
  const r = rng(seed);
  const step = (x1 - x0) / count;
  return Array.from({ length: count }, (_, i) => ({
    x: x0 + i * step + r() * step * 0.8,
    y: y0 + r() * yJitter,
    h: hMin + r() * (hMax - hMin),
  }));
}

const FAR_PINES = pineRow(11, 46, 640, 30, 34, 60);
const NEAR_PINES = [
  ...pineRow(23, 9, 820, 40, 120, 190, -60, 520),
  ...pineRow(29, 6, 830, 40, 110, 170, 1080, 1380),
];

function PineTree({ x, y, h, fill, snow }: Pine & { fill: string; snow: string }) {
  const w = h * 0.5;
  const tiers = 3;
  const parts = [];
  for (let i = 0; i < tiers; i++) {
    const top = y - h + (i * h) / (tiers + 0.6);
    const bottom = y - h * 0.12 - ((tiers - 1 - i) * h) / 6.5;
    const half = (w / 2) * (0.6 + (i * 0.4) / (tiers - 1));
    parts.push(
      <g key={i}>
        <path d={`M${x} ${top} L${x + half} ${bottom} L${x - half} ${bottom} Z`} fill={fill} />
        <path
          d={`M${x} ${top} L${x + half * 0.45} ${top + (bottom - top) * 0.45} Q${x} ${top + (bottom - top) * 0.36} ${x - half * 0.45} ${top + (bottom - top) * 0.45} Z`}
          fill={snow}
        />
      </g>,
    );
  }
  return (
    <g>
      <rect x={x - h * 0.035} y={y - h * 0.14} width={h * 0.07} height={h * 0.14} fill="#1b1410" />
      {parts}
    </g>
  );
}

const ORNAMENT_COLORS = ['#ef4444', '#fbbf24', '#38bdf8', '#f472b6', '#22c55e'];

function ChristmasTree({ x, y, h }: { x: number; y: number; h: number }) {
  const r = rng(41);
  const w = h * 0.62;
  const tiers = 4;
  const ornaments: { cx: number; cy: number; c: string; d: number }[] = [];
  const shapes = [];
  for (let i = 0; i < tiers; i++) {
    const top = y - h + (i * h) / (tiers + 0.4);
    const bottom = y - h * 0.08 - ((tiers - 1 - i) * h) / 8;
    const half = (w / 2) * (0.45 + (i * 0.55) / (tiers - 1));
    shapes.push(<path key={i} d={`M${x} ${top} L${x + half} ${bottom} L${x - half} ${bottom} Z`} fill="#123a2c" />);
    shapes.push(
      <path
        key={`s${i}`}
        d={`M${x - half} ${bottom} Q${x} ${bottom - 10} ${x + half} ${bottom} L${x + half - 6} ${bottom + 4} Q${x} ${bottom - 4} ${x - half + 6} ${bottom + 4} Z`}
        fill="#dbe7f5"
        opacity="0.9"
      />,
    );
    const n = 3 + i * 2;
    for (let k = 0; k < n; k++) {
      const t = 0.35 + r() * 0.6;
      const yy = top + (bottom - top) * t;
      const span = half * t * 0.85;
      ornaments.push({ cx: x - span + r() * span * 2, cy: yy, c: ORNAMENT_COLORS[(i + k) % ORNAMENT_COLORS.length], d: r() * 3 });
    }
  }
  return (
    <g>
      <rect x={x - h * 0.05} y={y - h * 0.1} width={h * 0.1} height={h * 0.1} fill="#2a1d14" />
      {shapes}
      {ornaments.map((o, i) => (
        <circle key={i} className="xmas-ornament" cx={o.cx} cy={o.cy} r={h * 0.016} fill={o.c} style={{ animationDelay: `${o.d}s` }} />
      ))}
      <path
        className="xmas-tree-star"
        d={`M${x} ${y - h - 16} l5 11 12 1 -9 8 3 12 -11 -6 -11 6 3 -12 -9 -8 12 -1 Z`}
        fill="#fde047"
      />
      {/* presents */}
      <rect x={x - 46} y={y - 20} width="26" height="20" rx="2" fill="#dc2626" />
      <rect x={x - 35} y={y - 20} width="4" height="20" fill="#fde68a" />
      <rect x={x + 18} y={y - 16} width="22" height="16" rx="2" fill="#2563eb" />
      <rect x={x + 27} y={y - 16} width="4" height="16" fill="#e0f2fe" />
    </g>
  );
}

function Castle({ x, y }: { x: number; y: number }) {
  // Castle silhouette sitting on a hill; (x, y) = bottom centre.
  const stone = '#1a2740';
  const roof = '#22324f';
  const snow = '#d6e2f1';
  const lit = '#fcd34d';
  const tower = (tx: number, w: number, h: number, key: string) => (
    <g key={key}>
      <rect x={tx - w / 2} y={y - h} width={w} height={h} fill={stone} />
      <path d={`M${tx - w / 2 - 6} ${y - h} L${tx} ${y - h - w * 1.2} L${tx + w / 2 + 6} ${y - h} Z`} fill={roof} />
      <path d={`M${tx} ${y - h - w * 1.2} L${tx - w * 0.22} ${y - h - w * 0.75} L${tx + w * 0.22} ${y - h - w * 0.75} Z`} fill={snow} />
      <path d={`M${tx} ${y - h - w * 1.2} v-18`} stroke="#94a3b8" strokeWidth="1.5" />
      <path className="xmas-banner" d={`M${tx} ${y - h - w * 1.2 - 18} l16 4 -16 5 Z`} fill="#dc2626" />
      <rect x={tx - 4} y={y - h + 22} width="8" height="13" rx="4" fill={lit} className="xmas-window" />
    </g>
  );
  return (
    <g>
      {/* curtain wall with battlements */}
      <rect x={x - 150} y={y - 70} width={300} height={70} fill={stone} />
      {Array.from({ length: 13 }, (_, i) => (
        <rect key={i} x={x - 150 + i * 24} y={y - 82} width="14" height="12" fill={stone} />
      ))}
      <rect x={x - 150} y={y - 72} width={300} height="4" fill={snow} opacity="0.85" />
      {/* keep */}
      <rect x={x - 46} y={y - 150} width={92} height={150} fill={stone} />
      {Array.from({ length: 5 }, (_, i) => (
        <rect key={i} x={x - 46 + i * 20} y={y - 162} width="12" height="12" fill={stone} />
      ))}
      <rect x={x - 46} y={y - 152} width={92} height="4" fill={snow} opacity="0.85" />
      {tower(x - 150, 40, 130, 'l')}
      {tower(x + 150, 40, 130, 'r')}
      {tower(x, 34, 215, 'c')}
      {/* gate and windows */}
      <path d={`M${x - 18} ${y} v-34 a18 18 0 0 1 36 0 v34 Z`} fill="#0b1220" />
      {[
        [x - 28, y - 120],
        [x + 20, y - 120],
        [x - 28, y - 90],
        [x + 20, y - 90],
        [x - 100, y - 46],
        [x + 92, y - 46],
      ].map(([wx, wy], i) => (
        <rect key={i} className="xmas-window" x={wx} y={wy} width="8" height="12" rx="4" fill={lit} style={{ animationDelay: `${i * 0.7}s` }} />
      ))}
    </g>
  );
}

function WinterSceneSvgInner() {
  return (
      <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice">
        <defs>
          <linearGradient id="xb-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#050a17" />
            <stop offset="0.55" stopColor="#0d1b33" />
            <stop offset="1" stopColor="#1c3152" />
          </linearGradient>
          <radialGradient id="xb-moon-glow">
            <stop offset="0" stopColor="#e0f2fe" stopOpacity="0.45" />
            <stop offset="1" stopColor="#e0f2fe" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="xb-aurora" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#22c55e" stopOpacity="0" />
            <stop offset="0.35" stopColor="#34d399" stopOpacity="0.55" />
            <stop offset="0.7" stopColor="#22d3ee" stopOpacity="0.4" />
            <stop offset="1" stopColor="#a78bfa" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="xb-snow" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#9fb4cf" />
            <stop offset="1" stopColor="#5f7696" />
          </linearGradient>
          <linearGradient id="xb-mtn" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#2b3f63" />
            <stop offset="1" stopColor="#16243d" />
          </linearGradient>
          <filter id="xb-blur" x="-20%" y="-50%" width="140%" height="200%">
            <feGaussianBlur stdDeviation="18" />
          </filter>
          <radialGradient id="xb-window-glow">
            <stop offset="0" stopColor="#fbbf24" stopOpacity="0.35" />
            <stop offset="1" stopColor="#fbbf24" stopOpacity="0" />
          </radialGradient>
        </defs>

        <rect width="1600" height="900" fill="url(#xb-sky)" />

        {/* aurora */}
        <g filter="url(#xb-blur)" className="xmas-aurora">
          <path d="M-50 210 C250 120 480 260 760 170 C1020 90 1250 220 1650 120 L1650 190 C1250 290 1020 160 760 240 C480 330 250 190 -50 280 Z" fill="url(#xb-aurora)" />
        </g>

        {/* stars */}
        {STARS.map((s, i) => (
          <circle key={i} className="xmas-star" cx={s.x} cy={s.y} r={s.s} fill="#fff" opacity={s.o} style={{ animationDelay: `${s.d}s` }} />
        ))}

        {/* moon */}
        <circle cx="1300" cy="140" r="120" fill="url(#xb-moon-glow)" />
        <circle cx="1300" cy="140" r="44" fill="#f1f5f9" />
        <circle cx="1286" cy="128" r="8" fill="#dbe3ec" />
        <circle cx="1314" cy="156" r="5" fill="#dbe3ec" />

        {/* far mountains */}
        <path d="M-20 600 L140 430 L250 520 L400 360 L560 540 L700 450 L860 590 L1000 420 L1150 560 L1290 400 L1450 530 L1620 440 L1620 700 L-20 700 Z" fill="url(#xb-mtn)" />
        <path d="M400 360 L452 420 L430 414 L410 432 L388 412 L352 416 Z M1000 420 L1046 470 L1024 466 L1004 480 L984 464 L958 468 Z M1290 400 L1338 452 L1316 448 L1296 464 L1276 448 L1246 452 Z M140 430 L180 472 L160 468 L140 480 L124 466 L104 470 Z" fill="#cbd8ea" opacity="0.85" />

        {/* far forest */}
        {FAR_PINES.map((p, i) => (
          <PineTree key={i} {...p} fill="#13263a" snow="#8ea4c0" />
        ))}

        {/* castle hill */}
        <path d="M120 700 C300 600 560 590 760 690 L760 760 L120 760 Z" fill="#7d93b2" />
        <circle cx="440" cy="560" r="170" fill="url(#xb-window-glow)" />
        <Castle x={440} y={640} />

        {/* rolling snow fields */}
        <path d="M-20 720 C220 660 460 700 700 690 C960 680 1180 640 1620 700 L1620 900 L-20 900 Z" fill="url(#xb-snow)" />
        <path d="M-20 800 C300 760 600 820 900 790 C1150 765 1380 800 1620 780 L1620 900 L-20 900 Z" fill="#8299b8" />

        {/* village lights path */}
        <path d="M700 900 C760 840 820 790 900 760" stroke="#c7d6ea" strokeWidth="26" fill="none" opacity="0.35" strokeLinecap="round" />

        {/* near forest */}
        {NEAR_PINES.map((p, i) => (
          <PineTree key={i} {...p} fill="#0d2420" snow="#c9d8ea" />
        ))}

        {/* Christmas tree */}
        <ChristmasTree x={1470} y={860} h={260} />
      </svg>
  );
}

/** The SVG scene alone, also used as the fallback for the 3D scene. */
export const WinterSceneSvg = memo(WinterSceneSvgInner);

export function WinterBackdrop() {
  return (
    <div className="xmas-backdrop" aria-hidden="true">
      <WinterSceneSvg />
      <div className="xmas-backdrop-shade" />
    </div>
  );
}
