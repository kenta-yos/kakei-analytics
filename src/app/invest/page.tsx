"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import BarChart, { BarAxis, TICK_GUTTER } from "@/components/charts/BarChart";
import { Auto, Card, CardTitle, ErrorBox, Legend, Loading, Page, PageTitle, useApi } from "@/components/ui/kit";
import { CloseIcon, PencilIcon, PlusIcon, TrashIcon } from "@/components/ui/icons";
import { num, yen } from "@/lib/format";
import type { InvestData } from "@/lib/invest";

const ymText = (ym: number) => `${Math.floor(ym / 100)}年${ym % 100}月`;
const man = (v: number) => `${(v / 10000).toLocaleString("ja-JP", { maximumFractionDigits: 0 })}万`;

function addMonths(year: number, month: number, n: number) {
  const idx = year * 12 + (month - 1) + n;
  return { year: Math.floor(idx / 12), month: (idx % 12) + 1 };
}

export default function InvestPage() {
  const { data, error, loading, reload } = useApi<InvestData>("/api/invest");

  return (
    <Page>
      <PageTitle
        kicker="投資"
        title="投資の状況"
        right={
          <Link href="/valuation" className="btn-small shrink-0">
            <PencilIcon size={16} />
            評価額を入力
          </Link>
        }
      />
      {error && <ErrorBox message={error} />}
      {loading && !data && <Loading />}
      {data && <Body data={data} reload={reload} />}
    </Page>
  );
}

function Body({ data, reload }: { data: InvestData; reload: () => Promise<void> }) {
  const poolTotal = data.pool.reduce((s, p) => s + p.balance, 0);
  const investedTotal = data.invested.reduce((s, p) => s + p.value, 0);
  const costTotal = data.invested.reduce((s, p) => s + p.cost, 0);
  const total = poolTotal + investedTotal;

  // 投資に回せるお金: 原資 + まだ移していない貯蓄（投信）
  const available = poolTotal + data.savings.thisYear;
  const monthlyOut = data.monthlyFund + data.monthlyIdeco;
  const runway = monthlyOut > 0 ? Math.floor(available / monthlyOut) : null;
  const runwayEnd = runway !== null ? addMonths(data.year, data.month, runway) : null;


  const asOf = data.invested.map((i) => i.valuedYm).filter((v): v is number => v !== null);
  const oldestVal = asOf.length ? Math.min(...asOf) : null;
  const nowYm = data.year * 100 + data.month;

  return (
    <>
      {/* いまの金融資産 */}
      <Card className="flex flex-col gap-3">
        <div>
          <div className="lbl">
            いまの金融資産（<Auto>{data.month}月末</Auto>）
          </div>
          <div className="text-[30px] font-bold leading-tight">{yen(total)}</div>
        </div>
        <UnrealizedBlock value={investedTotal} cost={costTotal} />
        <StackBar
          parts={[
            ...data.invested.map((i) => ({ value: i.value, color: COLORS[i.name] })),
            ...data.pool.map((p) => ({ value: p.balance, color: COLORS[p.name] })),
          ]}
        />
        <div className="grid grid-cols-2 gap-2">
          <Group
            title="運用中"
            total={investedTotal}
            rows={data.invested.map((i) => ({
              name: i.name === "投資信託/SBI" ? "投資信託" : i.name,
              value: i.value,
              color: COLORS[i.name],
              sub: (
                <span className={`text-[11px] font-bold ${i.gain >= 0 ? "text-accent" : "text-over"}`}>
                  {i.gain >= 0 ? "+" : "−"}
                  {yen(Math.abs(i.gain))}
                  {i.cost > 0 && ` (${i.gain >= 0 ? "+" : "−"}${Math.abs((i.gain / i.cost) * 100).toFixed(1)}%)`}
                </span>
              ),
            }))}
          />
          <Group
            title="原資"
            total={poolTotal}
            rows={data.pool.map((p) => ({ name: p.name === "ゆうちょ(投資用)" ? "ゆうちょ投資" : p.name, value: p.balance, color: COLORS[p.name] }))}
          />
        </div>
        {oldestVal !== null && oldestVal < nowYm && (
          <Link href="/valuation" className="self-start text-[12px] text-accent">
            評価額は<Auto>{ymText(oldestVal)}末</Auto>時点 · 更新する ›
          </Link>
        )}
      </Card>

      {/* 投資に回せるお金 */}
      <Card className="flex flex-col gap-2.5">
        <div className="flex items-end justify-between gap-2">
          <div>
            <div className="lbl">投資に回せるお金</div>
            <div className="text-[26px] font-bold leading-tight">{yen(available)}</div>
          </div>
        </div>
        <StackBar
          parts={[
            ...data.pool.map((p) => ({ value: p.balance, color: COLORS[p.name] })),
            { value: data.savings.thisYear, color: SAVINGS_COLOR },
          ]}
        />
        <div className="grid grid-cols-3 gap-2 text-[12px]">
          {data.pool.map((p) => (
            <Legend1 key={p.name} color={COLORS[p.name]} name={p.name === "ゆうちょ(投資用)" ? "ゆうちょ投資" : p.name} value={p.balance} />
          ))}
          <Legend1
            color={SAVINGS_COLOR}
            name={
              <>
                <Auto>{data.year}年</Auto>の貯蓄
              </>
            }
            value={data.savings.thisYear}
            note={data.savings.thisYearUpTo ? <><Auto>{data.savings.thisYearUpTo}月</Auto>まで</> : undefined}
          />
        </div>
        {runway !== null && runwayEnd && (
          <Runway
            year={data.year}
            month={data.month}
            runway={runway}
            end={runwayEnd}
            fund={data.monthlyFund}
            ideco={data.monthlyIdeco}
          />
        )}
      </Card>

      <GainCard data={data} reload={reload} />
      <HistoryCard data={data} />
    </>
  );
}

const COLORS: Record<string, string> = {
  "投資信託/SBI": "#1F5F8B",
  iDeCo: "#3FA39A",
  "ゆうちょ(投資用)": "#E3A548",
  SBI証券: "#9C7BB5",
};
/** 今年の貯蓄（投信）: まだ原資に入っていないお金 */
const SAVINGS_COLOR = "#F1D8A6";

/** 割合の横棒（色ごとに区切る） */
function StackBar({ parts, height = 14 }: { parts: { value: number; color: string }[]; height?: number }) {
  const sum = parts.reduce((s, p) => s + Math.max(0, p.value), 0) || 1;
  return (
    <div className="flex w-full gap-[2px] overflow-hidden rounded-md" style={{ height }}>
      {parts
        .filter((p) => p.value > 0)
        .map((p, i) => (
          <span key={i} style={{ width: `${(p.value / sum) * 100}%`, background: p.color }} />
        ))}
    </div>
  );
}

/** 含み損益: 大きな金額と率、元本と増えた分の横棒 */
function UnrealizedBlock({ value, cost }: { value: number; cost: number }) {
  const gain = value - cost;
  const up = gain >= 0;
  const rate = cost > 0 ? (gain / cost) * 100 : 0;
  const base = Math.max(value, cost) || 1;
  return (
    <div className={`flex flex-col gap-2 rounded-xl p-3 ${up ? "bg-accent-soft" : "bg-over-soft"}`}>
      <div className="flex items-end justify-between gap-2">
        <div>
          <div className="text-[12px] font-bold text-ink2">含み{up ? "益" : "損"}</div>
          <div className={`text-[28px] font-bold leading-tight ${up ? "text-accent" : "text-over"}`}>
            {up ? "+" : "−"}
            {yen(Math.abs(gain))}
          </div>
        </div>
        <span className={`rounded-full px-2.5 py-1 text-[15px] font-bold text-white ${up ? "bg-accent" : "bg-over-fill"}`}>
          {up ? "+" : "−"}
          {Math.abs(rate).toFixed(1)}%
        </span>
      </div>
      <div className="flex h-3 w-full gap-[2px] overflow-hidden rounded">
        <span className="bg-[#8A8D93]/40" style={{ width: `${(Math.min(value, cost) / base) * 100}%` }} />
        <span className={up ? "bg-accent" : "bg-over-fill"} style={{ width: `${(Math.abs(gain) / base) * 100}%` }} />
      </div>
      <div className="flex justify-between text-[11px] text-sub">
        <span>元本 {yen(cost)}</span>
        <span>評価額 {yen(value)}</span>
      </div>
    </div>
  );
}

function Group({
  title,
  total,
  rows,
}: {
  title: string;
  total: number;
  rows: { name: string; value: number; color: string; sub?: React.ReactNode }[];
}) {
  return (
    <div className="flex flex-col gap-1.5 rounded-xl border border-line bg-panel p-2.5">
      <div className="flex items-baseline justify-between gap-1">
        <span className="text-[12px] font-bold">{title}</span>
        <span className="text-[13px] font-bold">{yen(total)}</span>
      </div>
      {rows.map((r) => (
        <div key={r.name} className="flex flex-col border-t border-line pt-1.5">
          <span className="flex min-w-0 items-center gap-1.5 text-[12px]">
            <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: r.color }} />
            <span className="truncate">{r.name}</span>
          </span>
          <span className="pl-4 text-[13px] font-bold">{yen(r.value)}</span>
          {r.sub && <div className="pl-4">{r.sub}</div>}
        </div>
      ))}
    </div>
  );
}

function Legend1({ color, name, value, note }: { color: string; name: React.ReactNode; value: number; note?: React.ReactNode }) {
  return (
    <div className="flex items-start gap-1.5">
      <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: color }} />
      <span className="min-w-0">
        <span className="block text-sub">{name}</span>
        <span className="block text-[14px] font-bold text-ink">{yen(value)}</span>
        {note && <span className="block text-[11px] text-sub">{note}</span>}
      </span>
    </div>
  );
}

/** 原資があと何か月もつか: 大きな数字と、月ごとに減っていくタイムライン */
function Runway({
  year,
  month,
  runway,
  end,
  fund,
  ideco,
}: {
  year: number;
  month: number;
  runway: number;
  end: { year: number; month: number };
  fund: number;
  ideco: number;
}) {
  const months = Array.from({ length: runway }, (_, i) => addMonths(year, month, i + 1));
  const n = Math.max(1, months.length);
  return (
    <div className="flex flex-col gap-3 rounded-xl bg-accent-soft p-3">
      <div className="grid grid-cols-2 gap-2">
        <div className="flex flex-col">
          <span className="lbl">あと</span>
          <span className="text-[28px] font-bold leading-tight text-accent">
            {runway}
            <span className="ml-0.5 text-base">か月</span>
          </span>
        </div>
        <div className="flex flex-col">
          <span className="lbl">続けられるのは</span>
          <span className="text-[20px] font-bold leading-[1.6] text-accent-deep">
            <Auto>
              {end.year}年{end.month}月
            </Auto>
            <span className="ml-0.5 text-sm">まで</span>
          </span>
        </div>
      </div>

      <div>
        <div className="flex h-3 gap-[2px]" role="img" aria-label={`${runway}か月分。${end.year}年${end.month}月まで`}>
          {months.map((m, i) => (
            <span
              key={`${m.year}-${m.month}`}
              className={`flex-1 bg-accent ${i === 0 ? "rounded-l" : ""} ${i === months.length - 1 ? "rounded-r" : ""}`}
              style={{ opacity: 1 - (i / n) * 0.75 }}
            />
          ))}
        </div>
        <div className="relative mt-1 h-4 text-[11px] text-sub">
          {months.map((m, i) =>
            m.month === 1 ? (
              <span key={i} className="absolute -translate-x-1/2 font-bold text-ink2" style={{ left: `${((i + 0.5) / n) * 100}%` }}>
                {m.year}
              </span>
            ) : null
          )}
        </div>
      </div>

      <div className="flex items-center justify-center gap-1.5 text-[13px]">
        <span className="rounded-lg bg-card px-2 py-1">
          投信 <b>{man(fund)}</b>
        </span>
        <span className="text-sub">＋</span>
        <span className="rounded-lg bg-card px-2 py-1">
          iDeCo <b>{man(ideco)}</b>
        </span>
        <span className="text-sub">＝</span>
        <span className="font-bold text-accent-deep">毎月 {man(fund + ideco)}</span>
      </div>
    </div>
  );
}

type Realized = InvestData["realized"][number];
type RealizedDraft = Partial<Realized>;

function GainCard({ data, reload }: { data: InvestData; reload: () => Promise<void> }) {
  const [editing, setEditing] = useState<RealizedDraft | null>(null);
  const realized = data.realized.reduce((s, r) => s + r.sellAmount - r.buyAmount, 0);
  const investedTotal = data.invested.reduce((s, p) => s + p.value, 0);
  const costTotal = data.invested.reduce((s, p) => s + p.cost, 0);
  const unrealized = investedTotal - costTotal;
  const net = realized + unrealized;
  const sign = (v: number) => (v >= 0 ? "+" : "−");
  const tone = (v: number) => (v >= 0 ? "text-accent" : "text-over");

  return (
    <Card className="flex flex-col gap-2.5">
      <CardTitle
        right={
          <button type="button" className="btn-small" onClick={() => setEditing({ soldYm: data.year * 100 + data.month })}>
            <PlusIcon size={16} />
            売却を追加
          </button>
        }
      >
        通算の損益
      </CardTitle>
      {investedTotal > 0 && <CushionChart value={investedTotal} cost={costTotal} realized={realized} />}

      {/* 通算 = 確定益 + 含み益 */}
      <div className="flex items-end justify-between gap-2 border-t border-line pt-2.5">
        <div>
          <div className="text-[12px] font-bold text-ink2">通算</div>
          <div className={`text-[24px] font-bold leading-tight ${tone(net)}`}>
            {sign(net)}
            {yen(Math.abs(net))}
          </div>
        </div>
        <div className="text-right text-[11px] leading-snug text-sub">
          <div>
            確定益 <b className={tone(realized)}>{sign(realized)}{yen(Math.abs(realized))}</b>
          </div>
          <div>
            含み{unrealized >= 0 ? "益" : "損"} <b className={tone(unrealized)}>{sign(unrealized)}{yen(Math.abs(unrealized))}</b>
          </div>
        </div>
      </div>

      <div className="mt-2 flex flex-col">
        <div className="lbl pb-1">売却済み</div>
        {data.realized.length === 0 && <p className="border-t border-line2 py-2 text-sm text-sub">まだありません</p>}
        {data.realized.map((r) => {
          const g = r.sellAmount - r.buyAmount;
          return (
            <button
              key={r.id}
              type="button"
              onClick={() => setEditing(r)}
              className="flex items-center justify-between gap-2 border-t border-line2 py-2 text-left"
            >
              <span className="min-w-0">
                <span className="block truncate text-[14px]">{r.itemName}</span>
                <span className="block text-[11px] text-sub">
                  {ymText(r.soldYm)} · {num(r.buyAmount)} → {num(r.sellAmount)}
                </span>
              </span>
              <span className={`shrink-0 text-[14px] font-bold ${tone(g)}`}>
                {sign(g)}
                {num(Math.abs(g))}
              </span>
            </button>
          );
        })}
      </div>
      {editing && (
        <RealizedSheet
          initial={editing}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await reload();
          }}
        />
      )}
    </Card>
  );
}

/**
 * いまの評価額を1本の棒にして、下がったときに何が減っていくかを示す。
 *   右から: 含み益（元本まで）→ 過去の確定益（通算ゼロまで）→ 通算マイナス
 */
function CushionChart({ value, cost, realized }: { value: number; cost: number; realized: number }) {
  const max = Math.max(value, cost) || 1;
  const breakEven = Math.max(0, cost - Math.max(0, realized));
  const pos = (v: number) => `${(Math.min(max, Math.max(0, v)) / max) * 100}%`;
  const pct = (v: number) => `${(((v - value) / value) * 100).toFixed(0)}%`;
  const gain = value - cost;
  const zones = [
    ...(gain > 0 ? [{ color: "#1F5F8B", name: "含み益", amount: gain, note: `元本まで ${pct(cost)}` }] : []),
    ...(realized > 0
      ? [{ color: "#E3A548", name: "過去の確定益を食う", amount: Math.min(realized, cost), note: `通算ゼロまで ${pct(breakEven)}` }]
      : []),
    ...(breakEven > 0 ? [{ color: "#D9D7D1", name: "ここより下は通算マイナス", amount: null as number | null, note: "" }] : []),
  ];
  const ticks = [
    { v: cost, label: "元本", sub: yen(cost) },
    ...(realized > 0 && breakEven > 0 ? [{ v: breakEven, label: "通算ゼロ", sub: yen(breakEven) }] : []),
  ];
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-line bg-panel p-3">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[12px] font-bold">投信・iDeCo が下がったら</span>
        <span className="text-[12px] text-sub">
          いま <b className="text-[14px] text-ink">{yen(value)}</b>
        </span>
      </div>
      <div className="relative pb-9">
        <div className="relative h-8 w-full overflow-hidden rounded-lg bg-[#D9D7D1]">
          {/* 確定益のぶん（通算ゼロ〜元本） */}
          {realized > 0 && (
            <span className="absolute inset-y-0" style={{ left: pos(breakEven), width: `calc(${pos(cost)} - ${pos(breakEven)})`, background: "#E3A548" }} />
          )}
          {/* 含み益のぶん（元本〜いま） */}
          {gain > 0 && <span className="absolute inset-y-0 bg-accent" style={{ left: pos(cost), right: 0 }} />}
          {/* 含み損のとき: いまより右（もう失った分）は薄く */}
          {gain < 0 && <span className="absolute inset-y-0 bg-white/60" style={{ left: pos(value), right: 0 }} />}
          {gain < 0 && <span className="absolute inset-y-0 w-[2px] bg-ink" style={{ left: pos(value) }} />}
        </div>
        {ticks.map((t) => (
          <div key={t.label} className="absolute top-0 flex -translate-x-1/2 flex-col items-center" style={{ left: pos(t.v) }}>
            <span className="h-10 w-[2px] bg-ink" />
            <span className="whitespace-nowrap text-[11px] font-bold leading-tight">{t.label}</span>
            <span className="whitespace-nowrap text-[10px] leading-tight text-sub">{t.sub}</span>
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-1">
        {zones.map((z) => (
          <div key={z.name} className="flex items-center justify-between gap-2 text-[12px]">
            <span className="flex min-w-0 items-center gap-1.5">
              <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: z.color }} />
              <span className="truncate">{z.name}</span>
              {z.amount !== null && <b className="shrink-0">{yen(z.amount)}</b>}
            </span>
            {z.note && <span className="shrink-0 text-[11px] font-bold text-ink2">{z.note}</span>}
          </div>
        ))}
      </div>
      {breakEven > 0 && realized > 0 && (
        <div className="rounded-[8px] bg-over-soft px-2.5 py-1.5 text-[12px] font-bold text-over">
          いまから {pct(breakEven).replace("-", "")} 下がるまでは通算プラス
        </div>
      )}
      {breakEven <= 0 && (
        <div className="rounded-[8px] bg-accent-soft px-2.5 py-1.5 text-[12px] font-bold text-accent">運用中がゼロになっても通算プラス</div>
      )}
    </div>
  );
}

function RealizedSheet({ initial, onClose, onSaved }: { initial: RealizedDraft; onClose: () => void; onSaved: () => void }) {
  const toInput = (ym?: number) => (ym ? `${Math.floor(ym / 100)}-${String(ym % 100).padStart(2, "0")}` : "");
  const [itemName, setItemName] = useState(initial.itemName ?? "");
  const [sold, setSold] = useState(toInput(initial.soldYm));
  const [buy, setBuy] = useState(initial.buyAmount !== undefined ? num(initial.buyAmount) : "");
  const [sell, setSell] = useState(initial.sellAmount !== undefined ? num(initial.sellAmount) : "");
  const [memo, setMemo] = useState(initial.memo ?? "");
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toNum = (v: string) => parseInt(v.replace(/[^0-9]/g, ""), 10) || 0;

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  async function send(method: "POST" | "DELETE") {
    setSaving(true);
    setError(null);
    try {
      const res =
        method === "DELETE"
          ? await fetch(`/api/realized-gains?id=${initial.id}`, { method })
          : await fetch("/api/realized-gains", {
              method,
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                id: initial.id,
                itemName,
                soldYm: sold ? Number(sold.replace("-", "")) : null,
                buyAmount: toNum(buy),
                sellAmount: toNum(sell),
                memo: memo.trim() || null,
              }),
            });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? "保存に失敗しました");
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存に失敗しました");
      setSaving(false);
    }
  }

  const field = "h-12 w-full min-w-0 rounded-[10px] border border-field bg-card px-3 text-[15px] outline-none focus:border-accent focus:ring-2 focus:ring-accent";
  const gain = toNum(sell) - toNum(buy);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 lg:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={initial.id ? "売却を編集" : "売却を追加"}
        className="flex max-h-[92vh] w-full max-w-[520px] flex-col gap-3 overflow-y-auto rounded-t-[20px] bg-card px-4 pb-[max(env(safe-area-inset-bottom),20px)] pt-2.5 lg:rounded-[20px] lg:pb-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-[5px] w-10 self-center rounded bg-field lg:hidden" />
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold">{initial.id ? "売却を編集" : "売却を追加"}</h2>
          <button type="button" onClick={onClose} aria-label="閉じる" className="flex h-11 w-11 items-center justify-center">
            <CloseIcon />
          </button>
        </div>
        <label className="flex flex-col gap-1">
          <span className="lbl">商品</span>
          <input className={field} value={itemName} onChange={(e) => setItemName(e.target.value)} placeholder="例: 個別株（SBI）" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="lbl">売った月</span>
          <input type="month" className={field} value={sold} onChange={(e) => setSold(e.target.value)} />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="flex min-w-0 flex-col gap-1">
            <span className="lbl">買った額（元本）</span>
            <input className={`${field} text-right font-bold`} inputMode="numeric" value={buy} onChange={(e) => setBuy(e.target.value)} />
          </label>
          <label className="flex min-w-0 flex-col gap-1">
            <span className="lbl">売った額</span>
            <input className={`${field} text-right font-bold`} inputMode="numeric" value={sell} onChange={(e) => setSell(e.target.value)} />
          </label>
        </div>
        <div className={`text-right text-[13px] font-bold ${gain >= 0 ? "text-accent" : "text-over"}`}>
          損益 {gain >= 0 ? "+" : "−"}
          {yen(Math.abs(gain))}
        </div>
        <label className="flex flex-col gap-1">
          <span className="lbl">メモ</span>
          <input className={field} value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="任意" />
        </label>
        {error && <p className="text-[13px] font-bold text-over">{error}</p>}
        {confirming ? (
          <div className="flex flex-col gap-2 rounded-[12px] border border-over bg-over-soft p-3">
            <p className="text-[14px] font-bold text-over">「{initial.itemName}」を削除しますか？</p>
            <p className="text-[12px] text-ink2">元に戻すことはできません。</p>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button type="button" className="btn-ghost h-12" onClick={() => setConfirming(false)} disabled={saving}>
                やめる
              </button>
              <button type="button" className="btn h-12 bg-over-fill text-[15px] text-white hover:bg-over" onClick={() => send("DELETE")} disabled={saving}>
                {saving ? "削除中…" : "削除する"}
              </button>
            </div>
          </div>
        ) : (
          <div className={`grid gap-2 pt-1 ${initial.id ? "grid-cols-[52px_minmax(0,1fr)]" : "grid-cols-1"}`}>
            {initial.id && (
              <button type="button" aria-label="この売却を削除" className="btn-ghost h-[52px] text-over" onClick={() => setConfirming(true)} disabled={saving}>
                <TrashIcon size={18} />
              </button>
            )}
            <button type="button" className="btn-primary" onClick={() => send("POST")} disabled={saving || !itemName.trim() || !sold}>
              {saving ? "保存中…" : "保存"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function HistoryCard({ data }: { data: InvestData }) {
  const h = data.history;
  const [sel, setSel] = useState<number | null>(null);
  if (h.length === 0) return null;
  const i = sel ?? h.length - 1;
  const cur = h[i];
  const before = i > 0 ? h[i - 1] : null;
  const total = (x: (typeof h)[number]) => x.pool + x.invested;
  const diff = (a: number, b: number | null) =>
    b === null ? null : (
      <span className={`ml-1.5 text-[11px] font-bold ${a - b >= 0 ? "text-accent" : "text-over"}`}>
        {a - b >= 0 ? "+" : "−"}
        {num(Math.abs(a - b))}
      </span>
    );

  return (
    <Card className="flex flex-col gap-2.5">
      <CardTitle>これまでの推移</CardTitle>
      <div className="flex flex-col gap-1 rounded-xl border border-line bg-panel p-3">
        <span className="lbl"><Auto>{ymText(cur.ym)}末</Auto>の金融資産</span>
        <span className="text-[22px] font-bold leading-tight">
          {yen(total(cur))}
          {diff(total(cur), before && total(before))}
        </span>
        <div className="mt-1 grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 border-t border-line pt-1.5 text-[13px]">
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-accent" />運用中（評価額）
          </span>
          <span className="text-right font-bold">
            {yen(cur.invested)}
            {diff(cur.invested, before && before.invested)}
          </span>
          <span className="flex items-center gap-1.5 pl-4 text-sub">
            <span className="h-[3px] w-2.5 bg-over-fill" />元本 / 含み益
          </span>
          <span className="text-right text-sub">
            {num(cur.cost)} / <span className={cur.invested - cur.cost >= 0 ? "text-accent" : "text-over"}>{cur.invested - cur.cost >= 0 ? "+" : "−"}{num(Math.abs(cur.invested - cur.cost))}</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#C9DBEA]" />原資
          </span>
          <span className="text-right font-bold">
            {yen(cur.pool)}
            {diff(cur.pool, before && before.pool)}
          </span>
        </div>
      </div>
      <BarChart
        values={h.map(total)}
        highlight={h.map((x) => x.invested)}
        line={{ values: h.map((x) => x.invested - x.cost), color: "#C8661C" }}
        outlineSelected
        tickFormat={(v) => (v === 0 ? "0" : `${Math.round(v / 10000).toLocaleString("ja-JP")}万`)}
        height={190}
        selected={i}
        onSelect={setSel}
        pointLabels={h.map((x) => ymText(x.ym))}
        ariaLabel="月末の金融資産。濃い部分が運用中、薄い部分が原資。折れ線は含み益。棒をタップでその月の金額を表示"
      />
      <BarAxis months={h.map((x) => ({ year: Math.floor(x.ym / 100), month: x.ym % 100 }))} gutter={TICK_GUTTER} />
      <Legend
        items={[
          { label: "棒の高さ＝金融資産（運用中＋原資）", swatch: <span className="flex h-3 w-2.5 flex-col overflow-hidden rounded-sm"><span className="flex-1 bg-[#C9DBEA]" /><span className="flex-1 bg-accent" /></span> },
          { label: "含み益（右）", swatch: <span className="h-[3px] w-3.5 bg-over-fill" /> },
        ]}
      />
    </Card>
  );
}
