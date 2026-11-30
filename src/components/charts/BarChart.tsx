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
};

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
}: Props) {
  const { ref, width } = useWidth<HTMLDivElement>();
  const n = values.length;
  const top = mini ? 2 : 8;
  const hi = Math.max(1, ...values, refLine ?? 0) * (mini ? 1 : 1.08);
  const slot = width / Math.max(1, n);
  const gap = mini ? Math.min(2, slot * 0.25) : Math.min(6, slot * 0.28);
  const bw = Math.max(1, slot - gap);
  const h = (v: number) => (Math.max(0, v) / hi) * (height - top);
  const accent = "#1F5F8B";

  return (
    <div ref={ref} className="relative w-full">
      <svg width={width} height={height} role="img" aria-label={ariaLabel} className="block">
        {values.map((v, i) => {
          const x = i * slot + gap / 2;
          const partial = partialLast && i === n - 1;
          const dim = selected !== null && selected !== i;
          const fill = highlight ? "#BCD2E4" : accent;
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
            </g>
          );
        })}
        {line && line.values.length === n && (() => {
          const lo = Math.min(0, ...line.values);
          const hiL = Math.max(1, ...line.values);
          const pad = 10;
          const ly = (v: number) => pad + (1 - (v - lo) / (hiL - lo || 1)) * (height - pad * 2);
          const pts = line.values.map((v, i) => `${(i * slot + slot / 2).toFixed(1)},${ly(v).toFixed(1)}`);
          return (
            <g>
              {lo < 0 && <line x1={0} x2={width} y1={ly(0)} y2={ly(0)} stroke={line.color} strokeOpacity={0.4} strokeDasharray="2 3" />}
              <polyline points={pts.join(" ")} fill="none" stroke={line.color} strokeWidth={2.2} strokeLinejoin="round" />
              {line.values.map((v, i) => (
                <circle
                  key={i}
                  cx={i * slot + slot / 2}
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
        {refLine !== null && refLine > 0 && (
          <line x1={0} x2={width} y1={height - h(refLine)} y2={height - h(refLine)} stroke="#5D6066" strokeWidth={1.2} strokeDasharray="4 3" />
        )}
      </svg>
      {onSelect && (
        <div className="absolute inset-0 flex">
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
export function BarAxis({ months }: { months: { year: number; month: number }[] }) {
  const n = months.length;
  const step = n <= 12 ? 1 : n <= 24 ? 3 : 6;
  return (
    <div className="relative h-8 text-[11px] text-sub">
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
