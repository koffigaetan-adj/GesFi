import { useId } from 'react';
import { AVATARS } from '../lib/avatars.js';

const HAIR = '#2a1c16';
const SHINE = '#6b4a38';
// Contour du haut de la tête : sert aux cheveux courts et aux dégradés.
const SCALP = 'M29 45C26 14 74 14 71 45L68 39C65 30 58 29 50 29s-15 1-18 10Z';

/** Mèches torsadées : un trait épais, des reflets en pointillés qui dessinent la torsade. */
const Twists = ({ lines, width = 6 }) => (
  <g fill="none" strokeLinecap="round">
    <path d={lines} stroke={HAIR} strokeWidth={width} />
    <path d={lines} stroke={SHINE} strokeWidth={width / 3} strokeDasharray="0.5 4.500" />
  </g>
);
const Curls = ({ points, r = 6 }) => (
  <g fill={HAIR}>
    {points.map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r={r} />)}
    {points.map(([x, y]) => <path key={`s${x}-${y}`} d={`M${x - 2} ${y - 1}q2-3 4 0`} fill="none" stroke={SHINE} strokeWidth="1.200" />)}
  </g>
);
const TOP = [[36, 27], [43, 22], [51, 20], [59, 22], [65, 28], [40, 29], [49, 27], [58, 29]];

/** Ce qui passe derrière la tête. */
function Back({ hair }) {
  if (hair === 'puffs') return <g fill={HAIR}><circle cx="27" cy="27" r="14" /><circle cx="73" cy="27" r="14" /></g>;
  if (hair === 'bun') return <circle cx="50" cy="15" r="12" fill={HAIR} />;
  if (hair === 'curls') return <Curls r={9} points={[[30, 36], [28, 49], [31, 61], [70, 36], [72, 49], [69, 61]]} />;
  if (hair === 'braids') return <Twists width={4.500} lines="M30 36V84M25 40V80M35 34V60M70 36V84M75 40V80M65 34V60" />;
  if (hair === 'longTwists') return <Twists lines="M31 34q-6 18-3 40M26 42q-4 14-1 26M69 34q6 18 3 40M74 42q4 14 1 26M37 30q-9 10-9 24M63 30q9 10 9 24" />;
  return null;
}

/** Ce qui passe devant le front. */
function Front({ hair, cloth, fade }) {
  const sides = <path d={SCALP} fill={`url(#${fade})`} />;
  switch (hair) {
    case 'fadeTwists':
      return <>{sides}<Twists width={5.500} lines="M36 32l-4-9M42 30l-2-12M49 29V15M56 30l3-12M63 32l6-9M39 31l-6-5M60 31l8-3M46 29l-2-10M53 29l2-10" /></>;
    case 'twists':
      return (
        <>
          <path d={SCALP} fill={HAIR} />
          <Twists width={5.500} lines="M50 22q-12 0-20 15M50 22q-10 3-12 17M50 22q-3 6-3 16M50 22q6 4 8 16M50 22q12 2 15 17M50 22q14-2 21 15M50 22l-9-6M50 22l10-6" />
        </>
      );
    case 'fadeCurls':
      return <>{sides}<Curls points={TOP} r={5.500} /></>;
    case 'fadeCurlsF':
      return <>{sides}<Curls points={[...TOP, [34, 33], [45, 31], [33, 39]]} r={6} /></>;
    case 'waves':
      return (
        <>
          {sides}
          <path d="M31 36c2-19 36-19 38 0-8-9-30-9-38 0Z" fill={HAIR} />
          <path d="M38 27q3-3 6 0t6 0 6 0 6 0M36 31q3-3 6 0t6 0 6 0 6 0 5 0" fill="none" stroke={SHINE} strokeWidth="1.300" />
        </>
      );
    case 'lineFade':
      return (
        <>
          {sides}
          <path d="M31 33C32 9 70 9 70 33c-9-6-29-6-39 0Z" fill={HAIR} />
          <path d="M31 40l9-7" stroke="#f6e6d8" strokeWidth="1.600" strokeLinecap="round" />
        </>
      );
    case 'cap':
      return (
        <>
          {sides}
          <g fill={cloth}>
            <path d="M28 35c0-26 44-26 44 0-12-5-32-5-44 0Z" />
            <path d="M68 29q16-1 18 6-9 2-18 0Z" />
            <circle cx="50" cy="16" r="2.500" />
          </g>
        </>
      );
    default: // cheveux ramenés avec une raie
      return (
        <>
          <path d="M29 45C25 12 75 12 71 45c-3-13-9-18-21-18s-18 5-21 18Z" fill={HAIR} />
          <path d="M50 21.500v6" stroke={SHINE} strokeWidth="1.200" />
        </>
      );
  }
}

export default function Avatar({ id, size = 40 }) {
  const a = AVATARS.find((x) => x.id === id);
  const fade = useId();
  if (!a) return null;
  const woman = a.label.startsWith('Femme');
  return (
    <svg className="avatar" viewBox="0 0 100 100" width={size} height={size} aria-hidden="true">
      <defs>
        <linearGradient id={fade} gradientUnits="userSpaceOnUse" x1="0" y1="24" x2="0" y2="46">
          <stop offset="0" stopColor={HAIR} />
          <stop offset="1" stopColor={HAIR} stopOpacity="0.080" />
        </linearGradient>
      </defs>
      <rect width="100" height="100" fill={a.bg} />
      {/* Épaules et col */}
      <path d={woman ? 'M13 100c2-17 17-26 37-26s35 9 37 26Z' : 'M6 100c2-18 20-28 44-28s42 10 44 28Z'} fill={a.top} />
      <path d={woman ? 'M39 76q11 12 22 0' : 'M37 74q13 12 26 0'} fill="none" stroke="#00000040" strokeWidth="3" strokeLinecap="round" />
      {/* La tête entière, un peu réduite par rapport au buste. */}
      <g transform="translate(50 44) scale(0.920) translate(-50 -46)">
        <Back hair={a.hair} />
        <path d={woman ? 'M43 62h14v17c-3 5-11 5-14 0Z' : 'M40.500 60h19v18c-4 6-15 6-19 0Z'} fill={a.skin} />
        <path d="M42 68q8 8 16 0v-6H42Z" fill="#0000001c" />
        <circle cx="30" cy="49" r="4.500" fill={a.skin} />
        <circle cx="70" cy="49" r="4.500" fill={a.skin} />
        <path d={woman ? 'M30 42c0-28 40-28 40 0v9c-1 10-12 22-20 22S31 61 30 51Z' : 'M30 42c0-28 40-28 40 0v13c0 7-12 18-20 18S30 62 30 55Z'} fill={a.skin} />
        {a.extra === 'earrings' && <g fill="none" stroke="#f4b740" strokeWidth="1.800"><circle cx="29.500" cy="57" r="3.500" /><circle cx="70.500" cy="57" r="3.500" /></g>}
        {a.stubble && <path d="M31 54c2 12 12 19 19 19s17-7 19-19c-4 8-8 7-11 6-5-3-11-3-16 0-3 1-7 2-11-6Z" fill={HAIR} opacity="0.550" />}
        <Front hair={a.hair} cloth={a.cloth} fade={fade} />
        <g fill="#1c110c"><ellipse cx="41.500" cy="47.500" rx="2.500" ry="2.300" /><ellipse cx="58.500" cy="47.500" rx="2.500" ry="2.300" /></g>
        <g fill="#fff"><circle cx="42.300" cy="46.800" r="0.700" /><circle cx="59.300" cy="46.800" r="0.700" /></g>
        <g fill="none" stroke="#2a1a12" strokeLinecap="round">
          {/* Paupières et sourcils */}
          <path d={woman ? 'M37.500 46q4-3 8 0l-8 0M54.500 46q4-3 8 0M37.500 46l-2-1.500M62.500 46l2-1.500' : 'M38 45.500q3.500-2 7 0M55 45.500q3.500-2 7 0'} strokeWidth="1.400" />
          <path d={woman ? 'M36.500 41q5-3.500 10-1M53.500 40q5-2.500 10 1' : 'M36 41.500q5-2.500 11-.5M53 41q6-2 11 .5'} strokeWidth={woman ? 1.600 : 2.600} />
          {/* Nez */}
          <path d="M51 47q.5 6 1.500 8.500-1.500 2-5 .5" strokeWidth="1.200" opacity="0.650" />
        </g>
        {woman ? (
          <path d="M43.500 63q3.500-3 6.500-1 3-2 6.500 1-6.500 7-13 0Z" fill="#a8434a" />
        ) : (
          <path d="M43.500 63q7 4 13-.5" fill="none" stroke="#4a2018" strokeWidth="2.200" strokeLinecap="round" />
        )}
        {a.extra === 'glasses' && (
          <g fill="#ffffff1c" stroke="#2b2d34" strokeWidth="1.500">
            <rect x="34" y="43" width="14" height="10" rx="3" />
            <rect x="52" y="43" width="14" height="10" rx="3" />
            <path d="M48 46.500h4M34 45.500l-4-1M66 45.500l4-1" fill="none" />
          </g>
        )}
      </g>
      {a.extra === 'headphones' && (
        <g fill="#2b2d34">
          <path d="M31 70q19 17 38 0" fill="none" stroke="#2b2d34" strokeWidth="3.500" />
          <rect x="25" y="63" width="10" height="14" rx="4" />
          <rect x="65" y="63" width="10" height="14" rx="4" />
        </g>
      )}
    </svg>
  );
}

/** Avatar choisi, sinon l'initiale. */
export const UserBadge = ({ user }) =>
  AVATARS.some((a) => a.id === user.image)
    ? <Avatar id={user.image} size={38} />
    : <span aria-hidden="true">{(user.name || user.email)[0].toUpperCase()}</span>;
