import type { ReactNode } from 'react';

/**
 * Camp emblems, drawn for this site on a 64x64 grid. They use the text colour; `cut` lines are
 * painted in --icon-cut, the colour of the badge behind the emblem.
 */
const mirror = (node: ReactNode) => (
  <>
    {node}
    <g transform="matrix(-1 0 0 1 64 0)">{node}</g>
  </>
);

const turns = (count: number) => Array.from({ length: count }, (_, i) => (i * 360) / count);

const LION = (
  <>
    {turns(12).map((a) => <path key={a} d="M22 16C25 10 28 5 34 2c-1 5 2 9 8 14z" transform={`rotate(${a} 32 32)`} />)}
    <circle cx="32" cy="32" r="21" />
    <path className="cut" d="M20 27c-1-5 3-8 6-6 4-2 8-2 12 0 3-2 7 1 6 6l-2 12c-2 6-6 9-10 9s-8-3-10-9z" />
    {mirror(<path className="cut" d="M24 29l5 2" />)}
    <path className="cut-fill" d="M27.500 36h9L32 41z" />
    <path className="cut" d="M32 41v3" />
  </>
);

const ICONS = {
  fire: (
    <path
      fillRule="evenodd"
      d="M35 3c1 11 16 18 16 36a19 19 0 0 1-38 1c0-9 6-13 8-21 4 3 6 7 6 11 6-7 9-16 8-27zm-3 51a8 8 0 0 0 8-8c0-6-5-8-7-14-4 5-9 8-9 14a8 8 0 0 0 8 8z"
    />
  ),
  earth: (
    <>
      <path d="M4 44 16 20l7 11L35 7l13 25 5-6 7 18z" />
      <path d="M8 49h48c-5 7-14 11-24 11S13 56 8 49z" />
      <circle cx="51" cy="13" r="5" />
    </>
  ),
  wind: (
    <g className="line">
      <path d="M57 11C48 4 16 4 8 11c8 8 40 8 49 0" />
      <path d="M13 24c12 6 28 6 40-1" />
      <path d="M19 34c9 5 20 5 29-1" />
      <path d="M25 44c6 4 13 3 19-1" />
      <path d="M31 53c3 2 6 1 9-1l-5 8" />
    </g>
  ),
  water: (
    <>
      <path d="M3 46C6 25 20 9 38 10c12 1 19 9 18 19-4-6-11-7-15-3-5 5-1 14 7 16 5 1 9 0 13-2v6z" />
      <path className="line" d="M5 56q7-6 14 0t13 0 13 0 14 0" />
    </>
  ),
  greenwood: (
    <>
      <path d="M25 61c4-8 4-14 2-23h10c-2 9-2 15 2 23z" />
      <g className="line thin">
        <path d="M32 40V7M32 27l-8-13M32 24l8-13" />
        {mirror(<path d="M30 41C27 31 17 32 6 25M20 31 14 14M27 57l-12 4" />)}
      </g>
    </>
  ),
  daybreak: (
    <>
      {turns(4).map((a) => <path key={a} d="M32 1 39 23 32 30 25 23z" transform={`rotate(${a} 32 32)`} />)}
      {turns(4).map((a) => <circle key={a} cx="13" cy="13" r="3.500" transform={`rotate(${a} 32 32)`} />)}
    </>
  ),
  northumbria: mirror(
    <>
      <path className="line thin" d="M14 58 48 12" />
      <path d="M36 9c8-7 19-5 25 5-1 7-6 13-13 16 0-8-4-15-12-21z" />
    </>,
  ),
  eastAnglia: (
    <>
      <path d="M18 7h28c4 8 4 16 0 24H18c4-8 4-16 0-24z" />
      <path className="line thin" d="M32 4v36" />
      <path d="M5 26c2 9 5 13 11 13h32c6 0 9-4 11-13 5 18-2 32-14 32H19C7 58 0 44 5 26z" />
      {[20, 32, 44].map((x) => <circle key={x} className="cut-fill" cx={x} cy="48" r="3.500" />)}
    </>
  ),
  wessex: (
    <>
      <path d="M26 7 21 12 6 20l6 3-3 5 15-2 9-6z" />
      <path d="M31 28C31 15 42 5 60 4c-4 5-4 9-2 14-5-1-8 2-8 8-5-2-8 0-10 5-3-3-6-4-9-3z" />
      <path className="line" d="M25 17c9 2 10 9 6 16-4 6-11 10-7 18 4 7 17 7 20-1 2-6-5-9-8-4" />
      <path className="line thin" d="M29 36 13 35M24 44l-12 6" />
    </>
  ),
  mercia: (
    <>
      <path d="M32 12c6 7 8 15 6 24l-6 12-6-12c-2-9 0-17 6-24z" />
      <path d="M32 41l9 20-9-5-9 5z" />
      <path d="M27 8l1-6 4 3 4-3 1 6z" />
      {mirror(
        <>
          <path d="M31 20 26 10l-9 4 7 3 2 7z" />
          <path d="M28 26C18 25 10 17 5 6c-4 18 1 33 21 33z" />
          <path className="cut" d="M6 19l15 11M8 29l14 5" />
          <path className="line thin" d="M26 42l-13 8" />
        </>,
      )}
    </>
  ),
  aeolia: (
    <>
      <path d="M31 3c15 8 20 21 17 34H31z" />
      <path d="M27 12v25H12z" />
      <path d="M5 41h54L48 53H16z" />
      <path className="line thin" d="M5 60q7-5 14 0t13 0 13 0 14 0" />
    </>
  ),
  dardania: (
    <>
      {turns(5).map((a) => <circle key={a} cx="32" cy="17" r="14" transform={`rotate(${a} 32 32)`} />)}
      <circle className="cut" cx="32" cy="32" r="15" />
      <path className="cut" d="M41 27a10 10 0 1 0 0 10M37 29a5.500 5.500 0 1 0-1 7M32 32h.1" />
      {turns(5).map((a) => <path key={a} className="cut" d="M41 20l5-7" transform={`rotate(${a} 32 32)`} />)}
    </>
  ),
  lycia: (
    <>
      {turns(12).map((a) => <path key={a} d="M26 15C28 9 31 5 36 1c-1 5 1 9 3 14z" transform={`rotate(${a} 32 32)`} />)}
      <circle cx="32" cy="32" r="19" />
      <circle className="cut-fill" cx="34" cy="33" r="14.500" />
      <circle cx="30" cy="31" r="11.500" />
    </>
  ),
  mycenae: LION,
  legionX: (
    <>
      <path d="M6 5c0 12 7 18 17 18h18c10 0 17-6 17-18 7 14 0 26-12 29l-4 19c-3 8-17 8-20 0l-4-19C6 31-1 19 6 5z" />
      {mirror(<path className="cut" d="M23 34l5 2M28 51h.1" />)}
      <path className="cut" d="M25 45c4-3 10-3 14 0" />
    </>
  ),
  legionXiii: LION,
  legionViii: (
    <>
      <path d="M32 4 49 10v16c0 11-7 18-17 23-10-5-17-12-17-23V10z" />
      <path className="cut" d="M32 4v46" />
      {mirror(
        <>
          <path className="line thin" d="M9 32c1 14 10 24 23 27" />
          <path d="M8 34c-6-4-7-10-4-16 5 5 6 10 4 16zM11 45C4 44 1 39 1 33c6 2 10 6 10 12zM18 54c-7 1-11-2-13-7 6-1 11 2 13 7z" />
        </>,
      )}
    </>
  ),
  legionV: (
    <>
      <path d="M4 56V32c0-11 8-17 20-17h9c4-8 15-10 22-4 6 5 6 13 6 21v17c0 7-10 8-12 1h5V38c-3 3-7 4-11 3v15H33V43H16v13z" />
      <path className="cut" d="M36 17c-6 6-4 17 3 20 6-3 8-11 6-18" />
      <circle className="cut-fill" cx="52" cy="21" r="2" />
    </>
  ),
};

export type CampIconName = keyof typeof ICONS;

/** Decorative: the camp name is always written next to it. */
export function CampIcon({ name }: { name: CampIconName }) {
  return (
    <svg className="camp-icon" viewBox="0 0 64 64" aria-hidden="true">
      {ICONS[name]}
    </svg>
  );
}
