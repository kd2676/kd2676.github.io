// Tải về các khung avatar (avatar frame) mà CDN của Lilith không còn phục vụ (trả 404).
// ROKStats tự lưu bản sao các khung này, nên ta lưu một bản vào public/images/frames/
// để GovernorAvatar dùng làm phương án dự phòng khi link gốc lỗi.
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const DATA_FILES = ['governors.json', 'kvk-performance.json', 'mge-events.json', 'zenith-events.json', 'kingdom-snapshot.json'];
const FRAME_DIR = path.resolve('public/images/frames');
const FRAME_NAME_RE = /^img_[A-Za-z0-9_]+$/;

function collectFrameNames(value, names) {
  if (!value || typeof value !== 'object') return;
  for (const [key, v] of Object.entries(value)) {
    if (typeof v === 'string' && /frame/i.test(key) && /\.png($|\?)/i.test(v)) {
      const name = v.split('?')[0].split('/').pop().replace(/\.png$/i, '');
      if (FRAME_NAME_RE.test(name)) names.add(name);
    } else {
      collectFrameNames(v, names);
    }
  }
}

async function isAvailable(url) {
  try {
    const res = await fetch(url, { method: 'HEAD' });
    return res.ok;
  } catch {
    return false;
  }
}

export async function syncMissingFrames() {
  const names = new Set();
  for (const file of DATA_FILES) {
    try {
      collectFrameNames(JSON.parse(await readFile(path.resolve('public', file), 'utf8')), names);
    } catch {
      // bỏ qua file chưa có
    }
  }

  await mkdir(FRAME_DIR, { recursive: true });
  const saved = [];
  const failed = [];
  for (const name of names) {
    const target = path.join(FRAME_DIR, `${name}.png`);
    if (existsSync(target)) continue;
    if (await isAvailable(`https://imimg.lilithcdn.com/roc/${name}.png`)) continue;
    try {
      const res = await fetch(`https://app.rokstats.online/static/img/frames/${name}.png`);
      const type = res.headers.get('content-type') || '';
      if (!res.ok || !type.startsWith('image/')) throw new Error(`HTTP ${res.status} ${type}`);
      await writeFile(target, Buffer.from(await res.arrayBuffer()));
      saved.push(name);
    } catch (err) {
      failed.push(`${name} (${err.message})`);
    }
  }

  console.log(`🖼️ Khung avatar: ${names.size} loại, tải thêm ${saved.length} khung bị thiếu trên CDN Lilith${saved.length ? `: ${saved.join(', ')}` : ''}.`);
  if (failed.length) console.warn('⚠️ Không tải được khung:', failed.join('; '));
}

if (process.argv[1] && process.argv[1].endsWith('sync-frames.mjs')) {
  syncMissingFrames().catch(console.error);
}
