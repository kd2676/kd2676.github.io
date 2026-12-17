import 'dotenv/config';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const kingdom = process.env.ROKSTATS_KINGDOM || '2676';
const session = process.env.ROKSTATS_SESSION?.trim();

function formatReignDates(startDate?: string, endDate?: string) {
  if (!startDate || !endDate) return { en: 'Unknown', vi: 'Không rõ' };
  const s = new Date(startDate);
  const e = new Date(endDate);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const pad = (n: number) => String(n).padStart(2, '0');
  const en = `${months[s.getUTCMonth()]} ${s.getUTCDate()}, ${s.getUTCFullYear()} — ${months[e.getUTCMonth()]} ${e.getUTCDate()}, ${e.getUTCFullYear()}`;
  const vi = `${pad(s.getUTCDate())}/${pad(s.getUTCMonth() + 1)}/${s.getUTCFullYear()} — ${pad(e.getUTCDate())}/${pad(e.getUTCMonth() + 1)}/${e.getUTCFullYear()}`;
  return { en, vi };
}

function formatSince(sinceIso?: string) {
  if (!sinceIso) return { en: 'Recently', vi: 'Gần đây' };
  const diffMs = Date.now() - new Date(sinceIso).getTime();
  const diffMinutes = Math.round(diffMs / (1000 * 60));
  const diffHours = Math.round(diffMs / (1000 * 60 * 60));
  const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));
  if (diffMinutes < 45) {
    if (diffMinutes <= 1) return { en: 'Just now', vi: 'Vừa xong' };
    return { en: `Since ${diffMinutes} minutes ago`, vi: `Từ ${diffMinutes} phút trước` };
  }
  if (diffHours <= 1) return { en: 'Since an hour ago', vi: 'Từ 1 giờ trước' };
  if (diffHours < 24) return { en: `Since ${diffHours} hours ago`, vi: `Từ ${diffHours} giờ trước` };
  if (diffDays === 1) return { en: 'Since 1 day ago', vi: 'Từ 1 ngày trước' };
  return { en: `Since ${diffDays} days ago`, vi: `Từ ${diffDays} ngày trước` };
}

async function saveAtomic(filename: string, value: string) {
  await mkdir(path.dirname(filename), { recursive: true });
  await writeFile(filename, value, 'utf8');
}

async function saveToAll(relPath: string, content: string) {
  const targets = [
    path.resolve('public', relPath),
    path.resolve('data', relPath),
    path.resolve('dist', relPath),
  ];
  for (const t of targets) {
    try {
      await saveAtomic(t, content);
    } catch {
      // Bỏ qua nếu thư mục chưa tồn tại (ví dụ dist khi chưa build)
    }
  }
}

async function applyOverviewData(overviewApiData: any) {
  if (!overviewApiData || typeof overviewApiData !== 'object') return;
  let existingSnapshot: any = {};
  try {
    existingSnapshot = JSON.parse(await readFile(path.resolve('public/kingdom-snapshot.json'), 'utf8'));
  } catch {
    existingSnapshot = {};
  }

  const cr = overviewApiData.currentRanking;
  const ck = overviewApiData.currentKing;
  const rk = overviewApiData.recentKings;
  const ki = overviewApiData.kingdomInformation?.latest;
  const top300 = overviewApiData.latestDataHistory?.top300;

  // Tổng số liệu toàn kingdom — ROKStats hiển thị các số này ở trang Kingdom Overview
  // (không phải tổng cộng dồn từ danh sách governors, vốn chỉ là lần scan gần nhất).
  if (ki) {
    existingSnapshot.kingdomStats = {
      day: ki.day,
      updatedAt: cr?.lastUpdated || ki.date,
      power: Number(ki.power) || 0,
      killPoints: Number(ki.kill) || 0,
      dead: Number(ki.dead) || 0,
      t4Kills: Number(ki.t4) || 0,
      t5Kills: Number(ki.t5) || 0,
      changePower: Number(ki.changePower) || 0,
      changeKill: Number(ki.changeKill) || 0,
      changeDead: Number(ki.changeDead) || 0,
      trend: (() => {
        const t = overviewApiData.kingdomInformation?.trend || {};
        const last = (arr: any) => (Array.isArray(arr) ? arr : [])
          .slice(-30)
          .map((p: any) => ({ x: String(p.x || '').slice(0, 10), y: Number(p.y) || 0 }));
        return { power: last(t.power), kill: last(t.kill), dead: last(t.dead) };
      })(),
      top300: top300 ? {
        power: Number(top300.totalPowerOriginal) || 0,
        killPoints: Number(top300.totalKillPoints) || 0,
        dead: Number(top300.totalDead) || 0,
        troopPower: Number(top300.powerBreakdown?.troop) || 0,
        ch25Count: Number(top300.ch25Count) || 0,
        maxAcclaim: Number(top300.totalMaxAcclaim) || 0,
        players: Number(overviewApiData.top300Aggregates?.countedPlayers) || 300,
        scannedAt: overviewApiData.latestDataHistory?.updatedAt,
        trendPower: (Array.isArray(overviewApiData.top300Trend?.power) ? overviewApiData.top300Trend.power : [])
          .slice(-30)
          .map((p: any) => ({ x: String(p.x || '').slice(0, 10), y: Number(p.y) || 0 })),
      } : undefined,
    };
  }

  if (cr) {
    existingSnapshot.capturedAt = cr.process || new Date().toISOString().slice(0, 10);
    if (cr.rank) existingSnapshot.globalRank = cr.rank;
    existingSnapshot.radarGrades = [
      { key: 'power', label: 'Power', grade: cr.power || 'D', percentile: Number(cr.powerPosition || 17.5) },
      { key: 'tech', label: 'Tech', grade: cr.technology || 'C', percentile: Number(cr.technologyPosition || 24.6) },
      { key: 'activity', label: 'Activity', grade: cr.activity || 'D', percentile: Number(cr.activityPosition || 13.3) },
      { key: 'development', label: 'Development', grade: cr.development || 'C', percentile: Number(cr.developmentPosition || 28.7) },
      { key: 'field', label: 'Field', grade: cr.field || 'D', percentile: Number(cr.fieldPosition || 19.1) },
      { key: 'garrison', label: 'Garrison', grade: cr.garrison || 'C', percentile: Number(cr.garrisonPosition || 22.0) }
    ];
  }

  if (ck) {
    existingSnapshot.king = ck.playerName || existingSnapshot.king;
    existingSnapshot.kingAlliance = `[${ck.guildAbbr || 'ROFF'}] ${ck.guildName || 'Rise of FinalFantasy'}`;
    const sinceObj = formatSince(ck.since);
    existingSnapshot.currentKing = {
      name: ck.playerName,
      alliance: `[${ck.guildAbbr || 'ROFF'}] ${ck.guildName || 'Rise of FinalFantasy'}`,
      allianceTag: ck.guildAbbr || 'ROFF',
      avatar: ck.avatar?.url || existingSnapshot.currentKing?.avatar,
      avatarFrame: ck.avatar?.frame || existingSnapshot.currentKing?.avatarFrame,
      sinceDate: ck.since,
      since: sinceObj.en,
      sinceVi: sinceObj.vi
    };
  }

  if (Array.isArray(rk) && rk.length > 0) {
    existingSnapshot.recentKings = rk.map((k: any) => {
      const dates = formatReignDates(k.startDate, k.endDate);
      return {
        name: k.playerName,
        alliance: `[${k.guildAbbr || 'ROFF'}] ${k.guildName || 'Rise of FinalFantasy'}`,
        allianceTag: k.guildAbbr || 'ROFF',
        dates: dates.en,
        datesVi: dates.vi,
        avatar: k.avatar?.url || '',
        avatarFrame: k.avatar?.frame || ''
      };
    });
  }

  const snapshotPayload = JSON.stringify(existingSnapshot, null, 2);
  await saveToAll('kingdom-snapshot.json', snapshotPayload);
}

async function applyGuildsData(guildsApiData: any) {
  if (Array.isArray(guildsApiData) && guildsApiData.length > 0) {
    const guildsPayload = JSON.stringify(guildsApiData, null, 2);
    await saveToAll('kingdom-guilds.json', guildsPayload);
  }
}

function buildDatasetFromApi(govApiData: any[]): any {
  return {
    source: 'ROKStats Live API',
    exportedAt: new Date().toISOString(),
    rows: govApiData.map((g: any) => ({
      id: String(g.playerId),
      name: g.name || '',
      ch: g.ch || 25,
      power: Number(g.power) || 0,
      troopPower: Number(g.troopPower) || 0,
      killPoints: Number(g.killPoints) || 0,
      acclaim: Number(g.acclaim) || 0,
      maxAcclaim: Number(g.maxAcclaim) || 0,
      t4Kills: Number(g.t4) || 0,
      t5Kills: Number(g.t5) || 0,
      dead: Number(g.dead) || 0,
      snapshotTime: g.snapshotTime || new Date().toISOString(),
      alliance: g.guild ? `[${g.guild.abbreviation || ''}] ${g.guild.name || ''}`.trim() : '',
      avatar: g.avatar?.url || undefined,
      avatarFrame: g.avatar?.frame || undefined,
      guildTag: g.guild?.abbreviation || undefined,
      guildName: g.guild?.name || undefined,
      guildKingdom: g.guild?.kingdom || undefined,
      // Chi tiết cho cửa sổ thông tin governor
      civilization: g.civilization || undefined,
      kdRank: Number(g.rank?.current) || undefined,
      highestPower: Number(g.highestPower) || 0,
      buildingPower: Number(g.buildingPower) || 0,
      technologyPower: Number(g.technologyPower) || 0,
      commanderPower: Number(g.commanderPower) || 0,
      kills: Number(g.kills) || 0,
      t1Kills: Number(g.t1) || 0,
      t2Kills: Number(g.t2) || 0,
      t3Kills: Number(g.t3) || 0,
      victory: Number(g.victory) || 0,
      defeat: Number(g.defeat) || 0,
      troopsHealed: Number(g.troopsHealed) || 0,
      helps: Number(g.helps) || 0,
      rssGathered: Number(g.rssGathered) || 0,
      rssAssistance: Number(g.rssAssistance) || 0,
      scoutTimes: Number(g.scoutTimes) || 0,
      autarch: Number(g.lostKingdomInfo?.namedAutarch) || 0,
      kvkParticipated: Number(g.lostKingdomInfo?.participated) || 0,
      kvkMostKilled: Number(g.lostKingdomInfo?.mostUnitsKilled) || 0,
      kvkMostLost: Number(g.lostKingdomInfo?.mostUnitsLost) || 0,
      kvkMostHealed: Number(g.lostKingdomInfo?.mostUnitsHealed) || 0,
    })).sort((a: any, b: any) => b.power - a.power)
  };
}

// Giống nút "Refresh from game" ở khung Current King trên ROKStats: yêu cầu ROKStats
// đọc lại vua hiện tại từ game. Giới hạn 1 lần/giờ (429) — bị từ chối thì dùng dữ liệu sẵn có.
async function refreshKingFromGame(headers: Record<string, string>) {
  try {
    const res = await fetch(`https://app.rokstats.online/api/kingdoms/${kingdom}/king/refresh`, {
      method: 'POST',
      headers: {
        ...headers,
        'Content-Type': 'application/json',
        Origin: 'https://app.rokstats.online',
        Referer: 'https://app.rokstats.online/kingdom/overview',
      },
      body: '{}',
    });
    if (res.ok) {
      const json: any = await res.json().catch(() => null);
      const king = (json?.data || json)?.currentKing?.playerName;
      console.log(`👑 Đã làm mới vua từ game${king ? `: ${king}` : ''}.`);
    } else if (res.status === 429) {
      console.log('👑 Vua vừa được làm mới trong vòng 1 giờ qua, bỏ qua.');
    } else {
      console.warn(`⚠️ Không làm mới được vua từ game (HTTP ${res.status}), dùng dữ liệu sẵn có.`);
    }
  } catch (err) {
    console.warn('⚠️ Không làm mới được vua từ game:', (err as Error).message);
  }
}

export async function syncData() {
  if (!session) {
    console.warn('⚠️ CẢNH BÁO: Chưa cấu hình ROKSTATS_SESSION trong môi trường. Bỏ qua đồng bộ mới, sử dụng dữ liệu sẵn có.');
    return;
  }

  const headers = {
    'Cookie': `connect.sid=${session}`,
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Accept': 'application/json, text/plain, */*'
  };

  console.log(`Đang đồng bộ dữ liệu Kingdom ${kingdom} từ ROKStats API...`);
  await refreshKingFromGame(headers);
  try {
    const [govRes, guildsRes, overviewRes] = await Promise.all([
      fetch('https://app.rokstats.online/api/governors?limit=1000', { headers }).then(r => r.ok ? r.json() : null).catch(() => null),
      fetch(`https://app.rokstats.online/api/guilds/ranking/${kingdom}/power?limit=100&loadStorehouse=false&from=0`, { headers }).then(r => r.ok ? r.json() : null).catch(() => null),
      fetch(`https://app.rokstats.online/api/kingdoms/${kingdom}/overview`, { headers }).then(r => r.ok ? r.json() : null).catch(() => null)
    ]);

    const govApiData = govRes?.data || govRes;
    const guildsApiData = guildsRes?.data || guildsRes;
    const overviewApiData = overviewRes?.data || overviewRes;

    if (!Array.isArray(govApiData) || govApiData.length === 0) {
      console.warn('⚠️ ROKStats không trả về danh sách thống đốc (ROKSTATS_SESSION có thể đã hết hạn hoặc chưa lưu vào Secret). Giữ nguyên dữ liệu hiện tại.');
      return;
    }

    const dataset = buildDatasetFromApi(govApiData);
    await applyGuildsData(guildsApiData);
    await applyOverviewData(overviewApiData);

    const payload = JSON.stringify(dataset, null, 2);
    await saveToAll('governors.json', payload);
    console.log(`✅ Đồng bộ thành công: ${dataset.rows.length} thống đốc!`);

    try {
      const { fetchAndBuildKvkData } = await import('./sync-kvk.js');
      await fetchAndBuildKvkData(headers, overviewApiData);
    } catch (kvkErr) {
      console.warn('⚠️ Lỗi khi đồng bộ KvK data:', (kvkErr as Error).message);
    }

    try {
      // @ts-ignore
      const { fetchAndSyncMge, fetchAndSyncZenith } = await import('./sync-events.mjs');
      await fetchAndSyncMge(headers);
      await fetchAndSyncZenith(headers);
    } catch (eventsErr) {
      console.warn('⚠️ Lỗi khi đồng bộ MGE & Zenith:', (eventsErr as Error).message);
    }

    try {
      // @ts-ignore
      const { syncMissingFrames } = await import('./sync-frames.mjs');
      await syncMissingFrames();
    } catch (framesErr) {
      console.warn('⚠️ Lỗi khi tải khung avatar:', (framesErr as Error).message);
    }
  } catch (err) {
    console.warn('⚠️ Lỗi khi đồng bộ ROKStats API:', (err as Error).message, '— Giữ nguyên dữ liệu hiện tại.');
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  syncData();
}

