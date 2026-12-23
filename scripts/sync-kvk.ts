import 'dotenv/config';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

const kingdom = process.env.ROKSTATS_KINGDOM || '2676';
const session = process.env.ROKSTATS_SESSION?.trim();

const STORY_MAP: Record<number, { codePrefix: string; name: string; cover: string }> = {
  1: { codePrefix: 'S', name: 'Endless War', cover: 'S1Endless-War.png' },
  2: { codePrefix: 'S', name: 'Distant Journey', cover: 'S2Distant-Journey.png' },
  3: { codePrefix: 'S', name: 'Light and Darkness', cover: 'S3Light-and-Darkness.png' },
  4: { codePrefix: 'C', name: 'Heroic Anthem', cover: 's4heroic_anthem_cover.png' },
  5: { codePrefix: 'C', name: 'Strife Of The Eight', cover: '' },
  9: { codePrefix: 'C', name: 'King Of The Nile', cover: 's9king_of_the_nile_cover.png' },
  10: { codePrefix: 'C', name: 'Siege of Orleans', cover: 's10siege_of_orleans_cover.png' },
  11: { codePrefix: 'C', name: 'Warriors Unbound', cover: 's11warriors_unbound_cover.png' },
  12: { codePrefix: 'C', name: 'Storm of Stratagems', cover: 's12storm_of_stratagems_cover.png' },
  14: { codePrefix: 'C', name: 'Tides of War', cover: 's14tides_of_war_cover.png' },
  15: { codePrefix: 'C', name: 'Alliance Invictus', cover: 's15alliance_invictus_cover.png' },
  16: { codePrefix: 'C', name: 'Keener Blades', cover: 's16keener_blades_cover.png' },
  18: { codePrefix: 'C', name: 'Shifting Gears', cover: '' },
  19: { codePrefix: 'C', name: 'King of All Britain', cover: 's19king_of_all_britain_cover.png' },
  20: { codePrefix: 'C', name: 'Song of Troy', cover: 's20song_of_troy_cover.png' },
  21: { codePrefix: 'C', name: 'Mighty Assembly', cover: 's21mighty_assembly_cover.png' },
  22: { codePrefix: 'C', name: 'March of the Legions', cover: 's22march_of_the_legions_cover.webp' },
};

function formatCompactNum(num?: number): string {
  if (num === undefined || num === null || isNaN(num) || num === 0) return '0';
  const abs = Math.abs(num);
  if (abs >= 1e9) {
    const v = (num / 1e9).toFixed(2);
    return v.endsWith('.00') ? `${(num / 1e9).toFixed(0)}B` : v.replace(/\.?0+$/, '') + 'B';
  }
  if (abs >= 1e6) {
    const v = (num / 1e6).toFixed(2);
    return v.endsWith('.00') ? `${(num / 1e6).toFixed(0)}M` : v.replace(/\.?0+$/, '') + 'M';
  }
  if (abs >= 1e3) {
    const v = (num / 1e3).toFixed(1);
    return v.endsWith('.0') ? `${(num / 1e3).toFixed(0)}K` : v + 'K';
  }
  return num.toLocaleString();
}

// kvk-performance trả "2026-09-25 00:00:00.000" (giờ UTC nhưng không ghi múi giờ) → máy ở VN sẽ hiểu lệch 7 tiếng.
function toUtcIso(value?: string) {
  if (!value) return '';
  return /^\d{4}-\d\d-\d\d \d\d:\d\d/.test(value) && !/(Z|[+-]\d\d:?\d\d)$/.test(value) ? `${value.replace(' ', 'T')}Z` : value;
}

function formatDates(startIso?: string, endIso?: string) {
  if (!startIso) return { en: 'TBD', vi: 'Chưa xác định' };
  const s = new Date(startIso);
  const e = endIso ? new Date(endIso) : null;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const pad = (n: number) => String(n).padStart(2, '0');
  
  const startEn = `${months[s.getUTCMonth()]} ${s.getUTCDate()}, ${s.getUTCFullYear()}`;
  const startVi = `${pad(s.getUTCDate())}/${pad(s.getUTCMonth() + 1)}/${s.getUTCFullYear()}`;
  
  if (!e) return { en: startEn, vi: startVi };
  
  const endEn = `${months[e.getUTCMonth()]} ${e.getUTCDate()}, ${e.getUTCFullYear()}`;
  const endVi = `${pad(e.getUTCDate())}/${pad(e.getUTCMonth() + 1)}/${e.getUTCFullYear()}`;
  
  return {
    en: `${startEn} → ${endEn}`,
    vi: `${startVi} – ${endVi}`
  };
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
      // ignore
    }
  }
}

// Chi tiết từng vương quốc trong một mùa KvK (nút Details):
// - power / KP: seed-ranking (Top 1200, cùng lựa chọn mặc định với ROKStats; mùa cũ là số lúc vào mùa)
// - KP kiếm được, tử trận, hồi phục trong mùa: kvk-performance, thiếu thì lấy domainStats của dashboard
// - vua: chỉ lấy cho mùa hiện tại, vì API chỉ trả về vua lúc này
type KvkSeasonDetails = { battleDate?: string; kingdoms: any[] };
async function fetchKvkDetails(
  lk: { code: number; storyId: number },
  headers: any,
  options: { kings: boolean; domainStats?: any }
): Promise<KvkSeasonDetails> {
  const res = await fetch(
    `https://app.rokstats.online/api/kingdoms/seed-ranking?type=t1200&lkCode=${lk.code}&soc=${Number(lk.storyId) >= 4}`,
    { headers }
  );
  if (!res.ok) throw new Error(`seed-ranking HTTP ${res.status}`);
  const body: any = await res.json();
  const rows: any[] = body?.ranking || [];
  if (rows.length === 0) throw new Error('seed-ranking không có dữ liệu');

  const ids = rows.map((r) => Number(r.kingdom)).filter(Boolean);
  const kings: Record<string, any> = {};
  const seasons: Record<string, any> = {};
  for (let i = 0; i < ids.length; i += 30) {
    const batch = ids.slice(i, i + 30).join(',');
    const getJson = (url: string) => fetch(url, { headers }).then((x) => (x.ok ? x.json() : null)).catch(() => null);
    const [kingRes, perfRes]: any[] = await Promise.all([
      options.kings ? getJson(`https://app.rokstats.online/api/kingdoms/kings?kingdoms=${batch}`) : null,
      getJson(`https://app.rokstats.online/api/kingdoms/seed-ranking/kvk-performance?kingdoms=${batch}&limit=10&includeSelectionMeta=0`),
    ]);
    Object.assign(kings, kingRes?.data?.kings || {});
    for (const [id, value] of Object.entries<any>(perfRes?.byKingdom || {})) {
      seasons[id] = value?.recentKvks?.find((k: any) => Number(k.lkCode) === Number(lk.code));
    }
  }

  const start = body?.lostKingdom?.battlePhaseStart;
  return {
    battleDate: start ? String(start).slice(0, 10) : undefined,
    kingdoms: rows.map((r) => {
      const season = seasons[r.kingdom];
      const domain = options.domainStats?.[r.domain];
      const gained = Number(season?.kp ?? domain?.killPoints) || 0;
      return {
        kingdom: Number(r.kingdom),
        camp: Number(r.campNum ?? r.camp),
        power: r.noData ? 0 : Number(r.power) || 0,
        kp: r.noData ? 0 : Number(r.kp) || 0,
        // Chưa khai chiến thì chưa có kết quả
        ...(gained > 0 && {
          seasonKp: gained,
          seasonDead: Number(season?.dead ?? domain?.dead) || 0,
          seasonHealed: Number(season?.healed ?? domain?.troopsHealed) || 0,
        }),
        king: kings[r.kingdom]?.playerName || undefined,
        kingTag: kings[r.kingdom]?.guildAbbr || undefined,
        updated: r.updated || undefined,
      };
    }),
  };
}

// Mùa KvK cho khung "My KvK": mùa đang diễn ra, nếu không có thì mùa gần nhất.
// Ghi vào kingdom-snapshot.json (trường currentKvk) thay cho dữ liệu viết tay trước đây.
async function updateCurrentKvk(activeLk: any, lostKingdoms: any[], kvkList: any[]) {
  const latest = activeLk?.code
    ? activeLk
    : [...lostKingdoms]
        .filter((l) => l && !l.canceled && l.openTime)
        .sort((a, b) => new Date(b.openTime).getTime() - new Date(a.openTime).getTime())[0];
  if (!latest?.code) return;

  const story = STORY_MAP[Number(latest.storyId)] || { codePrefix: 'C', name: 'Lost Kingdom', cover: '' };
  const now = Date.now();
  const open = new Date(latest.openTime).getTime();
  const close = latest.closeTime ? new Date(latest.closeTime).getTime() : NaN;
  // ROKStats đánh dấu isActive ngay từ lúc chia trại, trước ngày khai chiến → phải so ngày trước.
  const status = now < open
    ? 'upcoming'
    : latest.isActive || activeLk?.code === latest.code
      ? 'active'
      : Number.isFinite(close) && now >= close ? 'ended' : 'active';

  const participants: any[] = Array.isArray(latest.participants) ? latest.participants : [];
  const homeServer = Number(kingdom) - 1000;
  const home = participants.find((p) => Number(p.serverId) === homeServer || String(p.kingdomDisplay) === String(kingdom));
  const campCounts = new Map<number, number>();
  for (const p of participants) {
    const camp = Number(p.campNum ?? p.camp);
    if (Number.isFinite(camp)) campCounts.set(camp, (campCounts.get(camp) || 0) + 1);
  }

  const snapshotPath = path.resolve('public/kingdom-snapshot.json');
  let snapshot: any = {};
  try {
    snapshot = JSON.parse(await readFile(snapshotPath, 'utf8'));
  } catch {
    snapshot = {};
  }
  // Lỗi mạng thì giữ danh sách đã lưu của đúng mùa này, không để trống.
  const previous = snapshot.currentKvk;
  const details = kvkList.find((k) => Number(k.code) === Number(latest.code))?.details;
  const kingdoms = details?.kingdoms ?? (previous?.codeNumber === Number(latest.code) ? previous.kingdoms : undefined);

  snapshot.currentKvk = {
    name: story.name,
    code: `${story.codePrefix}${latest.code}`,
    codeNumber: Number(latest.code),
    season: latest.season,
    storyId: Number(latest.storyId) || undefined,
    startDate: String(latest.openTime).slice(0, 10),
    endDate: latest.closeTime ? String(latest.closeTime).slice(0, 10) : undefined,
    battleDate: latest.battlePhaseStart ? String(latest.battlePhaseStart).slice(0, 10) : undefined,
    immigrationDate: latest.immigrationBegins ? String(latest.immigrationBegins).slice(0, 10) : undefined,
    status,
    coverUrl: story.cover ? `/covers/${story.cover}` : '',
    totalKingdoms: participants.length || undefined,
    camps: [...campCounts.entries()].sort((a, b) => a[0] - b[0]).map(([camp, count]) => ({ camp, count })),
    yourCamp: home ? Number(home.campNum ?? home.camp) : undefined,
    kingdoms,
  };
  await saveToAll('kingdom-snapshot.json', JSON.stringify(snapshot, null, 2));
  console.log(`🗡️ My KvK: ${snapshot.currentKvk.code} (${story.name}) — ${status}`);
}

export async function fetchAndBuildKvkData(headers: any, overviewApiData: any) {
  console.log('🔄 Đang đồng bộ KvK Performance & Dashboard cho Kingdom 2676...');
  
  // 1. Fetch seed-ranking kvk-performance
  const perfRes = await fetch(
    `https://app.rokstats.online/api/kingdoms/seed-ranking/kvk-performance?kingdoms=${kingdom}&limit=10&includeSelectionMeta=0`,
    { headers }
  ).then(r => r.ok ? r.json() : null).catch(() => null);

  const perfRows: any[] = perfRes?.byKingdom?.[kingdom]?.recentKvks || [];
  const activeLk = overviewApiData?.activeLostKingdom;
  const lostKingdoms: any[] = overviewApiData?.lostKingdoms || [];

  // Combine unique codes preserving order (active first, then recent past)
  const orderedCodes: number[] = [];
  if (activeLk?.code) orderedCodes.push(activeLk.code);
  for (const r of perfRows) {
    if (!orderedCodes.includes(r.lkCode)) orderedCodes.push(r.lkCode);
  }
  for (const l of lostKingdoms) {
    if (!orderedCodes.includes(l.code)) orderedCodes.push(l.code);
  }

  console.log(`Tìm thấy ${orderedCodes.length} mùa KvK của KD ${kingdom}:`, orderedCodes);

  // Kết quả đã lưu lần trước: mùa kết thúc hẳn thì số không đổi nữa, dùng lại để đỡ gọi API.
  const saved = new Map<number, any>();
  try {
    const old = JSON.parse(await readFile(path.resolve('public/kvk-performance.json'), 'utf8'));
    for (const k of old.kvks || []) if (k.details?.kingdoms?.length) saved.set(Number(k.code), k.details);
  } catch {
    // chưa có file cũ
  }
  const currentCode = Number(activeLk?.code || orderedCodes[0]);

  const kvkList: any[] = [];

  for (const code of orderedCodes) {
    const perfMatch = perfRows.find(r => r.lkCode === code);
    const lkMatch = lostKingdoms.find(l => l.code === code) || (code === activeLk?.code ? activeLk : null);
    
    const storyId = Number(perfMatch?.storyId || lkMatch?.storyId || 4);
    const story = STORY_MAP[storyId] || { codePrefix: 'C', name: 'Lost Kingdom', cover: '' };
    const tier = lkMatch?.tier !== undefined && lkMatch?.tier !== null ? Number(lkMatch.tier) : 0;
    const tierBadge = tier === 1 ? 'S' : tier === 2 ? 'S+' : undefined;
    const openTime = toUtcIso(perfMatch?.openTime || lkMatch?.openTime);
    const isUpcoming = Boolean(openTime) && Date.now() < new Date(openTime).getTime();
    const isActive = !isUpcoming && (code === activeLk?.code || lkMatch?.isActive === true);
    const closeTime = toUtcIso(perfMatch?.closeTime || lkMatch?.closeTime);
    const dateFormatted = formatDates(openTime, closeTime);

    // Fetch leaderboard & dashboard stats for this KvK - FILTER STRICTLY FOR KINGDOM 2676 ONLY!
    let kdPlayers: any[] = [];
    let domainData: any = null;
    let domainStats: any = null;

    try {
      const dashRes = await fetch(
        `https://app.rokstats.online/api/kvk/lost-kingdoms/${code}/dashboard`,
        { headers }
      );
      if (dashRes.ok) {
        const dashData = await dashRes.json();
        const allPlayers = dashData.stats?.players || [];
        domainStats = dashData.stats?.domainStats || null;
        domainData = dashData.stats?.domainStats?.[1676] || dashData.stats?.domainStats?.['1676'] || null;

        // Rank all players across Lost Kingdom by DKP (totalPoints)
        const sortedAll = [...allPlayers].sort((a: any, b: any) => (b.totalPoints || 0) - (a.totalPoints || 0));
        const rankMap = new Map<number, number>();
        sortedAll.forEach((p: any, idx: number) => {
          rankMap.set(p.playerId, idx + 1);
        });

        // Filter STRICTLY for Kingdom 2676 (domain 1676 or kingdom 2676)
        const filteredKd = allPlayers.filter((p: any) =>
          p.domain === 1676 ||
          p.kingdom === 2676 ||
          String(p.domain) === '1676' ||
          String(p.playerServerId) === '1676'
        );

        // Sort KD 2676 players by killPointsDiff descending (or totalPoints / KP)
        filteredKd.sort((a: any, b: any) => {
          const kpDiffB = b.killPointsDiff !== undefined ? b.killPointsDiff : (b.killPoints || 0);
          const kpDiffA = a.killPointsDiff !== undefined ? a.killPointsDiff : (a.killPoints || 0);
          if (kpDiffB !== kpDiffA) return kpDiffB - kpDiffA;
          return (b.totalPoints || 0) - (a.totalPoints || 0);
        });

        kdPlayers = filteredKd.map((p: any, idx: number) => {
          const overallRank = rankMap.get(p.playerId) || (idx + 1);
          const kpDiff = p.killPointsDiff !== undefined ? Number(p.killPointsDiff) : Number(p.killPoints) || 0;
          const deadDiff = p.deadDiff !== undefined ? Number(p.deadDiff) : Number(p.dead) || 0;
          const healedDiff = p.troopsHealedDiff !== undefined ? Number(p.troopsHealedDiff) : Number(p.troopsHealed) || 0;
          const lossSum = (healedDiff + deadDiff) * 20;
          const tradesRatio = (kpDiff > 0 && lossSum > 0) ? Math.floor((kpDiff / lossSum) * 100) : 0;

          return {
            playerId: p.playerId,
            name: p.name || p.playerName || '',
            allianceTag: p.guildAbbr || p.guildAbbreviation || '',
            allianceName: p.guildName || '',
            campNum: p.campNum,
            overallRank,
            kdRank: idx + 1,
            power: Number(p.power) || 0,
            powerDiff: Number(p.powerDiff) || 0,
            killPoints: Number(p.killPoints) || 0,
            killPointsDiff: kpDiff,
            dead: Number(p.dead) || 0,
            deadDiff: deadDiff,
            t4: Number(p.t4) || 0,
            t4Diff: Number(p.t4Diff) || 0,
            t5: Number(p.t5) || 0,
            t5Diff: Number(p.t5Diff) || 0,
            troopsHealed: Number(p.troopsHealed) || 0,
            troopsHealedDiff: healedDiff,
            acclaim: Number(p.acclaim || p.acclaimDiff) || 0,
            totalPoints: Number(p.totalPoints) || 0,
            trades: tradesRatio,
            avatar: p.avatar?.url || '',
            avatarFrame: p.avatar?.frame || '',
          };
        });
      }
    } catch (e) {
      console.warn(`Không thể lấy dashboard cho KvK ${code}:`, (e as Error).message);
    }

    // Build perf object.
    // Ưu tiên số liệu seed-ranking (bảng KvK Performance chính thức của ROKStats, theo dõi đủ người chơi);
    // domainStats của dashboard chỉ tính số governor đã scan nên thấp hơn → chỉ dùng khi seed không có.
    const pick = (seedVal: any, domainVal: any) => {
      const seedNum = Number(seedVal);
      if (seedVal !== undefined && seedVal !== null && Number.isFinite(seedNum)) return seedNum;
      const domainNum = Number(domainVal);
      return Number.isFinite(domainNum) ? domainNum : 0;
    };
    const perfKp = pick(perfMatch?.kp, domainData?.killPoints);
    const perfDead = pick(perfMatch?.dead, domainData?.dead);
    const perfHealed = pick(perfMatch?.healed, domainData?.troopsHealed);
    // Kill points theo bậc trong Rise of Kingdoms: T4 = 10 điểm/lính, T5 = 20 điểm/lính.
    const perfT4T5 = perfMatch?.t4t5kp !== undefined && perfMatch?.t4t5kp !== null
      ? Number(perfMatch.t4t5kp) || 0
      : (Number(domainData?.t4) || 0) * 10 + (Number(domainData?.t5) || 0) * 20;
    const perfAcclaim = pick(perfMatch?.acclaim, domainData?.acclaim);

    const perfObj = {
      kp: perfKp,
      kpFormatted: formatCompactNum(perfKp),
      dead: perfDead,
      deadFormatted: formatCompactNum(perfDead),
      t4t5kp: perfT4T5,
      t4t5kpFormatted: formatCompactNum(perfT4T5),
      healed: perfHealed,
      healedFormatted: formatCompactNum(perfHealed),
      acclaim: perfAcclaim,
      acclaimFormatted: formatCompactNum(perfAcclaim),
      participants: Number(perfMatch?.participantKingdoms || perfMatch?.participants) || 0,
      trackedPlayers: kdPlayers.length,
      campNum: perfMatch?.campNum || perfMatch?.camp || 4,
    };

    let details: (KvkSeasonDetails & { immigrationDate?: string }) | undefined = saved.get(Number(code));
    const settled = Boolean(closeTime) && Date.now() > new Date(closeTime).getTime() + 7 * 86400000;
    if (!(settled && details?.kingdoms.some((k) => k.seasonKp))) {
      try {
        details = {
          ...(await fetchKvkDetails({ code, storyId }, headers, { kings: Number(code) === currentCode, domainStats })),
          immigrationDate: lkMatch?.immigrationBegins ? String(lkMatch.immigrationBegins).slice(0, 10) : undefined,
        };
      } catch (err) {
        console.warn(`⚠️ Không lấy được chi tiết các vương quốc của KvK ${code}:`, (err as Error).message);
      }
    }

    kvkList.push({
      code,
      codePrefix: story.codePrefix,
      formattedCode: `#${story.codePrefix}${code}`,
      season: perfMatch?.season || lkMatch?.season,
      tier,
      tierBadge,
      storyId,
      storyName: story.name,
      coverUrl: story.cover ? `/covers/${story.cover}` : '',
      openTime,
      closeTime,
      datesEn: dateFormatted.en,
      datesVi: dateFormatted.vi,
      isActive,
      isUpcoming,
      perf: perfObj,
      kdPlayersCount: kdPlayers.length,
      details,
      players: kdPlayers
    });

    console.log(`  ✓ KvK #${story.codePrefix}${code} (${story.name}): ${kdPlayers.length} thống đốc KD 2676`);
  }

  try {
    await updateCurrentKvk(activeLk, lostKingdoms, kvkList);
  } catch (err) {
    console.warn('⚠️ Không cập nhật được khung My KvK:', (err as Error).message);
  }

  const payload = JSON.stringify({
    kingdom,
    updatedAt: new Date().toISOString(),
    totalKvks: kvkList.length,
    activeCode: activeLk?.code || 13315,
    kvks: kvkList
  }, null, 2);

  await saveToAll('kvk-performance.json', payload);
  console.log(`✅ Đã lưu dữ liệu ${kvkList.length} KvK của Kingdom ${kingdom} vào kvk-performance.json!`);
}

async function run() {
  if (!session) {
    console.error('Thiếu session');
    return;
  }
  const headers = {
    'Cookie': `connect.sid=${session}`,
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Accept': 'application/json, text/plain, */*'
  };
  const overviewRes = await fetch(`https://app.rokstats.online/api/kingdoms/${kingdom}/overview`, { headers })
    .then(r => r.ok ? r.json() : null);
  await fetchAndBuildKvkData(headers, overviewRes?.data || overviewRes);
}

// Chỉ tự chạy khi gọi trực tiếp `tsx scripts/sync-kvk.ts`, không chạy lại khi được import từ sync.ts.
if (process.argv[1] && /sync-kvk\.(ts|js)$/.test(process.argv[1])) {
  run().catch(console.error);
}
