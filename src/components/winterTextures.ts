import * as THREE from 'three';

/** Procedural noise and canvas textures for the winter scene (no image downloads). */

export function hash2(ix: number, iy: number) {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iy | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function vnoise(x: number, y: number) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

export function fbm(x: number, y: number, octaves = 5) {
  let amp = 0.5;
  let freq = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * vnoise(x * freq, y * freq);
    norm += amp;
    freq *= 2.03;
    amp *= 0.5;
  }
  return sum / norm;
}

export function ridged(x: number, y: number, octaves = 5) {
  let amp = 0.5;
  let freq = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(vnoise(x * freq, y * freq) * 2 - 1);
    sum += amp * n * n;
    norm += amp;
    freq *= 2.1;
    amp *= 0.5;
  }
  return sum / norm;
}

export function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

type Draw = (g: CanvasRenderingContext2D, size: number) => void;

function canvasOf(size: number, draw: Draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d')!, size);
  return c;
}

/** Adds per-pixel grain (signed, in 0–255 units) to a canvas. */
function grain(c: HTMLCanvasElement, amount: number, scale: number, seed = 0) {
  const g = c.getContext('2d')!;
  const img = g.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  for (let y = 0; y < c.height; y++) {
    for (let x = 0; x < c.width; x++) {
      const n = (fbm((x + seed) / scale, (y + seed) / scale, 3) - 0.5) * 2 * amount + (hash2(x + seed, y) - 0.5) * amount * 0.6;
      const i = (y * c.width + x) * 4;
      d[i] = Math.max(0, Math.min(255, d[i] + n));
      d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
      d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
    }
  }
  g.putImageData(img, 0, 0);
}

export class TextureKit {
  private readonly list: THREE.Texture[] = [];
  constructor(private readonly anisotropy: number, private readonly size: number) {}

  private tex(c: HTMLCanvasElement, color: boolean, repeat = true) {
    const t = new THREE.CanvasTexture(c);
    if (color) t.colorSpace = THREE.SRGBColorSpace;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = this.anisotropy;
    this.list.push(t);
    return t;
  }

  dispose() {
    this.list.forEach((t) => t.dispose());
  }

  /** Snow: near-white with faint blue undulation, plus a matching bump map. */
  snow() {
    const s = this.size;
    const map = canvasOf(s, (g) => {
      g.fillStyle = '#f1f5fb';
      g.fillRect(0, 0, s, s);
    });
    grain(map, 10, s / 6, 11);
    const bump = canvasOf(s, (g) => {
      g.fillStyle = '#808080';
      g.fillRect(0, 0, s, s);
    });
    grain(bump, 70, s / 10, 37);
    return { map: this.tex(map, true), bump: this.tex(bump, false) };
  }

  /** Ashlar stone blocks with mortar joints. */
  stone(base = [168, 160, 150]) {
    const s = this.size;
    const r = seeded(5);
    const rows = 8;
    const rh = s / rows;
    const blocks: { x: number; y: number; w: number }[] = [];
    for (let row = 0; row < rows; row++) {
      let x = row % 2 ? -rh * 0.8 : 0;
      while (x < s) {
        const w = rh * (1.3 + r() * 1.1);
        blocks.push({ x, y: row * rh, w });
        x += w;
      }
    }
    const map = canvasOf(s, (g) => {
      g.fillStyle = '#5b5650';
      g.fillRect(0, 0, s, s);
      for (const b of blocks) {
        const v = (r() - 0.5) * 34;
        g.fillStyle = `rgb(${base[0] + v},${base[1] + v},${base[2] + v * 0.9})`;
        g.fillRect(b.x + 2, b.y + 2, b.w - 4, rh - 4);
        if (b.x + b.w > s) g.fillRect(b.x - s + 2, b.y + 2, b.w - 4, rh - 4);
      }
    });
    grain(map, 22, s / 14, 3);
    const bump = canvasOf(s, (g) => {
      g.fillStyle = '#202020';
      g.fillRect(0, 0, s, s);
      for (const b of blocks) {
        g.fillStyle = '#c8c8c8';
        g.fillRect(b.x + 3, b.y + 3, b.w - 6, rh - 6);
        if (b.x + b.w > s) g.fillRect(b.x - s + 3, b.y + 3, b.w - 6, rh - 6);
      }
    });
    grain(bump, 40, s / 20, 9);
    return { map: this.tex(map, true), bump: this.tex(bump, false) };
  }

  /** Overlapping slate shingles. */
  slate() {
    const s = this.size;
    const r = seeded(13);
    const rows = 10;
    const rh = s / rows;
    const map = canvasOf(s, (g) => {
      g.fillStyle = '#22262e';
      g.fillRect(0, 0, s, s);
      for (let row = 0; row < rows; row++) {
        const off = row % 2 ? rh * 0.5 : 0;
        for (let x = -rh; x < s + rh; x += rh) {
          const v = (r() - 0.5) * 22;
          g.fillStyle = `rgb(${62 + v},${70 + v},${84 + v})`;
          g.beginPath();
          g.roundRect(x + off + 1.5, row * rh + 1.5, rh - 3, rh * 1.05, [0, 0, rh * 0.25, rh * 0.25]);
          g.fill();
        }
      }
    });
    grain(map, 14, s / 16, 21);
    return { map: this.tex(map, true) };
  }

  /** Vertical wooden planks. */
  planks(tone = [112, 74, 46]) {
    const s = this.size;
    const r = seeded(17);
    const n = 6;
    const pw = s / n;
    const map = canvasOf(s, (g) => {
      for (let i = 0; i < n; i++) {
        const v = (r() - 0.5) * 26;
        g.fillStyle = `rgb(${tone[0] + v},${tone[1] + v},${tone[2] + v})`;
        g.fillRect(i * pw, 0, pw, s);
        g.strokeStyle = 'rgba(30,18,10,0.55)';
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(i * pw + 1, 0);
        g.lineTo(i * pw + 1, s);
        g.stroke();
        g.strokeStyle = 'rgba(40,24,12,0.18)';
        g.lineWidth = 1;
        for (let k = 0; k < 6; k++) {
          const x = i * pw + r() * pw;
          g.beginPath();
          g.moveTo(x, 0);
          g.bezierCurveTo(x + 4, s * 0.3, x - 4, s * 0.6, x + 2, s);
          g.stroke();
        }
      }
    });
    grain(map, 10, s / 30, 4);
    return { map: this.tex(map, true) };
  }

  /** Cream plaster with a dark timber frame (one wall face per texture). */
  halfTimber() {
    const s = this.size;
    const map = canvasOf(s, (g) => {
      g.fillStyle = '#e8dcc4';
      g.fillRect(0, 0, s, s);
    });
    grain(map, 14, s / 12, 8);
    const g = map.getContext('2d')!;
    g.fillStyle = '#4a3020';
    const t = s * 0.045;
    g.fillRect(0, 0, s, t);
    g.fillRect(0, s - t, s, t);
    g.fillRect(0, s * 0.5 - t / 2, s, t);
    for (const x of [0, s * 0.33, s * 0.66, s - t]) g.fillRect(x, 0, t, s);
    g.lineWidth = t * 0.9;
    g.strokeStyle = '#4a3020';
    g.beginPath();
    g.moveTo(0, s * 0.5);
    g.lineTo(s * 0.33, s);
    g.moveTo(s, s * 0.5);
    g.lineTo(s * 0.66, s);
    g.stroke();
    return { map: this.tex(map, true, false) };
  }

  bark() {
    const s = this.size / 2;
    const r = seeded(23);
    const map = canvasOf(s, (g) => {
      g.fillStyle = '#4a3324';
      g.fillRect(0, 0, s, s);
      for (let i = 0; i < 60; i++) {
        g.strokeStyle = `rgba(${20 + r() * 30},${12 + r() * 20},${8 + r() * 10},0.6)`;
        g.lineWidth = 1 + r() * 3;
        const x = r() * s;
        g.beginPath();
        g.moveTo(x, 0);
        g.lineTo(x + (r() - 0.5) * 10, s);
        g.stroke();
      }
    });
    return { map: this.tex(map, true) };
  }

  /** Heraldic banner with the kingdom number. */
  banner() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 512;
    const g = c.getContext('2d')!;
    g.fillStyle = '#7a1018';
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(256, 0);
    g.lineTo(256, 470);
    g.lineTo(128, 400);
    g.lineTo(0, 470);
    g.closePath();
    g.fill();
    const grad = g.createLinearGradient(0, 0, 256, 0);
    grad.addColorStop(0, 'rgba(0,0,0,0.35)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.08)');
    grad.addColorStop(1, 'rgba(0,0,0,0.35)');
    g.fillStyle = grad;
    g.fill();
    g.strokeStyle = '#d4a93a';
    g.lineWidth = 10;
    g.strokeRect(18, 18, 220, 340);
    g.fillStyle = '#e2b84a';
    g.beginPath();
    g.moveTo(78, 120);
    g.lineTo(98, 70);
    g.lineTo(128, 105);
    g.lineTo(158, 70);
    g.lineTo(178, 120);
    g.closePath();
    g.fill();
    g.font = 'bold 64px Georgia, serif';
    g.textAlign = 'center';
    g.fillText('2676', 128, 240);
    g.font = 'bold 26px Georgia, serif';
    g.fillText('KINGDOM', 128, 290);
    return { map: this.tex(c, true, false) };
  }

  /** Moon disc with craters. */
  moon() {
    const s = 256;
    const c = canvasOf(s, (g) => {
      const grad = g.createRadialGradient(s * 0.45, s * 0.42, s * 0.1, s / 2, s / 2, s / 2);
      grad.addColorStop(0, '#fbfcff');
      grad.addColorStop(1, '#d9dfe9');
      g.fillStyle = grad;
      g.beginPath();
      g.arc(s / 2, s / 2, s / 2 - 1, 0, Math.PI * 2);
      g.fill();
    });
    const g = c.getContext('2d')!;
    const img = g.getImageData(0, 0, s, s);
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const i = (y * s + x) * 4;
        if (img.data[i + 3] === 0) continue;
        const n = fbm(x / 40, y / 40, 4);
        const k = n > 0.56 ? -38 * (n - 0.56) * 4 : 0;
        img.data[i] += k;
        img.data[i + 1] += k;
        img.data[i + 2] += k * 0.8;
      }
    }
    g.putImageData(img, 0, 0);
    return this.tex(c, true, false);
  }

  /** Soft radial glow used for halos, lamp glows and sparks. */
  glow(inner: string, outer: string) {
    const c = canvasOf(128, (g) => {
      const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      grad.addColorStop(0, inner);
      grad.addColorStop(0.22, outer);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, 128, 128);
    });
    return this.tex(c, true, false);
  }

  /** Tear-drop flame for the campfire and torches. */
  flame() {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 128;
    const g = c.getContext('2d')!;
    const grad = g.createRadialGradient(32, 96, 2, 32, 80, 60);
    grad.addColorStop(0, 'rgba(255,250,220,1)');
    grad.addColorStop(0.25, 'rgba(255,200,90,0.95)');
    grad.addColorStop(0.6, 'rgba(255,110,30,0.6)');
    grad.addColorStop(1, 'rgba(255,60,10,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(32, 4);
    g.bezierCurveTo(58, 60, 60, 110, 32, 124);
    g.bezierCurveTo(4, 110, 6, 60, 32, 4);
    g.fill();
    return this.tex(c, true, false);
  }

  /** Trodden path: greyer snow in the middle, fading out at the edges (alpha). */
  path() {
    const s = 256;
    const c = canvasOf(s, (g) => {
      const grad = g.createLinearGradient(0, 0, s, 0);
      grad.addColorStop(0, 'rgba(200,210,226,0)');
      grad.addColorStop(0.22, 'rgba(196,206,222,0.85)');
      grad.addColorStop(0.5, 'rgba(178,188,206,0.95)');
      grad.addColorStop(0.78, 'rgba(196,206,222,0.85)');
      grad.addColorStop(1, 'rgba(200,210,226,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, s, s);
      const r = seeded(31);
      for (let i = 0; i < 90; i++) {
        g.fillStyle = `rgba(120,132,152,${0.12 + r() * 0.12})`;
        g.beginPath();
        g.ellipse(s * (0.3 + r() * 0.4), r() * s, 4 + r() * 4, 8 + r() * 5, 0, 0, Math.PI * 2);
        g.fill();
      }
    });
    return this.tex(c, true);
  }
}
