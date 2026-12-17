import { type SiteTheme, isSiteTheme } from '../lib/kingdomApi';
import { useEffect, useRef, useState } from 'react';

/**
 * Christmas season decorations. Shown automatically from 1 December to 6 January.
 * For testing: add ?xmas=1 to the URL to force it on, ?xmas=0 to force it off.
 */
/** Last theme chosen in the admin page, cached so the first paint (index.html) can use it. */
export const THEME_CACHE_KEY = 'kd2676-theme';

export function readCachedTheme(): SiteTheme {
  try {
    const saved = localStorage.getItem(THEME_CACHE_KEY);
    if (isSiteTheme(saved)) return saved;
  } catch {
    /* storage blocked */
  }
  return 'auto';
}

export function cacheTheme(theme: SiteTheme) {
  try {
    localStorage.setItem(THEME_CACHE_KEY, theme);
  } catch {
    /* storage blocked */
  }
}

/** Whether the Christmas look is on: ?xmas=1/0 wins, then the admin's theme, then the calendar for 'auto'. */
export function isChristmasActive(theme: SiteTheme, now = new Date()): boolean {
  if (typeof window !== 'undefined') {
    const force = new URLSearchParams(window.location.search).get('xmas');
    if (force === '1') return true;
    if (force === '0') return false;
  }
  if (theme === 'christmas') return true;
  if (theme === 'default') return false;
  return isChristmasSeason(now);
}

/** 1 December - 6 January. */
export function isChristmasSeason(now = new Date()): boolean {
  const month = now.getMonth(); // 0 = January
  const day = now.getDate();
  return month === 11 || (month === 0 && day <= 6);
}

const SNOW_KEY = 'kd2676-snow';

/** Snow on/off, remembered in localStorage. On by default unless the visitor prefers reduced motion. */
export function useSnowSetting(): [boolean, () => void] {
  const [on, setOn] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(SNOW_KEY);
      if (saved !== null) return saved === '1';
    } catch {
      /* storage blocked */
    }
    return !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  });
  const toggle = () =>
    setOn((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SNOW_KEY, next ? '1' : '0');
      } catch {
        /* storage blocked */
      }
      return next;
    });
  return [on, toggle];
}

type Flake = { x: number; y: number; r: number; speed: number; drift: number; phase: number; alpha: number };

/** Light snowfall drawn on one fixed canvas. Pauses while the tab is hidden. */
export function Snowfall() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    let width = 0;
    let height = 0;
    let flakes: Flake[] = [];
    let frame = 0;
    let last = performance.now();

    const makeFlake = (anywhere: boolean): Flake => ({
      x: Math.random() * width,
      y: anywhere ? Math.random() * height : -10,
      r: 0.8 + Math.random() * 2.4,
      speed: 18 + Math.random() * 42,
      drift: 8 + Math.random() * 22,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.35 + Math.random() * 0.55,
    });

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.round(Math.min(140, Math.max(40, (width * height) / 14000)));
      flakes = Array.from({ length: count }, () => makeFlake(true));
    };

    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = '#ffffff';
      for (const f of flakes) {
        f.y += f.speed * dt;
        f.phase += dt * 0.8;
        f.x += Math.sin(f.phase) * f.drift * dt;
        if (f.y > height + 10 || f.x < -10 || f.x > width + 10) Object.assign(f, makeFlake(false));
        ctx.globalAlpha = f.alpha;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      frame = requestAnimationFrame(draw);
    };

    const onVisibility = () => {
      cancelAnimationFrame(frame);
      if (!document.hidden) {
        last = performance.now();
        frame = requestAnimationFrame(draw);
      }
    };

    resize();
    frame = requestAnimationFrame(draw);
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  return <canvas ref={canvasRef} className="xmas-snow" aria-hidden="true" />;
}

const BULB_COLORS = ['red', 'gold', 'green', 'blue'];

/** A string of twinkling lights hung along the top of the header. */
export function XmasLights({ count = 28 }: { count?: number }) {
  return (
    <div className="xmas-lights" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <i key={i} className={`bulb ${BULB_COLORS[i % BULB_COLORS.length]}`} style={{ animationDelay: `${(i % 7) * 0.35}s` }} />
      ))}
    </div>
  );
}

/** Santa hat placed on top of an avatar (parent must be position: relative). */
export function SantaHat() {
  return (
    <svg className="xmas-hat" viewBox="0 0 64 52" aria-hidden="true">
      <path d="M8 40 C14 18 30 4 46 8 C54 10 58 18 60 26 C52 20 44 20 40 24 C46 30 50 36 52 40 Z" fill="#dc2626" />
      <path d="M40 24 C44 20 52 20 60 26" fill="none" stroke="#991b1b" strokeWidth="1.5" opacity="0.5" />
      <rect x="4" y="38" width="52" height="11" rx="5.5" fill="#f8fafc" />
      <circle cx="59" cy="28" r="5.5" fill="#f8fafc" />
    </svg>
  );
}

interface XmasGreetingProps {
  lang: 'vi' | 'en';
  snowOn: boolean;
  onToggleSnow: () => void;
}

/** Greeting line for the header footer, with the snow switch. */
export function XmasGreeting({ lang, snowOn, onToggleSnow }: XmasGreetingProps) {
  const vi = lang === 'vi';
  return (
    <div className="xmas-greeting">
      <span className="xmas-greeting-text">
        <span aria-hidden="true">🎄</span>
        {vi ? 'Giáng sinh an lành & năm mới thắng lớn từ KD 2676!' : 'Merry Christmas & a victorious New Year from KD 2676!'}
      </span>
      <button
        type="button"
        className={`xmas-snow-toggle ${snowOn ? 'on' : ''}`}
        onClick={onToggleSnow}
        aria-pressed={snowOn}
        title={vi ? 'Bật/tắt tuyết rơi' : 'Toggle snowfall'}
      >
        <span aria-hidden="true">❄</span>
        {snowOn ? (vi ? 'Tắt tuyết' : 'Snow off') : vi ? 'Bật tuyết' : 'Snow on'}
      </button>
    </div>
  );
}
