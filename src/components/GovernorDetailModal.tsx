import { useEffect } from 'react';
import { GovernorAvatar } from './GovernorAvatar';
import { CopyIdButton } from './CopyIdButton';
import type { KvKItem } from './KvkPerformanceGrid';

/** Extra per-governor fields saved by scripts/sync.ts (all optional for older data). */
export type GovernorDetails = {
  civilization?: string;
  kdRank?: number;
  highestPower?: number;
  buildingPower?: number;
  technologyPower?: number;
  commanderPower?: number;
  kills?: number;
  t1Kills?: number;
  t2Kills?: number;
  t3Kills?: number;
  victory?: number;
  defeat?: number;
  troopsHealed?: number;
  helps?: number;
  rssGathered?: number;
  rssAssistance?: number;
  scoutTimes?: number;
  autarch?: number;
  kvkParticipated?: number;
  kvkMostKilled?: number;
  kvkMostLost?: number;
  kvkMostHealed?: number;
};

export type GovernorForDetail = GovernorDetails & {
  id: string;
  name: string;
  alliance: string;
  power: number;
  troopPower: number;
  killPoints: number;
  t4Kills: number;
  t5Kills: number;
  dead: number;
  ch?: number;
  snapshotTime?: string;
  avatar?: string;
  avatarFrame?: string;
  guildTag?: string;
  guildName?: string;
  acclaim?: number;
  maxAcclaim?: number;
};

interface GovernorDetailModalProps {
  governor: GovernorForDetail;
  kvks: KvKItem[];
  lang: 'vi' | 'en';
  onClose: () => void;
}

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 });
const full = new Intl.NumberFormat('en-US');

function c(n?: number) {
  return n ? compact.format(n) : '0';
}

function formatScan(iso: string | undefined, lang: 'vi' | 'en') {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, '0');
  const date = `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
  const time = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;
  return lang === 'vi' ? `${date} ${time}` : `${date}, ${time}`;
}

export function GovernorDetailModal({ governor: g, kvks, lang, onClose }: GovernorDetailModalProps) {
  const vi = lang === 'vi';

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose]);

  const headline = [
    { label: 'Power', value: c(g.power), sub: g.highestPower ? `${vi ? 'Cao nhất' : 'Highest'} ${c(g.highestPower)}` : undefined, tone: 'gold' },
    { label: 'Kill Points', value: c(g.killPoints), tone: 'blue' },
    { label: vi ? 'Acclaim (max)' : 'Acclaim (max)', value: c(g.maxAcclaim), tone: 'rose' },
    { label: 'Dead', value: c(g.dead), tone: 'red' },
    { label: vi ? 'Giúp đỡ' : 'Helps', value: c(g.helps), tone: 'violet' },
    { label: vi ? 'Đã hồi máu' : 'Healed', value: c(g.troopsHealed), tone: 'green' },
  ];

  const powerParts = [
    { key: 'troop', label: vi ? 'Lính' : 'Troops', value: g.troopPower || 0 },
    { key: 'building', label: vi ? 'Công trình' : 'Buildings', value: g.buildingPower || 0 },
    { key: 'tech', label: vi ? 'Công nghệ' : 'Technology', value: g.technologyPower || 0 },
    { key: 'commander', label: vi ? 'Tướng' : 'Commanders', value: g.commanderPower || 0 },
  ];
  const powerTotal = powerParts.reduce((n, p) => n + p.value, 0);

  const killTiers = [
    { label: 'T1', value: g.t1Kills || 0 },
    { label: 'T2', value: g.t2Kills || 0 },
    { label: 'T3', value: g.t3Kills || 0 },
    { label: 'T4', value: g.t4Kills || 0 },
    { label: 'T5', value: g.t5Kills || 0 },
  ];
  const maxTier = Math.max(1, ...killTiers.map((t) => t.value));

  const battles = (g.victory || 0) + (g.defeat || 0);
  const winRate = battles > 0 ? ((g.victory || 0) / battles) * 100 : null;

  const kvkHistory = kvks
    .map((k) => ({ kvk: k, p: k.players?.find((pl) => String(pl.playerId) === g.id) }))
    .filter((x): x is { kvk: KvKItem; p: NonNullable<typeof x.p> } => Boolean(x.p));

  return (
    <div className="gov-detail-overlay" role="presentation" onClick={onClose}>
      <div
        className="gov-detail-modal"
        role="dialog"
        aria-modal="true"
        aria-label={g.name}
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" className="gov-detail-close" onClick={onClose} aria-label={vi ? 'Đóng' : 'Close'}>
          ✕
        </button>

        <header className="gov-detail-head">
          <GovernorAvatar src={g.avatar} frame={g.avatarFrame} name={g.name} size={84} />
          <div className="gov-detail-identity">
            <h3>{g.name}</h3>
            <div className="gov-detail-meta">
              <CopyIdButton id={g.id} lang={lang} />
              <span className="gov-ch-pill">CH {g.ch ?? '?'}</span>
              {g.kdRank ? <span className="gov-detail-chip">#{g.kdRank} KD 2676</span> : null}
              {g.civilization ? <span className="gov-detail-chip">{g.civilization}</span> : null}
            </div>
            <div className="gov-detail-alliance">
              {g.guildTag ? <span className="alliance-tag-badge">[{g.guildTag}]</span> : null}
              <span>{(g.guildTag && g.guildName) || g.alliance || (vi ? 'Không có liên minh' : 'No alliance')}</span>
            </div>
          </div>
        </header>

        <p className="gov-detail-scan">
          🕒 {vi ? 'Số liệu theo bản scan' : 'Numbers from the scan of'} {formatScan(g.snapshotTime, lang)}
        </p>

        <div className="gov-detail-stats">
          {headline.map((s) => (
            <div className={`gov-detail-stat tone-${s.tone}`} key={s.label}>
              <span className="gov-detail-stat-label">{s.label}</span>
              <b>{s.value}</b>
              {s.sub ? <small>{s.sub}</small> : null}
            </div>
          ))}
        </div>

        <div className="gov-detail-grid">
          {powerTotal > 0 && (
            <section className="gov-detail-section">
              <h4>{vi ? 'Cơ cấu Power' : 'Power breakdown'}</h4>
              <div className="gov-power-bar" aria-hidden="true">
                {powerParts.map((p) => (
                  <i key={p.key} className={`part-${p.key}`} style={{ width: `${(p.value / powerTotal) * 100}%` }} />
                ))}
              </div>
              <ul className="gov-detail-list">
                {powerParts.map((p) => (
                  <li key={p.key}>
                    <span><i className={`dot part-${p.key}`} />{p.label}</span>
                    <b>{c(p.value)}</b>
                    <small>{((p.value / powerTotal) * 100).toFixed(1)}%</small>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="gov-detail-section">
            <h4>{vi ? 'Lính đã hạ' : 'Units killed'} · {c(g.kills)}</h4>
            <ul className="gov-detail-list tiers">
              {killTiers.map((t) => (
                <li key={t.label}>
                  <span>{t.label}</span>
                  <span className="tier-bar"><i style={{ width: `${(t.value / maxTier) * 100}%` }} /></span>
                  <b>{c(t.value)}</b>
                </li>
              ))}
            </ul>
          </section>

          <section className="gov-detail-section">
            <h4>{vi ? 'Chiến đấu & hỗ trợ' : 'Battles & support'}</h4>
            <ul className="gov-detail-list">
              <li><span>{vi ? 'Thắng / Thua' : 'Victories / Defeats'}</span><b>{full.format(g.victory || 0)} / {full.format(g.defeat || 0)}</b></li>
              {winRate !== null && <li><span>{vi ? 'Tỉ lệ thắng' : 'Win rate'}</span><b>{winRate.toFixed(1)}%</b></li>}
              <li><span>{vi ? 'Do thám' : 'Scouts'}</span><b>{full.format(g.scoutTimes || 0)}</b></li>
              <li><span>{vi ? 'Tài nguyên thu thập' : 'Resources gathered'}</span><b>{c(g.rssGathered)}</b></li>
              <li><span>{vi ? 'Tài nguyên hỗ trợ' : 'Resource assistance'}</span><b>{c(g.rssAssistance)}</b></li>
            </ul>
          </section>

          <section className="gov-detail-section">
            <h4>Lost Kingdom</h4>
            <ul className="gov-detail-list">
              <li><span>{vi ? 'Số mùa tham gia' : 'Seasons played'}</span><b>{full.format(g.kvkParticipated || 0)}</b></li>
              <li><span>{vi ? 'Số lần làm Autarch' : 'Times named Autarch'}</span><b>{full.format(g.autarch || 0)}</b></li>
              <li><span>{vi ? 'Hạ nhiều nhất (1 mùa)' : 'Most units killed (season)'}</span><b>{c(g.kvkMostKilled)}</b></li>
              <li><span>{vi ? 'Mất nhiều nhất (1 mùa)' : 'Most units lost (season)'}</span><b>{c(g.kvkMostLost)}</b></li>
              <li><span>{vi ? 'Hồi nhiều nhất (1 mùa)' : 'Most units healed (season)'}</span><b>{c(g.kvkMostHealed)}</b></li>
            </ul>
          </section>
        </div>

        <section className="gov-detail-section gov-detail-kvk">
          <h4>{vi ? 'Thành tích các mùa KvK của KD 2676' : 'KD 2676 KvK seasons'}</h4>
          {kvkHistory.length === 0 ? (
            <p className="gov-detail-empty">
              {vi ? 'Không có trong dữ liệu các mùa KvK đã đồng bộ.' : 'Not found in the synced KvK seasons.'}
            </p>
          ) : (
            <div className="gov-detail-kvk-table">
              <table>
                <thead>
                  <tr>
                    <th>{vi ? 'Mùa' : 'Season'}</th>
                    <th className="num">{vi ? 'Hạng KD' : 'KD rank'}</th>
                    <th className="num">KP</th>
                    <th className="num">Dead</th>
                    <th className="num">{vi ? 'Hồi máu' : 'Healed'}</th>
                  </tr>
                </thead>
                <tbody>
                  {kvkHistory.map(({ kvk, p }) => (
                    <tr key={kvk.code}>
                      <td>
                        <b>{kvk.formattedCode}</b>
                        <small>{kvk.storyName}</small>
                      </td>
                      <td className="num">{p.kdRank ? `#${p.kdRank}` : '—'}</td>
                      <td className="num">{c(p.killPointsDiff ?? p.killPoints)}</td>
                      <td className="num">{c(p.deadDiff ?? p.dead)}</td>
                      <td className="num">{c(p.troopsHealedDiff ?? p.troopsHealed)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <footer className="gov-detail-foot">
          <a
            className="gov-detail-link"
            href={`https://app.rokstats.online/governor/${g.id}`}
            target="_blank"
            rel="noreferrer"
          >
            {vi ? 'Xem trên ROKStats ↗' : 'View on ROKStats ↗'}
          </a>
        </footer>
      </div>
    </div>
  );
}
