import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { getCampStyle, getKvkMap } from '../lib/kvkCamps';
import { CampIcon } from './CampIcon';
import { formatDay, type CurrentKvkInfo } from './CurrentKvkCard';

export interface KvkKingdomRow {
  kingdom: number;
  camp: number;
  power: number;
  kp: number;
  /** Results of the season itself; absent until the war has started */
  seasonKp?: number;
  seasonDead?: number;
  seasonHealed?: number;
  king?: string;
  kingTag?: string;
  updated?: string;
}

interface KvkDetailsModalProps {
  kvk: CurrentKvkInfo;
  status: 'active' | 'ended' | 'upcoming';
  homeKingdom: number;
  lang: 'vi' | 'en';
  onClose: () => void;
}

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 });
const short = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const showShort = (n: number) => (n > 0 ? short.format(n) : '—');
const show = (n: number) => (n > 0 ? compact.format(n) : '—');

export function KvkDetailsModal({ kvk, status, homeKingdom, lang, onClose }: KvkDetailsModalProps) {
  const vi = lang === 'vi';
  const map = getKvkMap(kvk.storyId);
  const [view, setView] = useState<'map' | 'table'>(map ? 'map' : 'table');
  const [hovered, setHovered] = useState<number | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [links, setLinks] = useState<Record<number, string>>({});
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    const prevFocus = document.activeElement as HTMLElement | null;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus({ preventScroll: true });
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      prevFocus?.focus({ preventScroll: true });
    };
  }, [onClose]);

  const rows = kvk.kingdoms ?? [];
  // Draw a line from each camp's panel to its land; re-measured whenever the layout changes.
  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (view !== 'map' || !stage) return;
    const measure = () => {
      const box = stage.getBoundingClientRect();
      const next: Record<number, string> = {};
      stage.querySelectorAll<HTMLElement>('[data-card]').forEach((card) => {
        const camp = Number(card.dataset.card);
        const pin = stage.querySelector<HTMLElement>(`[data-pin="${camp}"]`);
        if (!pin) return;
        const from = card.getBoundingClientRect();
        const to = pin.getBoundingClientRect();
        const x1 = to.left + to.width / 2 - box.left;
        const y1 = to.top + to.height / 2 - box.top;
        const x0 = (from.left < to.left ? from.right : from.left) - box.left;
        const y0 = from.top + from.height / 2 - box.top;
        const mid = (x0 + x1) / 2;
        next[camp] = `M${x0} ${y0}C${mid} ${y0} ${mid} ${y1} ${x1} ${y1}`;
      });
      setLinks(next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [view, kvk.code]);

  const hasResults = rows.some((r) => r.seasonKp);
  const camps = [...new Set(rows.map((r) => r.camp))].sort((a, b) => a - b).map((camp) => {
    const kingdoms = rows
      .filter((r) => r.camp === camp)
      .sort((a, b) => (hasResults ? (b.seasonKp ?? 0) - (a.seasonKp ?? 0) : b.power - a.power));
    return {
      camp,
      ...getCampStyle(kvk.storyId, camp),
      kingdoms,
      power: kingdoms.reduce((n, r) => n + r.power, 0),
      kp: kingdoms.reduce((n, r) => n + r.kp, 0),
      seasonKp: kingdoms.reduce((n, r) => n + (r.seasonKp ?? 0), 0),
      seasonDead: kingdoms.reduce((n, r) => n + (r.seasonDead ?? 0), 0),
    };
  });
  const topPower = Math.max(1, ...rows.map((r) => r.power));
  const topKp = Math.max(1, ...rows.map((r) => r.seasonKp ?? 0));
  const updated = rows.reduce<string | undefined>((max, r) => (r.updated && (!max || r.updated > max) ? r.updated : max), undefined);

  const statusLabel = {
    upcoming: vi ? 'Chuẩn bị' : 'Preparation',
    active: vi ? 'Đang diễn ra' : 'In progress',
    ended: vi ? 'Đã kết thúc' : 'Ended',
  }[status];

  const dates = [
    { label: vi ? 'Khai chiến' : 'War phase', value: kvk.battleDate || kvk.startDate },
    { label: vi ? 'Di dân' : 'Immigration', value: kvk.immigrationDate },
    { label: vi ? 'Kết thúc' : 'Ends', value: kvk.endDate },
  ].filter((d) => d.value);

  const compare: { key: 'power' | 'kp' | 'seasonKp' | 'seasonDead'; label: string }[] = hasResults
    ? [
        { key: 'power', label: 'Power' },
        { key: 'seasonKp', label: vi ? 'KP trong mùa' : 'KP gained' },
        { key: 'seasonDead', label: vi ? 'Tử trận' : 'Deaths' },
      ]
    : [
        { key: 'power', label: 'Power' },
        { key: 'kp', label: 'Kill Points' },
      ];

  return createPortal(
    <div className="kvk-details-overlay" onClick={onClose}>
      <div
        className={`kvk-details-modal${view === 'map' ? ' is-map' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="kvk-details-title"
        onClick={(e) => e.stopPropagation()}
      >
        <button ref={closeRef} type="button" className="gov-detail-close" onClick={onClose} aria-label={vi ? 'Đóng' : 'Close'}>
          ✕
        </button>

        <header className="kvk-details-head">
          <h3 id="kvk-details-title">{kvk.name}</h3>
          <div className="gov-detail-meta">
            <span className="gov-detail-chip">{kvk.code}</span>
            <span className={`my-kvk-status-pill ${status}`}>{statusLabel}</span>
            <span className="kvk-details-count">
              {rows.length} {vi ? 'vương quốc' : 'kingdoms'} · {camps.length} {vi ? 'phe' : 'camps'}
            </span>
          </div>
          <dl className="kvk-details-dates">
            {dates.map((d) => (
              <div key={d.label}>
                <dt>{d.label}</dt>
                <dd>{formatDay(d.value, lang)}</dd>
              </div>
            ))}
          </dl>
        </header>

        {map && (
          <div className="kvk-details-views" role="group" aria-label={vi ? 'Kiểu xem' : 'View'}>
            <button type="button" aria-pressed={view === 'map'} onClick={() => setView('map')}>
              {vi ? 'Bản đồ' : 'Map'}
            </button>
            <button type="button" aria-pressed={view === 'table'} onClick={() => setView('table')}>
              {vi ? 'Bảng' : 'Table'}
            </button>
          </div>
        )}

        {view === 'table' && (
        <div className="kvk-details-compare">
          {compare.map(({ key, label }) => {
            const total = camps.reduce((n, c) => n + c[key], 0) || 1;
            return (
              <div className="kvk-details-compare-row" key={key}>
                <span>{label}</span>
                <div className="kvk-details-bar">
                  {camps.map((c) => (
                    <i
                      key={c.camp}
                      style={{ flexGrow: c[key] / total, '--camp': c.color } as CSSProperties}
                      title={`${c.name}: ${show(c[key])}`}
                    >
                      {((c[key] / total) * 100).toFixed(0)}%
                    </i>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
        )}

        {view === 'map' && map && (
          <div className="kvk-map-stage" ref={stageRef}>
            {(['left', 'right'] as const).map((side) => (
              <div className={`kvk-map-col ${side}`} key={side}>
                {camps
                  .filter((c) => map.pins[c.camp]?.side === side)
                  .sort((a, b) => map.pins[a.camp].y - map.pins[b.camp].y)
                  .map((c) => (
                    <section
                      key={c.camp}
                      data-card={c.camp}
                      className={`kvk-map-card${c.camp === kvk.yourCamp ? ' is-yours' : ''}${hovered === c.camp ? ' is-hot' : ''}`}
                      style={{ '--camp': c.color } as CSSProperties}
                      onMouseEnter={() => setHovered(c.camp)}
                      onMouseLeave={() => setHovered(null)}
                    >
                      <h4>
                        {c.icon && <CampIcon name={c.icon} />}
                        <span>{c.name}</span>
                        {c.camp === kvk.yourCamp && <em>{vi ? 'Phe mình' : 'Yours'}</em>}
                      </h4>
                      <div className={`kvk-map-row kvk-map-labels${hasResults ? ' has-results' : ''}`}>
                        <span>KD</span>
                        <span>Power</span>
                        <span>KP</span>
                        {hasResults && <span>{vi ? 'Tử trận' : 'Dead'}</span>}
                      </div>
                      <ul>
                        {c.kingdoms.map((r) => (
                          <li key={r.kingdom} className={r.kingdom === homeKingdom ? 'is-home' : undefined}>
                            <div className={`kvk-map-row${hasResults ? ' has-results' : ''}`}>
                              <b>{r.kingdom}</b>
                              <span>{showShort(r.power)}</span>
                              <span>{showShort(hasResults ? r.seasonKp ?? 0 : r.kp)}</span>
                              {hasResults && <span>{showShort(r.seasonDead ?? 0)}</span>}
                            </div>
                            {!hasResults && (
                              <p title={r.king}>
                                👑 {r.kingTag && `[${r.kingTag}] `}{r.king || '—'}
                              </p>
                            )}
                            <i style={{ width: `${hasResults ? ((r.seasonKp ?? 0) / topKp) * 100 : (r.power / topPower) * 100}%` }} />
                          </li>
                        ))}
                      </ul>
                      <div className="kvk-map-total">
                        {hasResults ? (
                          <>
                            <span><b>{show(c.seasonKp)}</b> KP</span>
                            <span><b>{show(c.seasonDead)}</b> {vi ? 'tử trận' : 'dead'}</span>
                          </>
                        ) : (
                          <>
                            <span><b>{show(c.power)}</b> power</span>
                            <span><b>{show(c.kp)}</b> KP</span>
                          </>
                        )}
                      </div>
                    </section>
                  ))}
              </div>
            ))}

            <svg className="kvk-map-links" aria-hidden="true">
              {camps.map((c) => links[c.camp] && (
                <path key={c.camp} d={links[c.camp]} stroke={c.color} className={hovered === c.camp ? 'is-hot' : undefined} />
              ))}
            </svg>
            <div className="kvk-map-canvas">
              <img
                src={map.src}
                width={map.width}
                height={map.height}
                alt={vi ? 'Bản đồ vị trí các phe' : 'Map of where each camp starts'}
              />
              {camps.filter((c) => map.pins[c.camp]).map((c) => {
                const pin = map.pins[c.camp];
                return (
                  <span
                    key={c.camp}
                    data-pin={c.camp}
                    className={`kvk-map-pin${hovered === c.camp ? ' is-hot' : ''}`}
                    style={{ left: `${pin.x}%`, top: `${pin.y}%`, '--camp': c.color } as CSSProperties}
                    title={c.name}
                    onMouseEnter={() => setHovered(c.camp)}
                    onMouseLeave={() => setHovered(null)}
                  >
                    {c.icon ? <CampIcon name={c.icon} /> : c.camp}
                  </span>
                );
              })}
            </div>
          </div>
        )}

        {view === 'table' && (
        <div className="kvk-details-camps">
          {camps.map((c) => (
            <section
              key={c.camp}
              className={`kvk-details-camp${c.camp === kvk.yourCamp ? ' is-yours' : ''}`}
              style={{ '--camp': c.color } as CSSProperties}
            >
              <div className="kvk-details-camp-head">
                <h4>
                  {c.icon && <CampIcon name={c.icon} />}
                  {c.name}
                  {c.camp === kvk.yourCamp && <em>{vi ? 'Phe mình' : 'Yours'}</em>}
                </h4>
                <p>
                  {hasResults ? (
                    <><b>{show(c.seasonKp)}</b> KP · <b>{show(c.seasonDead)}</b> {vi ? 'tử trận' : 'dead'}</>
                  ) : (
                    <><b>{show(c.power)}</b> power · <b>{show(c.kp)}</b> KP</>
                  )}
                </p>
              </div>
              <table className={hasResults ? 'has-results' : undefined}>
                <thead>
                  <tr>
                    <th scope="col">KD</th>
                    <th scope="col" className="num">Power</th>
                    <th scope="col" className="num">KP</th>
                    {hasResults ? (
                      <>
                        <th scope="col" className="num">{vi ? 'Tử trận' : 'Dead'}</th>
                        <th scope="col" className="num">{vi ? 'Hồi phục' : 'Healed'}</th>
                      </>
                    ) : (
                      <th scope="col">{vi ? 'Vua' : 'King'}</th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {c.kingdoms.map((r) => (
                    <tr key={r.kingdom} className={r.kingdom === homeKingdom ? 'is-home' : undefined}>
                      <th scope="row">#{r.kingdom}</th>
                      <td className="num">{show(r.power)}</td>
                      {hasResults ? (
                        <>
                          <td className="num">{show(r.seasonKp ?? 0)}</td>
                          <td className="num">{showShort(r.seasonDead ?? 0)}</td>
                          <td className="num">{showShort(r.seasonHealed ?? 0)}</td>
                        </>
                      ) : (
                        <>
                          <td className="num">{show(r.kp)}</td>
                          <td className="king" title={r.king}>
                            {r.kingTag && <small>[{r.kingTag}]</small>} {r.king || '—'}
                          </td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ))}
        </div>
        )}

        <p className="kvk-details-note">
          {hasResults
            ? vi
              ? 'Power là lúc vào mùa. KP, tử trận và hồi phục là số trong riêng mùa này. Nguồn ROKStats.'
              : 'Power is at the start of the season. KP, dead and healed were gained during it. Source: ROKStats.'
            : vi
            ? `Power và KP tính trên 1.200 người mạnh nhất mỗi vương quốc. Nguồn ROKStats, cập nhật ${formatDay(updated, lang)}.`
            : `Power and KP cover each kingdom's top 1,200 players. Source: ROKStats, updated ${formatDay(updated, lang)}.`}
        </p>
      </div>
    </div>,
    document.body
  );
}
