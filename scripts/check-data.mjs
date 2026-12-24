// Kiểm tra xem các API ROKStats mà scripts/sync*.{ts,mjs} đang dùng có còn trả về đúng cấu trúc không.
// Thoát với mã khác 0 nếu có thay đổi, để GitHub Actions và tác vụ định kỳ phát hiện ngay.
//   npm run check-data
//   Mã thoát: 0 = ổn, 1 = API/cấu trúc dữ liệu đã đổi, 2 = ROKSTATS_SESSION hết hạn / thiếu.
import 'dotenv/config';
import { readFile } from 'node:fs/promises';

const kingdom = process.env.ROKSTATS_KINGDOM || '2676';
const session = process.env.ROKSTATS_SESSION?.trim();
const BASE = 'https://app.rokstats.online';
const headers = {
  Cookie: `connect.sid=${session}`,
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  Accept: 'application/json, text/plain, */*',
};

const problems = [];
let authProblem = false;
const fail = (where, msg) => problems.push(`[${where}] ${msg}`);
const get = (obj, p) => p.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);

function expectFields(where, obj, fields) {
  if (!obj || typeof obj !== 'object') return fail(where, 'không có object để kiểm tra');
  for (const f of fields) {
    const [p, type] = f.split(':');
    const v = get(obj, p);
    if (v === undefined || v === null) fail(where, `thiếu trường "${p}"`);
    else if (type === 'num' && !Number.isFinite(Number(v))) fail(where, `"${p}" không phải số (${JSON.stringify(v)})`);
    else if (type === 'pos' && !(Number(v) > 0)) fail(where, `"${p}" phải > 0 (${JSON.stringify(v)})`);
    else if (type === 'arr' && !(Array.isArray(v) && v.length > 0)) fail(where, `"${p}" phải là mảng không rỗng`);
  }
}

async function fetchJson(where, path) {
  try {
    const res = await fetch(BASE + path, { headers, redirect: 'manual' });
    if (res.status === 401 || res.status === 403 || (res.status >= 300 && res.status < 400)) {
      authProblem = true;
      fail(where, `HTTP ${res.status} — có thể ROKSTATS_SESSION đã hết hạn`);
      return null;
    }
    const text = await res.text();
    if (!res.ok) { fail(where, `HTTP ${res.status}: ${text.slice(0, 150)}`); return null; }
    try { return JSON.parse(text); } catch { fail(where, `không phải JSON: ${text.slice(0, 150)}`); return null; }
  } catch (err) {
    fail(where, `lỗi mạng: ${err.message}`);
    return null;
  }
}

async function main() {
  if (!session) {
    console.error('❌ Thiếu ROKSTATS_SESSION.');
    process.exit(2);
  }

  // 1. Kingdom overview (sync.ts → kingdom-snapshot.json, sync-kvk.ts)
  const ovRaw = await fetchJson('overview', `/api/kingdoms/${kingdom}/overview`);
  const ov = ovRaw?.data || ovRaw;
  if (ov) {
    expectFields('overview', ov, [
      'kingdomInformation.latest.power:pos', 'kingdomInformation.latest.kill:pos', 'kingdomInformation.latest.dead:pos',
      'kingdomInformation.latest.t4:num', 'kingdomInformation.latest.t5:num', 'kingdomInformation.latest.day',
      'currentRanking.rank:pos', 'currentRanking.process', 'currentRanking.lastUpdated',
      'currentRanking.power', 'currentRanking.technology', 'currentRanking.activity',
      'currentRanking.development', 'currentRanking.field', 'currentRanking.garrison',
      'currentRanking.powerPosition:num', 'currentRanking.technologyPosition:num',
      'currentKing.playerName', 'currentKing.since', 'recentKings:arr', 'lostKingdoms:arr',
      'latestDataHistory.top300.totalPowerOriginal:pos',
    ]);
    const k = ov.recentKings?.[0];
    if (k) expectFields('overview.recentKings[0]', k, ['playerName', 'startDate', 'endDate']);
    // Dữ liệu ngày của kingdom phải còn mới (ROKStats cập nhật hằng ngày)
    const day = get(ov, 'kingdomInformation.latest.day');
    if (day && Date.now() - new Date(day).getTime() > 4 * 86400000) fail('overview', `kingdomInformation.latest.day quá cũ (${day})`);
  }

  // 2. Governors (sync.ts → governors.json)
  const govRaw = await fetchJson('governors', '/api/governors?limit=1000');
  const gov = govRaw?.data || govRaw;
  if (govRaw && !(Array.isArray(gov) && gov.length > 0)) fail('governors', 'không trả về danh sách governors');
  else if (gov) {
    expectFields('governors[0]', gov[0], ['playerId', 'name', 'power:num', 'killPoints:num', 'dead:num', 't4:num', 't5:num', 'troopPower:num', 'snapshotTime']);
    const others = gov.filter((g) => g.kingdom !== undefined && String(g.kingdom) !== kingdom).length;
    if (others > 0) fail('governors', `${others} governor không thuộc KD ${kingdom}`);
  }

  // 3. Alliances (sync.ts → kingdom-guilds.json)
  const guRaw = await fetchJson('guilds', `/api/guilds/ranking/${kingdom}/power?limit=100&loadStorehouse=false&from=0`);
  const gu = guRaw?.data || guRaw;
  if (guRaw && !(Array.isArray(gu) && gu.length > 0)) fail('guilds', 'không trả về danh sách liên minh');
  else if (gu) expectFields('guilds[0]', gu[0], ['guildId', 'rank:num', 'score:num', 'guildInfo.guildName', 'guildInfo.guildAbbr', 'guildInfo.leaderName']);

  // 4. KvK performance (sync-kvk.ts → kvk-performance.json)
  const seed = await fetchJson('kvk-seed', `/api/kingdoms/seed-ranking/kvk-performance?kingdoms=${kingdom}&limit=10&includeSelectionMeta=0`);
  const recent = seed?.byKingdom?.[kingdom]?.recentKvks;
  if (seed && !(Array.isArray(recent) && recent.length > 0)) fail('kvk-seed', `thiếu byKingdom.${kingdom}.recentKvks`);
  else if (recent) expectFields('kvk-seed.recentKvks[0]', recent[0], ['lkCode', 'storyId', 'openTime', 'closeTime', 'kp:num', 'dead:num', 'healed:num', 't4t5kp:num', 'acclaim:num', 'campNum']);
  const lkCode = recent?.[0]?.lkCode || ov?.lostKingdoms?.[0]?.code;
  if (lkCode) {
    const dash = await fetchJson('kvk-dashboard', `/api/kvk/lost-kingdoms/${lkCode}/dashboard`);
    if (dash) {
      expectFields('kvk-dashboard', dash, ['stats.players:arr', 'stats.domainStats']);
      const kdPlayers = (dash.stats?.players || []).filter((p) => String(p.domain) === String(Number(kingdom) - 1000));
      if (dash.stats?.players && kdPlayers.length === 0) fail('kvk-dashboard', `không còn player nào có domain ${Number(kingdom) - 1000} (cách nhận diện KD có thể đã đổi)`);
      else if (kdPlayers[0]) expectFields('kvk-dashboard.players[KD]', kdPlayers[0], ['playerId', 'name', 'killPointsDiff:num', 'deadDiff:num', 'troopsHealedDiff:num', 'totalPoints:num']);
    }
  }

  // 4b. Chi tiết vương quốc trong KvK hiện tại (sync-kvk.ts → currentKvk.kingdoms)
  const curLk = ov?.activeLostKingdom?.code;
  if (curLk) {
    const lk = await fetchJson('kvk-kingdoms', `/api/kingdoms/seed-ranking?type=t1200&lkCode=${curLk}&soc=${Number(ov.activeLostKingdom.storyId) >= 4}`);
    if (lk && !(Array.isArray(lk.ranking) && lk.ranking.length > 0)) fail('kvk-kingdoms', 'thiếu mảng ranking');
    else if (lk) expectFields('kvk-kingdoms.ranking[0]', lk.ranking[0], ['kingdom', 'campNum:num', 'power:num', 'kp:num']);
    const kings = await fetchJson('kvk-kings', `/api/kingdoms/kings?kingdoms=${kingdom}`);
    if (kings) expectFields('kvk-kings', kings, [`data.kings.${kingdom}.playerName`]);
  }

  // 5. MGE (sync-events.mjs → mge-events.json)
  const mge = await fetchJson('mge', `/api/kingdoms/${kingdom}/mge/events?limit=30&historyScope=kingdom`);
  const events = mge?.data;
  if (mge && !(Array.isArray(events) && events.length > 0)) fail('mge', 'thiếu mảng data');
  else if (events) {
    expectFields('mge.data[0]', events[0], ['eventUid', 'openAt', 'lifecycle']);
    const done =
      events.find((e) => ['finished', 'closed'].includes(e.lifecycle)) ||
      events.find((e) => e.lifecycle === 'active');
    if (!done) fail('mge', `không thấy giá trị lifecycle quen thuộc (${[...new Set(events.map((e) => e.lifecycle))].join(', ')})`);
    else {
      const view = done.lifecycle === 'active' ? 'latest' : 'final';
      const rankPath = (v) => `/api/kingdoms/${kingdom}/mge/events/${done.eventUid}/rankings?board=overall&view=${v}&limit=10`;
      let rk = await fetchJson('mge-rankings', rankPath(view));
      // Kỳ vừa kết thúc chưa có bảng final → sync-events.mjs dùng bảng latest, nên kiểm tra bảng đó
      if (rk?.data?.state === 'missing_final') rk = await fetchJson('mge-rankings', rankPath('latest'));
      const rows = rk?.data?.rows || rk?.data?.entries;
      if (rk && !Array.isArray(rows)) fail('mge-rankings', 'thiếu data.rows');
      else if (rk && rows.length === 0 && done.lifecycle !== 'active') fail('mge-rankings', 'data.rows rỗng ở kỳ MGE đã kết thúc');
      else if (rows && rows.length > 0) expectFields('mge-rankings.rows[0]', rows[0], ['governorId', 'points:num', 'profile.name']);
    }
  }

  // 6. Zenith (sync-events.mjs → zenith-events.json)
  const zen = await fetchJson('zenith', '/api/events/zenith/list');
  const tasks = zen?.data?.tasks;
  if (zen && !(Array.isArray(tasks) && tasks.length > 0)) fail('zenith', 'thiếu data.tasks');
  else if (tasks) {
    expectFields('zenith.tasks[0]', tasks[0], ['taskId', 'label', 'startDate', 'endDate']);
    // A season that has not started yet only lists a guessed district (source "formula"),
    // without KD 2676 and without a ranking: check the newest season that has started.
    const started = tasks
      .filter((t) => new Date(t.startDate).getTime() <= Date.now())
      .sort((a, b) => new Date(b.startDate).getTime() - new Date(a.startDate).getTime());
    const task = started[0] || tasks[0];
    const kds = await fetchJson('zenith-kingdoms', `/api/events/zenith/kingdoms?taskId=${task.taskId}`);
    const district = kds?.data?.districts?.find((d) => d.kingdoms?.some((k) => String(k.kingdom) === kingdom));
    if (kds && !district) fail('zenith-kingdoms', `không tìm thấy district chứa KD ${kingdom}`);
    if (district) {
      const zr = await fetchJson('zenith-ranking', `/api/events/zenith/ranking?taskId=${task.taskId}&districtId=${district.districtId}`);
      if (zr && !(Array.isArray(zr.data) && zr.data.length > 0)) fail('zenith-ranking', 'data không phải mảng không rỗng');
      else if (zr) expectFields('zenith-ranking.data[0]', zr.data[0], ['playerId', 'rank:num', 'score', 'name', 'serverId:num']);
    }
  }

  // 7. Dữ liệu đã sync trong public/ có khớp với ROKStats không
  try {
    const snap = JSON.parse(await readFile('public/kingdom-snapshot.json', 'utf8'));
    const live = Number(get(ov, 'kingdomInformation.latest.power'));
    const mine = Number(snap.kingdomStats?.power);
    if (!snap.kingdomStats) fail('public/kingdom-snapshot.json', 'thiếu kingdomStats — sync.ts không còn ghi được tổng kingdom');
    else if (live > 0 && snap.kingdomStats.day === get(ov, 'kingdomInformation.latest.day') && mine !== live) {
      fail('public/kingdom-snapshot.json', `kingdomStats.power (${mine}) khác ROKStats (${live}) dù cùng ngày`);
    }
  } catch {
    // chưa sync lần nào thì bỏ qua
  }

  if (problems.length === 0) {
    console.log('✅ Tất cả API ROKStats vẫn trả về đúng cấu trúc mà các script sync đang dùng.');
    return;
  }
  console.error(`❌ Phát hiện ${problems.length} vấn đề với dữ liệu ROKStats:`);
  for (const p of problems) console.error('  - ' + p);
  process.exit(authProblem ? 2 : 1);
}

main();
