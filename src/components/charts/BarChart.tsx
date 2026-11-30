"use client";
import { useEffect, useRef, useState } from "react";

type Props = {
  values: number[];
  /** 棒の中で濃く塗る部分（内訳の項目など）。values と同じ長さ */
  highlight?: number[] | null;
  /** 点線で引く横線（平均など） */
  refLine?: number | null;
  /** 最後の棒を途中の月として薄く描く */
  partialLast?: boolean;
  height?: number;
  selected?: number | null;
  onSelect?: (index: number) => void;
  pointLabels?: string[];
  ariaLabel: string;
  /** 小さい表示（一覧のミニグラフ）。余白と角丸を詰める */
  mini?: boolean;
  /** 棒の上に重ねる折れ線（棒とは別の目盛り。0 の位置に点線） */
  line?: { values: number[]; color: string } | null;
  /** 目盛りを付ける（棒は左、折れ線は右）。値の表示形式を渡す */
  tickFormat?: (v: number) => string;
  /** 選んだ棒を、ほかを薄くするのではなく枠で示す（積み上げの色をそろえたいとき） */
  outlineSelected?: boolean;
  /** 縦軸の下端を 0 ではなくこの値付近から始める（小さな変化を見せたいとき。tickFormat と一緒に使う） */
  yMin?: number;
};

/** 目盛りを付けるときの左右の余白（目盛りの数字を置く場所）。BarAxis にも同じ値を渡す */
export const TICK_GUTTER = { left: 40, right: 36 };

/** 目盛りの間隔（1・2・5 × 10^n） */
function niceStep(range: number, count = 4) {
  const raw = range / count;
  const mag = Math.pow(10, Math.floor(Math.log10(raw || 1)));
  const f = raw / mag;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * mag;
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(320);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(60, e.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return { ref, width };
}

export default function BarChart({
  values,
  highlight = null,
  refLine = null,
  partialLast = false,
  height = 160,
  selected = null,
  onSelect,
  pointLabels = [],
  ariaLabel,
  mini = false,
  line = null,
  tickFormat,
  outlineSelected = false,
  yMin,
}: Props) {
  const { ref, width } = useWidth<HTMLDivElement>();
  const n = values.length;
  const top = mini ? 2 : 8;
  const rawHi = Math.max(1, ...values, refLine ?? 0);
  const rawLo = tickFormat && yMin !== undefined ? Math.max(0, Math.min(yMin, ...values)) : 0;
  const barStep = tickFormat ? niceStep(rawHi - rawLo) : 0;
  const lo = tickFormat ? Math.floor(rawLo / barStep) * barStep : 0;
  const hi = tickFormat ? Math.ceil((rawHi + (rawHi - lo) * 0.02) / barStep) * barStep : rawHi * (mini ? 1 : 1.08);
  const padL = tickFormat ? TICK_GUTTER.left : 0;
  const padR = tickFormat && line ? TICK_GUTTER.right : 0;
  const inner = Math.max(10, width - padL - padR);
  const slot = inner / Math.max(1, n);
  const gap = mini ? Math.min(2, slot * 0.25) : Math.min(6, slot * 0.28);
  const bw = Math.max(1, slot - gap);
  const h = (v: number) => (Math.max(0, v - lo) / (hi - lo || 1)) * (height - top);
  const accent = "#1F5F8B";

  return (
    <div ref={ref} className="relative w-full">
      <svg width={width} height={height} role="img" aria-label={ariaLabel} className="block overflow-visible">
        {tickFormat &&
          Array.from({ length: Math.round((hi - lo) / barStep) + 1 }, (_, k) => lo + k * barStep).map((t) => (
            <line key={`g${t}`} x1={padL} x2={width - padR} y1={height - h(t)} y2={height - h(t)} stroke="#E3E1DB" strokeWidth={1} />
          ))}
        {values.map((v, i) => {
          const x = padL + i * slot + gap / 2;
          const partial = partialLast && i === n - 1;
          const dim = !outlineSelected && selected !== null && selected !== i;
          const fill = highlight ? (outlineSelected ? "#C9DBEA" : "#BCD2E4") : accent;
          const r = mini ? 1 : 3;
          return (
            <g key={i} opacity={dim ? 0.45 : 1}>
              <rect x={x} y={height - h(v)} width={bw} height={h(v)} rx={r} fill={fill} fillOpacity={partial ? 0.45 : 1} />
              {highlight && (
                <rect
                  x={x}
                  y={height - h(highlight[i] ?? 0)}
                  width={bw}
                  height={h(highlight[i] ?? 0)}
                  rx={r}
                  fill={accent}
                  fillOpacity={partial ? 0.5 : 1}
                />
              )}
              {outlineSelected && selected === i && (
                <rect
                  x={x - 2}
                  y={height - h(v) - 2}
                  width={bw + 4}
                  height={h(v) + 2}
                  rx={r + 1}
                  fill="none"
                  stroke="#1B1C1E"
                  strokeWidth={1.8}
                />
              )}
            </g>
          );
        })}
        {line && line.values.length === n && (() => {
          const rawLo = Math.min(0, ...line.values);
          const rawHiL = Math.max(1, ...line.values);
          const lStep = niceStep(rawHiL - rawLo, 3);
          const lo = tickFormat ? Math.floor(rawLo / lStep) * lStep : rawLo;
          const hiL = tickFormat ? Math.ceil(rawHiL / lStep) * lStep : rawHiL;
          const pad = tickFormat ? 0 : 10;
          const ly = (v: number) => top + pad + (1 - (v - lo) / (hiL - lo || 1)) * (height - top - pad * 2);
          const lTicks: number[] = [];
          if (tickFormat) for (let t = lo; t <= hiL + lStep / 2; t += lStep) lTicks.push(t);
          const cx = (i: number) => padL + i * slot + slot / 2;
          const pts = line.values.map((v, i) => `${cx(i).toFixed(1)},${ly(v).toFixed(1)}`);
          return (
            <g>
              {lo < 0 && <line x1={padL} x2={width - padR} y1={ly(0)} y2={ly(0)} stroke={line.color} strokeOpacity={0.4} strokeDasharray="2 3" />}
              {tickFormat &&
                lTicks.map((t) => (
                  <text key={t} x={width - padR + 6} y={ly(t)} fontSize={10} dominantBaseline="middle" fill={line.color}>
                    {tickFormat(t)}
                  </text>
                ))}
              <polyline points={pts.join(" ")} fill="none" stroke={line.color} strokeWidth={2.2} strokeLinejoin="round" />
              {line.values.map((v, i) => (
                <circle
                  key={i}
                  cx={cx(i)}
                  cy={ly(v)}
                  r={selected === i ? 4.5 : 2.6}
                  fill={selected === i ? "#fff" : line.color}
                  stroke={line.color}
                  strokeWidth={selected === i ? 2.2 : 0}
                />
              ))}
            </g>
          );
        })()}
        {tickFormat &&
          Array.from({ length: Math.round((hi - lo) / barStep) + 1 }, (_, k) => lo + k * barStep).map((t) => (
            <text key={`t${t}`} x={padL - 6} y={height - h(t)} fontSize={10} textAnchor="end" dominantBaseline="middle" fill="#5D6066">
              {tickFormat(t)}
            </text>
          ))}
        {refLine !== null && refLine > 0 && (
          <line x1={padL} x2={width - padR} y1={height - h(refLine)} y2={height - h(refLine)} stroke="#5D6066" strokeWidth={1.2} strokeDasharray="4 3" />
        )}
      </svg>
      {onSelect && (
        <div className="absolute inset-y-0 flex" style={{ left: padL, right: padR }}>
          {values.map((_, i) => (
            <button
              key={i}
              type="button"
              className="h-full flex-1"
              aria-label={pointLabels[i] ? `${pointLabels[i]}を選択` : `${i + 1}番目を選択`}
              aria-pressed={selected === i}
              onClick={() => onSelect(i)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/** 棒の下の月の目盛り。1月には年を添える。本数が多いときは間引く */
export function BarAxis({
  months,
  gutter,
}: {
  months: { year: number; month: number }[];
  /** BarChart に目盛りを付けたときは、同じ左右の余白を渡す */
  gutter?: { left: number; right: number };
}) {
  const n = months.length;
  const step = n <= 12 ? 1 : n <= 24 ? 3 : 6;
  return (
    <div className="relative h-8 text-[11px] text-sub" style={gutter ? { marginLeft: gutter.left, marginRight: gutter.right } : undefined}>
      {months.map((m, i) => {
        const show = m.month === 1 || (m.month - 1) % step === 0;
        if (!show) return null;
        return (
          <span
            key={i}
            className="absolute -translate-x-1/2 whitespace-nowrap text-center leading-tight"
            style={{ left: `${((i + 0.5) / n) * 100}%` }}
          >
            {m.month}
            {m.month === 1 && <span className="block font-bold text-ink2">{m.year}</span>}
          </span>
        );
      })}
    </div>
  );
}
