import React, { useState } from 'react';
import { fmtNum } from './ui';
import { toPersianDigits } from '../lib/persian';

/** نمودارهای سبک SVG (بدون وابستگی خارجی)؛ همه‌ی مقادیر از API واقعی می‌آیند و هر نمودار توضیح متنی دارد. */

const COLORS = ['#0A0A0A', '#EAB308', '#0EA5E9', '#EF4444', '#10B981', '#8B5CF6'];

/** سقف محور را طوری می‌گیرد که چهار بازه‌ی هم‌اندازه با عدد صحیح داشته باشد (مثلاً ۴، ۸، ۲۰، ۴۰) */
function niceMax(v: number): number {
  const raw = Math.max(1, v) / 4;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / pow;
  const step = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * pow;
  return step * 4;
}

const shortDate = (iso: string): string => {
  try {
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`));
  } catch {
    return toPersianDigits(iso.slice(5));
  }
};

export interface Series {
  name: string;
  values: number[];
  color?: string;
}

export const LineChart: React.FC<{ dates: string[]; series: Series[]; height?: number; ariaLabel: string }> = ({ dates, series, height = 220, ariaLabel }) => {
  const [hover, setHover] = useState<number | null>(null);
  const W = 640;
  const H = height;
  const pad = { l: 38, r: 10, t: 12, b: 26 };
  const n = dates.length;
  const max = niceMax(Math.max(1, ...series.flatMap((s) => s.values)));
  const x = (i: number) => pad.l + (n <= 1 ? (W - pad.l - pad.r) / 2 : (i * (W - pad.l - pad.r)) / (n - 1));
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / max);
  const ticks = [0, 1, 2, 3, 4].map((i) => (max / 4) * i);
  const labelEvery = Math.max(1, Math.ceil(n / 7));
  const total = series.map((s) => `${s.name}: ${s.values.reduce((a, b) => a + b, 0)}`).join('، ');
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label={`${ariaLabel}. مجموع — ${total}`} onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="#e5e5e0" strokeDasharray="3 3" />
            <text x={pad.l - 6} y={y(t) + 4} textAnchor="end" fontSize="10" fill="#737373">
              {fmtNum(t)}
            </text>
          </g>
        ))}
        {dates.map((d, i) =>
          i % labelEvery === 0 ? (
            <text key={d} x={x(i)} y={H - 8} textAnchor="middle" fontSize="10" fill="#737373">
              {shortDate(d)}
            </text>
          ) : null
        )}
        {series.map((s, si) => {
          const color = s.color ?? COLORS[si % COLORS.length];
          const pts = s.values.map((v, i) => `${x(i)},${y(v)}`).join(' ');
          return (
            <g key={s.name}>
              <polyline points={pts} fill="none" stroke={color} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
              {n <= 40 && s.values.map((v, i) => <circle key={i} cx={x(i)} cy={y(v)} r={hover === i ? 4 : 2.4} fill={color} />)}
            </g>
          );
        })}
        {dates.map((d, i) => (
          <rect key={d} x={x(i) - (W - pad.l - pad.r) / Math.max(1, n - 1) / 2} y={pad.t} width={(W - pad.l - pad.r) / Math.max(1, n - 1)} height={H - pad.t - pad.b} fill="transparent" onMouseEnter={() => setHover(i)} />
        ))}
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={H - pad.b} stroke="#a3a3a3" strokeDasharray="2 2" />}
      </svg>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1 text-xs text-neutral-600" aria-live="polite">
        {series.map((s, si) => (
          <span key={s.name} className="inline-flex items-center gap-1.5">
            <span className="w-3 h-1.5 rounded-full" style={{ background: s.color ?? COLORS[si % COLORS.length] }} />
            {s.name}
            {hover !== null && <b className="text-neutral-900">{fmtNum(s.values[hover])}</b>}
          </span>
        ))}
        {hover !== null && <span className="text-neutral-400 ms-auto">{shortDate(dates[hover])}</span>}
      </div>
    </div>
  );
};

export const BarList: React.FC<{ rows: { label: string; value: number; secondary?: string }[]; max?: number; color?: string; emptyText?: string }> = ({
  rows,
  max,
  color = '#FACC15',
  emptyText = 'داده‌ای برای نمایش نیست.',
}) => {
  if (rows.length === 0) return <p className="text-sm text-neutral-500 py-4 text-center">{emptyText}</p>;
  const top = max ?? Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.label}>
          <div className="flex items-center justify-between text-xs mb-1">
            <span className="font-bold text-neutral-800 truncate">{r.label}</span>
            <span className="text-neutral-600 shrink-0 ms-2">
              {fmtNum(r.value)}
              {r.secondary && <span className="text-neutral-400"> · {r.secondary}</span>}
            </span>
          </div>
          <div className="h-2 rounded-full bg-neutral-100 overflow-hidden" role="presentation">
            <div className="h-full rounded-full" style={{ width: `${Math.max(2, (r.value / top) * 100)}%`, background: color }} />
          </div>
        </li>
      ))}
    </ul>
  );
};

export const Donut: React.FC<{ parts: { label: string; value: number; color: string }[]; ariaLabel: string }> = ({ parts, ariaLabel }) => {
  const total = parts.reduce((a, p) => a + p.value, 0);
  const R = 42;
  const C = 2 * Math.PI * R;
  let offset = 0;
  return (
    <div className="flex items-center gap-4">
      <svg viewBox="0 0 120 120" className="w-28 h-28 shrink-0" role="img" aria-label={`${ariaLabel}: ${parts.map((p) => `${p.label} ${p.value}`).join('، ')}`}>
        <circle cx="60" cy="60" r={R} fill="none" stroke="#f0f0ec" strokeWidth="16" />
        {total > 0 &&
          parts.map((p) => {
            const len = (p.value / total) * C;
            const el = (
              <circle key={p.label} cx="60" cy="60" r={R} fill="none" stroke={p.color} strokeWidth="16" strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-offset} transform="rotate(-90 60 60)" />
            );
            offset += len;
            return el;
          })}
        <text x="60" y="65" textAnchor="middle" fontSize="18" fontWeight="800" fill="#111">
          {fmtNum(total)}
        </text>
      </svg>
      <ul className="space-y-1.5 text-xs min-w-0">
        {parts.map((p) => (
          <li key={p.label} className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: p.color }} />
            <span className="text-neutral-700 truncate">{p.label}</span>
            <b className="text-neutral-900 ms-auto ps-2">{fmtNum(p.value)}</b>
          </li>
        ))}
      </ul>
    </div>
  );
};

/** پراکندگی جغرافیایی آگهی‌ها روی صفحه‌ی ساده‌ی تهران (بدون نقشه‌ی خارجی) */
export const GeoScatter: React.FC<{ points: { lat: number; lng: number; count: number }[] }> = ({ points }) => {
  if (points.length === 0) return <p className="text-sm text-neutral-500 py-6 text-center">در این بازه آگهی‌ای با موقعیت ثبت نشده است.</p>;
  const lats = points.map((p) => p.lat);
  const lngs = points.map((p) => p.lng);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats), minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
  const W = 320, H = 220, pad = 14;
  const sx = (lng: number) => pad + (maxLng === minLng ? (W - 2 * pad) / 2 : ((lng - minLng) / (maxLng - minLng)) * (W - 2 * pad));
  const sy = (lat: number) => pad + (maxLat === minLat ? (H - 2 * pad) / 2 : (1 - (lat - minLat) / (maxLat - minLat)) * (H - 2 * pad));
  const maxCount = Math.max(...points.map((p) => p.count));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto rounded-xl bg-[#f3f3ee] border border-neutral-200" role="img" aria-label={`پراکندگی ${points.length} نقطه‌ی ثبت آگهی در تهران`}>
      <text x={W - 8} y={14} textAnchor="end" fontSize="9" fill="#a3a3a3">
        شمال
      </text>
      {points.map((p, i) => (
        <circle key={i} cx={sx(p.lng)} cy={sy(p.lat)} r={3 + (p.count / maxCount) * 7} fill="#FACC15" fillOpacity="0.75" stroke="#0A0A0A" strokeWidth="0.8">
          <title>{`${p.count} آگهی`}</title>
        </circle>
      ))}
    </svg>
  );
};

export const SERIES_COLORS = COLORS;
