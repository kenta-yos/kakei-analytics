"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import BarChart, { TICK_GUTTER } from "@/components/charts/BarChart";
import { Card, CardTitle, ErrorBox, Legend, Loading, Page, PageTitle, Segmented, useApi } from "@/components/ui/kit";
import { ChevronDown } from "@/components/ui/icons";
import { signed, yen } from "@/lib/format";

type Mode = "month" | "quarter" | "year";

type Period = {
  label: string;
  shortLabel: string;
  partial: boolean;
  valuationMissing: boolean;
  income: number;
  expense: number;
  operating: number;
  investGain: number;
  operatingItems: { name: string; value: number }[];
  investItems: { name: string; value: number }[];
  total: number;
  netAssets: number | null;
  change: number | null;
  other: number | null;
  breakdown: { type: string; label: string; value: number; change: number; own: number; accounts: { name: string; value: number; change: number }[] }[];
};

type KessanData = {
  latestValuation: { year: number; month: number } | null;
  periods: Period[];
};

const MODES = [
  { value: "month" as const, label: "月次" },
  { value: "quarter" as const, label: "四半期" },
  { value: "year" as const, label: "年次" },
];

export default function KessanPage() {
  const [mode, setMode] = useState<Mode>("month");
  const { data, error, loading } = useApi<KessanData>(`/api/kessan?mode=${mode}`);
  const [sel, setSel] = useState<number | null>(null);
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [openPl, setOpenPl] = useState<string | null>(null);

  useEffect(() => setSel(null), [mode]);

  const periods = data?.periods ?? [];
  const idx = sel ?? periods.length - 1;
  const p = periods[idx];

  return (
    <Page>
      <PageTitle kicker="決算" title="資産と損益" />
      <Segmented options={MODES} value={mode} onChange={setMode} />

      {error && <ErrorBox message={error} />}
      {loading && !p && <Loading />}

      {p && (
        <>
          <Card className="flex flex-col gap-3">
            <div className="flex items-baseline justify-between">
              <h2 className="text-sm font-bold">純資産（BS）</h2>
              <span className="lbl">
                {p.label}
                {p.partial ? "（途中）" : ""}末
              </span>
            </div>
            <div className="flex flex-wrap items-baseline gap-x-2.5">
              <span className="text-[30px] font-bold">{p.netAssets === null ? "—" : yen(p.netAssets)}</span>
              {p.change !== null && (
                <span className={`text-sm font-bold ${p.change >= 0 ? "text-accent" : "text-over"}`}>{signed(p.change)}</span>
              )}
            </div>
            <Legend
              items={[
                { label: "投資関連資産", swatch: <span className="h-2.5 w-2.5 rounded-sm bg-accent" /> },
                { label: "生活資金", swatch: <span className="h-2.5 w-2.5 rounded-sm bg-[#C9DBEA]" /> },
              ]}
            />
            <div>
              <BarChart
                values={periods.map((x) => x.netAssets ?? 0)}
                highlight={periods.map((x) => x.breakdown.find((b) => b.type === "invest")?.value ?? 0)}
                height={150}
                selected={idx}
                onSelect={setSel}
                outlineSelected
                tickFormat={(v) => (v === 0 ? "0" : `${Math.round(v / 10000).toLocaleString("ja-JP")}万`)}
                pointLabels={periods.map((x) => x.label)}
                ariaLabel={`純資産の推移（投資関連資産と生活資金の積み上げ）。${periods[0]?.label}から${periods[periods.length - 1]?.label}まで`}
              />
              <div
                className="mt-1 grid"
                style={{ gridTemplateColumns: `repeat(${periods.length}, minmax(0, 1fr))`, marginLeft: TICK_GUTTER.left }}
              >
                {periods.map((x, i) => (
                  <span key={x.label} className={`text-center text-[10px] ${i === idx ? "font-bold text-ink" : "text-sub"}`}>
                    {x.shortLabel}
                  </span>
                ))}
              </div>
            </div>
            <div className="flex flex-col border-t border-line2">
              {p.breakdown.map((b) => {
                const isOpen = openGroup === b.type;
                return (
                  <div key={b.type} className="border-b border-line2">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenGroup(isOpen ? null : b.type)}
                      className="flex min-h-11 w-full items-center justify-between gap-2 py-2.5 text-left"
                    >
                      <span className="flex items-center gap-1 text-sm">
                        {b.label}
                        <ChevronDown size={14} className={`text-sub transition-transform ${isOpen ? "rotate-180" : ""}`} />
                      </span>
                      <span className="text-right">
                        <span className="text-sm font-bold">{yen(b.value)}</span>
                        <span className={`ml-1.5 text-xs font-medium ${b.change >= 0 ? "text-accent" : "text-over"}`}>{signed(b.change)}</span>
                      </span>
                    </button>
                    {p.change !== null && <GroupSplit type={b.type} own={b.own} moved={b.change - b.own} />}
                    {isOpen && (
                      <div className="mb-2.5 flex flex-col gap-1.5 rounded-[10px] bg-panel px-3 py-2.5">
                        {b.accounts.map((a) => (
                          <div key={a.name} className="flex items-baseline justify-between gap-2 text-[13px]">
                            <span className="min-w-0">{a.name}</span>
                            <span className="shrink-0 text-right">
                              <span className="font-bold">{yen(a.value)}</span>
                              <span className={`ml-1.5 text-xs ${a.change === 0 ? "text-mute" : a.change > 0 ? "text-accent" : "text-over"}`}>{signed(a.change)}</span>
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </Card>

          {p.valuationMissing && (
            <div className="card flex items-center justify-between gap-3 border-over-fill bg-over-soft p-4 text-[13px] leading-relaxed text-ink2">
              <span>
                {p.label}の投資の評価額が未入力です。投資の残高は
                {data?.latestValuation ? `${data.latestValuation.month}月末` : "前回"}
                の値のままで、運用損益も入っていません。
              </span>
              <Link href="/valuation" className="btn-small shrink-0">
                入力する
              </Link>
            </div>
          )}

          {p.change !== null && (
            <Card>
              <CardTitle>
                {p.label}に純資産が{p.change >= 0 ? "増えた" : "減った"}理由
              </CardTitle>
              <Drivers
                items={[
                  { name: "家計の収支", value: p.operating, color: "#1F5F8B" },
                  { name: "投資の運用損益", value: p.investGain, color: "#8FB8D8" },
                  { name: "その他の調整", value: p.other ?? 0, color: "#B9BBBF" },
                ]}
              />
              <p className="lbl mt-3 leading-relaxed">その他の調整＝純資産の増減のうち、収支と運用損益で説明できない分（評価額の未入力、口座残高の補正など）</p>
            </Card>
          )}

          <Card className="flex flex-col gap-3">
            <CardTitle>損益の推移（PL）</CardTitle>
            <Legend
              items={[
                { label: "家計の収支", swatch: <span className="h-2.5 w-2.5 rounded-sm bg-accent" /> },
                { label: "投資の運用損益", swatch: <span className="h-2.5 w-2.5 rounded-sm bg-invest" /> },
                {
                  label: "総合損益",
                  swatch: (
                    <span className="relative flex h-2.5 w-4 items-center">
                      <span className="h-[2px] w-full bg-[#C8661C]" />
                      <span className="absolute left-1/2 h-2 w-2 -translate-x-1/2 rounded-full bg-[#C8661C]" />
                    </span>
                  ),
                },
              ]}
            />
            <PlBars periods={periods} selected={idx} onSelect={setSel} />
            <div className="flex flex-col border-t border-line2">
              <PlRow name="収入" value={yen(p.income)} />
              <PlRow name="支出" value={yen(p.expense)} />
              <PlRow
                name="家計の収支"
                value={signed(p.operating)}
                tone={p.operating}
                items={p.operatingItems}
                open={openPl === "operating"}
                onToggle={() => setOpenPl(openPl === "operating" ? null : "operating")}
              />
              <PlRow
                name="投資の運用損益"
                value={signed(p.investGain)}
                tone={p.investGain}
                items={p.investItems}
                open={openPl === "invest"}
                onToggle={() => setOpenPl(openPl === "invest" ? null : "invest")}
              />
              <PlRow name={`総合損益（${p.label}）`} value={signed(p.total)} tone={p.total} bold />
            </div>
          </Card>
        </>
      )}
    </Page>
  );
}

function Drivers({ items }: { items: { name: string; value: number; color: string }[] }) {
  const max = Math.max(1, ...items.map((i) => Math.abs(i.value)));
  return (
    <div className="flex flex-col gap-2.5">
      {items.map((i) => (
        <div key={i.name} className="grid grid-cols-[104px_minmax(0,1fr)_84px] items-center gap-2">
          <span className="text-[13px]">{i.name}</span>
          <div className="relative h-3.5 rounded-sm bg-ground">
            <div className="absolute inset-y-0 left-1/2 w-px bg-[#C9C6BE]" />
            <div
              className="absolute inset-y-0 rounded-sm"
              style={{
                background: i.color,
                width: `${(Math.abs(i.value) / max) * 50}%`,
                ...(i.value >= 0 ? { left: "50%" } : { right: "50%" }),
              }}
            />
          </div>
          <span className={`text-right text-[13px] font-bold ${i.value >= 0 ? "text-accent" : "text-over"}`}>{signed(i.value)}</span>
        </div>
      ))}
    </div>
  );
}

/** 家計の収支・運用損益を棒で、その合計（総合損益）を折れ線で。すべて同じ目盛り */
function PlBars({ periods, selected, onSelect }: { periods: Period[]; selected: number; onSelect: (i: number) => void }) {
  const H = 130;
  const n = periods.length;
  const all = periods.flatMap((p) => [p.operating, p.investGain, p.total]);
  const hi = Math.max(1, ...all);
  const lo = Math.min(0, ...all);
  const y = (v: number) => 6 + ((hi - v) / (hi - lo || 1)) * (H - 12);
  const zero = y(0);
  const bar = (v: number) => ({ top: Math.min(y(v), zero), height: Math.max(v === 0 ? 0 : 1, Math.abs(y(v) - zero)) });
  const cx = (i: number) => ((i + 0.5) / n) * 100;
  const LINE = "#C8661C";

  return (
    <div>
      <div className="relative" style={{ height: H }}>
        {/* 0 の線 */}
        <div className="absolute inset-x-0 h-px bg-[#C9C6BE]" style={{ top: zero }} />
        <div className="absolute inset-0 grid gap-1" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
          {periods.map((p, i) => {
            const a = bar(p.operating);
            const b = bar(p.investGain);
            return (
              <button
                key={p.label}
                type="button"
                onClick={() => onSelect(i)}
                aria-label={`${p.label}を選択`}
                aria-pressed={i === selected}
                className={`relative rounded-md ${i === selected ? "bg-accent-soft" : ""}`}
              >
                <span className="absolute left-[10%] w-[38%] rounded-sm bg-accent" style={a} />
                <span className="absolute right-[10%] w-[38%] rounded-sm bg-invest" style={b} />
              </button>
            );
          })}
        </div>
        {/* 総合損益の折れ線 */}
        <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" viewBox={`0 0 100 ${H}`} preserveAspectRatio="none">
          <polyline
            points={periods.map((p, i) => `${cx(i)},${y(p.total)}`).join(" ")}
            fill="none"
            stroke={LINE}
            strokeWidth={2}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        {periods.map((p, i) => (
          <span
            key={p.label}
            className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full"
            style={{
              left: `${cx(i)}%`,
              top: y(p.total),
              width: i === selected ? 10 : 6,
              height: i === selected ? 10 : 6,
              background: i === selected ? "#fff" : LINE,
              border: i === selected ? `2px solid ${LINE}` : undefined,
            }}
          />
        ))}
      </div>
      <div className="mt-1 grid gap-1" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
        {periods.map((p, i) => (
          <span key={p.label} className={`text-center text-[10px] ${i === selected ? "font-bold text-ink" : "text-sub"}`}>
            {p.shortLabel}
          </span>
        ))}
      </div>
    </div>
  );
}

function PlRow({
  name,
  value,
  tone,
  bold,
  items,
  open,
  onToggle,
}: {
  name: string;
  value: string;
  tone?: number;
  bold?: boolean;
  items?: { name: string; value: number }[];
  open?: boolean;
  onToggle?: () => void;
}) {
  const toneClass = tone === undefined ? "" : tone >= 0 ? "text-accent" : "text-over";
  if (!items || !onToggle) {
    return (
      <div className={`flex justify-between border-b border-line2 py-2.5 text-sm ${bold ? "font-bold" : ""}`}>
        <span>{name}</span>
        <span className={`font-bold ${toneClass}`}>{value}</span>
      </div>
    );
  }
  return (
    <div className="border-b border-line2">
      <button type="button" aria-expanded={open} onClick={onToggle} className="flex min-h-11 w-full items-center justify-between gap-2 py-2.5 text-left text-sm">
        <span className="flex items-center gap-1">
          {name}
          <ChevronDown size={14} className={`text-sub transition-transform ${open ? "rotate-180" : ""}`} />
        </span>
        <span className={`font-bold ${toneClass}`}>{value}</span>
      </button>
      {open && (
        <div className="mb-2.5 flex flex-col gap-1.5 rounded-[10px] bg-panel px-3 py-2.5">
          {items.length === 0 && <span className="text-[13px] text-mute">なし</span>}
          {items.map((i) => (
            <div key={i.name} className="flex items-baseline justify-between gap-2 text-[13px]">
              <span className="min-w-0">{i.name}</span>
              <span className={`shrink-0 font-bold ${i.value === 0 ? "text-mute" : i.value > 0 ? "text-accent" : "text-over"}`}>{signed(i.value)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** グループの増減を「自分の損益」と「もう一方のグループとの間の移動」に分けて示す */
function GroupSplit({ type, own, moved }: { type: string; own: number; moved: number }) {
  const invest = type === "invest";
  const items = [
    { label: invest ? "運用損益" : "収支", value: own, tone: own >= 0 ? "text-accent" : "text-over" },
    ...(moved !== 0
      ? [
          {
            label: invest ? (moved > 0 ? "生活資金から移動" : "生活資金へ移動") : moved < 0 ? "投資関連へ移動" : "投資関連から移動",
            value: moved,
            tone: "text-sub",
          },
        ]
      : []),
  ];
  return (
    <div className="-mt-1 flex flex-wrap justify-end gap-1.5 pb-2.5">
      {items.map((it) => (
        <span key={it.label} className="rounded-full bg-panel px-2 py-0.5 text-[11px] text-ink2">
          {it.label} <b className={it.tone}>{signed(it.value)}</b>
        </span>
      ))}
    </div>
  );
}
