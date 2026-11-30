"use client";
import { useEffect, useState } from "react";
import AnalysisHeader from "@/components/analysis/AnalysisHeader";
import LineChart from "@/components/charts/LineChart";
import { Card, CardTitle, ErrorBox, Legend, Loading, Page, Segmented, Skeleton, useApi } from "@/components/ui/kit";
import { ChevronDown, CloseIcon, PlusIcon, TrashIcon } from "@/components/ui/icons";
import { num, yen } from "@/lib/format";
import type { BonusPlanRule, BonusRow } from "@/lib/analysis";

type YM = { year: number; month: number };
type Usage = { year: number; month: number; bonus: number; used: number; rate: number };
type BonusData = {
  latestDate: string;
  standardAllocation: number;
  current: YM & { balance: number };
  lastBonus: YM & { allocation: number };
  monthsSince: number;
  usage: Usage | null;
  pastUsage: Usage[];
  rows: BonusRow[];
  plans: BonusPlanRule[];
};

/** 編集中の予定。id がなければ新規 */
type Editing = Partial<BonusPlanRule> & { kind: "支出" | "収入"; startYm: number };

const INTERVALS = [
  { value: 0, label: "1回だけ" },
  { value: 1, label: "毎月" },
  { value: 2, label: "2か月ごと" },
  { value: 3, label: "3か月ごと" },
  { value: 6, label: "半年ごと" },
  { value: 12, label: "毎年" },
  { value: 24, label: "2年ごと" },
];

const ymOf = (y: number, m: number) => y * 100 + m;
const ymText = (ym: number) => `${Math.floor(ym / 100)}年${ym % 100}月`;
const ymInput = (ym: number) => `${Math.floor(ym / 100)}-${String(ym % 100).padStart(2, "0")}`;
const parseYmInput = (v: string) => (v ? Number(v.replace("-", "")) : null);

function freqLabel(r: Pick<BonusPlanRule, "intervalMonths" | "startYm" | "endYm">) {
  const m = r.startYm % 100;
  if (r.intervalMonths === 0) return `${ymText(r.startYm)}だけ`;
  const base =
    r.intervalMonths === 1 ? "毎月" : r.intervalMonths === 12 ? `毎年${m}月` : r.intervalMonths === 24 ? `2年ごと（${m}月）` : `${r.intervalMonths}か月ごと`;
  return `${base} · ${ymText(r.startYm)}〜${r.endYm ? ymText(r.endYm) : ""}`;
}

function lastYm(r: BonusPlanRule) {
  if (r.intervalMonths === 0) return r.startYm;
  return r.endYm;
}

export default function BonusPage() {
  const { data, error, loading, reload } = useApi<BonusData>("/api/analysis/bonus");
  const [editing, setEditing] = useState<Editing | null>(null);

  return (
    <Page>
      <AnalysisHeader title="特別経費B" exportQuery={data ? "view=bonus" : null} exportLabel="特別経費Bの資金繰り" />
      {error && <ErrorBox message={error} />}
      {loading && !data && <Loading />}
      {data && (
        <>
          <Summary data={data} />
          <BalanceChart data={data} />
          <MonthTable data={data} onEdit={setEditing} />
          <PlanList data={data} onEdit={setEditing} />
          <UsageCard data={data} />
        </>
      )}
      {editing && data && (
        <RuleSheet
          initial={editing}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await reload();
          }}
        />
      )}
    </Page>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 残高のまとめとグラフ
// ─────────────────────────────────────────────────────────────────────────────

function Summary({ data }: { data: BonusData }) {
  const future = data.rows.filter((r) => r.status !== "done");
  const end = data.rows[data.rows.length - 1];
  const lowest = future.length ? future.reduce((a, b) => (b.end < a.end ? b : a)) : null;
  return (
    <Card className="grid grid-cols-2 gap-3">
      <div>
        <div className="lbl">いまの残高（{data.current.month}月末）</div>
        <div className={`text-2xl font-bold ${data.current.balance < 0 ? "text-over" : ""}`}>{yen(data.current.balance)}</div>
      </div>
      <div>
        <div className="lbl">
          {end.year}年{end.month}月末（見込み）
        </div>
        <div className={`text-2xl font-bold ${end.end < 0 ? "text-over" : ""}`}>{yen(end.end)}</div>
      </div>
      {lowest && (
        <div className={`col-span-2 rounded-[10px] px-3 py-2 text-[13px] font-bold ${lowest.end < 0 ? "bg-over-soft text-over" : "bg-accent-soft text-accent"}`}>
          {lowest.end < 0
            ? `${lowest.year}年${lowest.month}月末に ${yen(lowest.end)} まで下がる見込み`
            : `この先いちばん少ないのは ${lowest.year}年${lowest.month}月末の ${yen(lowest.end)}`}
        </div>
      )}
    </Card>
  );
}

function BalanceChart({ data }: { data: BonusData }) {
  const rows = data.rows;
  const lastDone = rows.map((r) => r.status === "done").lastIndexOf(true);
  const actual = rows.map((r, i) => (i <= lastDone ? r.end : null));
  const projection = rows.map((r, i) => (i >= lastDone ? r.end : null));
  const n = rows.length;

  return (
    <Card className="flex flex-col gap-2">
      <CardTitle>月末の残高</CardTitle>
      <LineChart
        xCount={n}
        height={150}
        series={[
          { values: actual, color: "#1F5F8B", width: 2.4 },
          { values: projection, color: "#1F5F8B", width: 2.2, dash: "5 4", endDot: true },
        ]}
        markers={lastDone >= 0 ? [{ index: lastDone, label: "いま" }] : []}
        ariaLabel="特別経費Bの月末残高。実績と、予定からの見込み"
      />
      <div className="relative h-8 text-[11px] text-sub">
        {rows.map((r, i) =>
          r.month === 1 || (r.month - 1) % 3 === 0 ? (
            <span
              key={i}
              className="absolute -translate-x-1/2 whitespace-nowrap text-center leading-tight"
              style={{ left: `calc(4px + (100% - 8px) * ${n <= 1 ? 0 : i / (n - 1)})` }}
            >
              {r.month}
              {r.month === 1 && <span className="block font-bold text-ink2">{r.year}</span>}
            </span>
          ) : null
        )}
      </div>
      <Legend
        items={[
          { label: "実績", swatch: <span className="h-[3px] w-3.5 bg-accent" /> },
          { label: "予定からの見込み", swatch: <span className="w-3.5 border-t-2 border-dashed border-accent" /> },
        ]}
      />
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 月ごとの収支
// ─────────────────────────────────────────────────────────────────────────────

function MonthTable({ data, onEdit }: { data: BonusData; onEdit: (e: Editing) => void }) {
  const [open, setOpen] = useState<number | null>(null);
  const firstFuture = data.rows.findIndex((r) => r.status !== "done");

  return (
    <Card className="flex flex-col">
      <CardTitle>月ごとの収支</CardTitle>
      <div className="grid grid-cols-[64px_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.15fr)_14px] gap-x-2 pb-1.5 text-right text-[11px] text-sub">
        <span className="text-left">月</span>
        <span>入る</span>
        <span>出る</span>
        <span>月末残高</span>
        <span />
      </div>
      {data.rows.map((r, i) => {
        const ym = ymOf(r.year, r.month);
        const isOpen = open === ym;
        return (
          <div key={ym}>
            {i === firstFuture && (
              <div className="flex items-center gap-2 py-1.5 text-[11px] font-bold text-accent">
                <span className="h-px flex-1 bg-accent-line" />
                ここから見込み
                <span className="h-px flex-1 bg-accent-line" />
              </div>
            )}
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => setOpen(isOpen ? null : ym)}
              className={`grid w-full grid-cols-[64px_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.15fr)_14px] items-center gap-x-2 border-t border-line2 py-2.5 text-right text-[13px] ${
                r.status === "done" ? "" : "bg-panel/60"
              }`}
            >
              <span className="text-left">
                <span className="block font-bold leading-tight">
                  {r.month === 1 || i === 0 ? <span className="text-[10px] font-normal text-sub">{r.year} </span> : null}
                  {r.month}月
                </span>
                <span className="text-[10px] text-sub">{r.status === "done" ? "実績" : r.status === "current" ? "途中" : "予定"}</span>
              </span>
              <span className={r.in >= 100000 ? "font-bold text-accent" : ""}>{num(r.in)}</span>
              <span>{num(r.out)}</span>
              <span className={`text-[15px] font-bold ${r.end < 0 ? "text-over" : ""}`}>{num(r.end)}</span>
              <ChevronDown size={14} className={`text-sub transition-transform ${isOpen ? "rotate-180" : ""}`} />
            </button>
            {isOpen && <MonthDetail row={r} standard={data.standardAllocation} plans={data.plans} onEdit={onEdit} />}
          </div>
        );
      })}
    </Card>
  );
}

type Tx = { id: number; date: string; itemName: string | null; expenseAmount: number };

function MonthDetail({
  row,
  standard,
  plans,
  onEdit,
}: {
  row: BonusRow;
  standard: number;
  plans: BonusPlanRule[];
  onEdit: (e: Editing) => void;
}) {
  const [txs, setTxs] = useState<Tx[] | null>(null);
  const hasActual = row.status !== "future";
  useEffect(() => {
    if (!hasActual) return;
    fetch(`/api/transactions?year=${row.year}&month=${row.month}&category=${encodeURIComponent("特別経費B")}&type=支出&limit=200`)
      .then((r) => r.json())
      .then((j) => setTxs(j.data ?? []));
  }, [hasActual, row.year, row.month]);

  const ym = ymOf(row.year, row.month);
  const ruleOf = (id: number) => plans.find((p) => p.id === id);
  const outItems = row.items.filter((i) => i.kind === "支出");
  const inItems = row.items.filter((i) => i.kind === "収入");
  const line = "flex justify-between gap-2 py-1 text-[13px]";

  const planButton = (it: BonusRow["items"][number]) => {
    const rule = ruleOf(it.ruleId);
    return (
      <button key={`${it.ruleId}`} type="button" className={`${line} w-full text-left`} onClick={() => rule && onEdit(rule)}>
        <span className="min-w-0">
          {it.itemName}
          {rule && <span className="ml-1.5 text-[11px] text-sub">{freqLabel(rule).split(" · ")[0]}</span>}
        </span>
        <span className="shrink-0 font-bold">{yen(it.amount)}</span>
      </button>
    );
  };

  return (
    <div className="mb-2 flex flex-col gap-3 rounded-[10px] bg-panel px-3 py-3">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 text-[13px]">
        <span className="text-sub">前月からの繰越</span>
        <span className="text-right">{yen(row.start)}</span>
        <span className="text-sub">＋ 入る</span>
        <span className="text-right">{yen(row.in)}</span>
        <span className="text-sub">− 出る</span>
        <span className="text-right">{yen(row.out)}</span>
        <span className="border-t border-line pt-1 font-bold">月末の残高</span>
        <span className={`border-t border-line pt-1 text-right font-bold ${row.end < 0 ? "text-over" : ""}`}>{yen(row.end)}</span>
      </div>

      <div>
        <div className="lbl mb-0.5">入る</div>
        <div className={line}>
          <span>
            {row.allocation !== null ? "予算の配分" : "毎月の配分（標準予算）"}
            {row.status === "future" && row.allocation !== null && <span className="ml-1.5 text-[11px] text-sub">保存済み</span>}
          </span>
          <span className="font-bold">{yen(row.allocation ?? standard)}</span>
        </div>
        {inItems.map(planButton)}
        {row.status === "future" && inItems.length > 0 && row.allocation !== null && row.in === row.allocation && (
          <p className="text-[11px] text-sub">保存済みの配分のほうが大きいので、収入の予定は配分に含まれているとみなしています。</p>
        )}
      </div>

      <div>
        <div className="mb-0.5 flex items-baseline justify-between">
          <span className="lbl">出る{hasActual ? "（実績）" : "（予定）"}</span>
          {hasActual && <span className="lbl">予定 {num(row.plannedOut)} → 実績 {num(row.spent ?? 0)}</span>}
        </div>
        {hasActual ? (
          <>
            {!txs && <Skeleton className="my-1 h-3.5 w-2/3" />}
            {txs?.length === 0 && <p className="py-1 text-[13px] text-sub">支出はありません</p>}
            {txs?.map((t) => (
              <div key={t.id} className={line}>
                <span className="min-w-0">
                  <span className="text-sub">{t.date.slice(5).replace("-", "/")}</span> {t.itemName || "—"}
                </span>
                <span className="shrink-0 font-bold">{yen(t.expenseAmount)}</span>
              </div>
            ))}
            {outItems.length > 0 && (
              <details className="mt-1 text-[13px]">
                <summary className="cursor-pointer py-1 text-sub">この月の予定（{outItems.length}件）</summary>
                {outItems.map(planButton)}
              </details>
            )}
          </>
        ) : (
          <>
            {outItems.length === 0 && <p className="py-1 text-[13px] text-sub">予定なし</p>}
            {outItems.map(planButton)}
          </>
        )}
      </div>

      {row.status !== "done" && (
        <button type="button" className="btn-small self-start" onClick={() => onEdit({ kind: "支出", startYm: ym, intervalMonths: 0 })}>
          <PlusIcon size={16} />
          この月に予定を追加
        </button>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 予定（ルール）の一覧
// ─────────────────────────────────────────────────────────────────────────────

function PlanList({ data, onEdit }: { data: BonusData; onEdit: (e: Editing) => void }) {
  const [kind, setKind] = useState<"支出" | "収入">("支出");
  const [showEnded, setShowEnded] = useState(false);
  const firstOpen = data.rows.find((r) => r.status !== "done");
  const fromYm = firstOpen ? ymOf(firstOpen.year, firstOpen.month) : 0;

  const all = data.plans.filter((p) => p.kind === kind);
  const isActive = (p: BonusPlanRule) => {
    const l = lastYm(p);
    return l === null || l >= fromYm;
  };
  const active = all.filter(isActive).sort((a, b) => b.intervalMonths - a.intervalMonths || a.startYm - b.startYm);
  const ended = all.filter((p) => !isActive(p)).sort((a, b) => b.startYm - a.startYm);
  const monthlyTotal = active.filter((p) => p.intervalMonths === 1).reduce((s, p) => s + p.amount, 0);

  const row = (p: BonusPlanRule, dim = false) => (
    <button
      key={p.id}
      type="button"
      onClick={() => onEdit(p)}
      className={`flex w-full items-center justify-between gap-2 border-t border-line2 py-2.5 text-left ${dim ? "text-sub" : ""}`}
    >
      <span className="min-w-0">
        <span className="block truncate text-[14px] font-medium">{p.itemName}</span>
        <span className="block text-[11px] text-sub">{freqLabel(p)}</span>
      </span>
      <span className="shrink-0 text-[14px] font-bold">{yen(p.amount)}</span>
    </button>
  );

  return (
    <Card className="flex flex-col">
      <CardTitle
        right={
          <button
            type="button"
            className="btn-small"
            onClick={() => onEdit({ kind, startYm: fromYm || ymOf(data.current.year, data.current.month), intervalMonths: kind === "収入" ? 12 : 1 })}
          >
            <PlusIcon size={16} />
            追加
          </button>
        }
      >
        予定
      </CardTitle>
      <Segmented
        options={[
          { value: "支出" as const, label: "支出" },
          { value: "収入" as const, label: "収入（積み増し）" },
        ]}
        value={kind}
        onChange={(v) => {
          setKind(v);
          setShowEnded(false);
        }}
      />
      <div className="mt-2">
        {kind === "支出" && monthlyTotal > 0 && <p className="pb-1.5 text-[12px] text-sub">毎月の予定の合計 {yen(monthlyTotal)}</p>}
        {kind === "収入" && (
          <p className="pb-1.5 text-[12px] text-sub">
            毎月の配分（標準予算 {yen(data.standardAllocation)}）に上乗せする額。賞与の積み増しなどを入れます。
          </p>
        )}
        {active.length === 0 && <p className="border-t border-line2 py-3 text-sm text-sub">これからの予定はありません。</p>}
        {active.map((p) => row(p))}
        {ended.length > 0 && (
          <button type="button" className="min-h-11 w-full border-t border-line2 text-[13px] text-accent" onClick={() => setShowEnded((s) => !s)}>
            {showEnded ? "終わった予定を隠す" : `終わった予定（${ended.length}件）`}
          </button>
        )}
        {showEnded && ended.map((p) => row(p, true))}
      </div>
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 予定の編集シート
// ─────────────────────────────────────────────────────────────────────────────

function RuleSheet({ initial, onClose, onSaved }: { initial: Editing; onClose: () => void; onSaved: () => void }) {
  const [kind, setKind] = useState<"支出" | "収入">(initial.kind);
  const [itemName, setItemName] = useState(initial.itemName ?? "");
  const [amount, setAmount] = useState(initial.amount !== undefined ? num(initial.amount) : "");
  const [interval, setIntervalMonths] = useState(initial.intervalMonths ?? 0);
  const [start, setStart] = useState(ymInput(initial.startYm));
  const [end, setEnd] = useState(initial.endYm ? ymInput(initial.endYm) : "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/special-b-plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: initial.id,
          kind,
          itemName,
          amount: parseInt(amount.replace(/[^0-9]/g, ""), 10) || 0,
          intervalMonths: interval,
          startYm: parseYmInput(start),
          endYm: interval === 0 ? null : parseYmInput(end),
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

  async function remove() {
    if (!initial.id) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/special-b-plans?id=${initial.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error((await res.json()).error ?? "削除に失敗しました");
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "削除に失敗しました");
      setSaving(false);
    }
  }

  const field = "h-12 w-full min-w-0 rounded-[10px] border border-field bg-card px-3 text-[15px] outline-none focus:border-accent focus:ring-2 focus:ring-accent";

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 lg:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={initial.id ? "予定を編集" : "予定を追加"}
        className="flex max-h-[92vh] w-full max-w-[520px] flex-col gap-3 overflow-y-auto rounded-t-[20px] bg-card px-4 pb-[max(env(safe-area-inset-bottom),20px)] pt-2.5 lg:rounded-[20px] lg:pb-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-[5px] w-10 self-center rounded bg-field lg:hidden" />
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold">{initial.id ? "予定を編集" : "予定を追加"}</h2>
          <button type="button" onClick={onClose} aria-label="閉じる" className="flex h-11 w-11 items-center justify-center">
            <CloseIcon />
          </button>
        </div>

        <Segmented
          options={[
            { value: "支出" as const, label: "支出" },
            { value: "収入" as const, label: "収入（積み増し）" },
          ]}
          value={kind}
          onChange={setKind}
        />
        <label className="flex flex-col gap-1">
          <span className="lbl">内容</span>
          <input className={field} value={itemName} onChange={(e) => setItemName(e.target.value)} placeholder={kind === "収入" ? "例: 冬の賞与" : "例: Claude"} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="lbl">金額（1回あたり）</span>
          <input className={`${field} text-right text-lg font-bold`} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="lbl">繰り返し</span>
          <select className={field} value={interval} onChange={(e) => setIntervalMonths(Number(e.target.value))}>
            {INTERVALS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <div className={`grid gap-2 ${interval === 0 ? "grid-cols-1" : "grid-cols-2"}`}>
          <label className="flex min-w-0 flex-col gap-1">
            <span className="lbl">{interval === 0 ? "月" : "開始月"}</span>
            <input type="month" className={field} value={start} onChange={(e) => setStart(e.target.value)} />
          </label>
          {interval !== 0 && (
            <label className="flex min-w-0 flex-col gap-1">
              <span className="lbl">終了月（空なら終わりなし）</span>
              <input type="month" className={field} value={end} onChange={(e) => setEnd(e.target.value)} />
            </label>
          )}
        </div>
        {error && <p className="text-[13px] font-bold text-over">{error}</p>}

        {confirming ? (
          <div className="flex flex-col gap-2 rounded-[12px] border border-over bg-over-soft p-3">
            <p className="text-[14px] font-bold text-over">「{initial.itemName}」を削除しますか？</p>
            <p className="text-[12px] leading-relaxed text-ink2">
              {initial.intervalMonths
                ? "繰り返しの予定なので、すべての月から消えます。ある月で終わらせたいだけなら、削除せずに「終了月」を入れて保存してください。"
                : `${ymText(initial.startYm)}の予定が消えます。`}
              元に戻すことはできません。
            </p>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button type="button" className="btn-ghost h-12" onClick={() => setConfirming(false)} disabled={saving}>
                やめる
              </button>
              <button type="button" className="btn h-12 bg-over-fill text-[15px] text-white hover:bg-over" onClick={remove} disabled={saving}>
                {saving ? "削除中…" : "削除する"}
              </button>
            </div>
          </div>
        ) : (
          <div className={`grid gap-2 pt-1 ${initial.id ? "grid-cols-[52px_minmax(0,1fr)]" : "grid-cols-1"}`}>
            {initial.id && (
              <button type="button" aria-label="この予定を削除" className="btn-ghost h-[52px] text-over" onClick={() => setConfirming(true)} disabled={saving}>
                <TrashIcon size={18} />
              </button>
            )}
            <button type="button" className="btn-primary" onClick={save} disabled={saving || !itemName.trim() || !start}>
              {saving ? "保存中…" : "保存"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 使うペース
// ─────────────────────────────────────────────────────────────────────────────

function UsageCard({ data }: { data: BonusData }) {
  const u = data.usage;
  if (!u) return null;
  const past = data.pastUsage.slice(0, 4);
  const rates = data.pastUsage.map((p) => p.rate);
  const avg = rates.length ? rates.reduce((s, r) => s + r, 0) / rates.length : null;
  const pct = (r: number) => Math.round(r * 100);
  const max = Math.max(1, u.rate, ...past.map((p) => p.rate));
  const rows = [{ ...u, now: true }, ...past.map((p) => ({ ...p, now: false }))];

  return (
    <Card className="flex flex-col gap-2.5">
      <CardTitle>使うペース（賞与から{data.monthsSince}か月）</CardTitle>
      <p className="text-[15px] leading-relaxed">
        {u.year}年{u.month}月の賞与で積み増した {yen(u.bonus)} に対し、{yen(u.used)}（
        <b className={avg !== null && u.rate > avg ? "text-over" : "text-accent"}>{pct(u.rate)}%</b>）を使用。
        {avg !== null && (
          <>
            過去の賞与の同じ期間は平均 {pct(avg)}%（{pct(Math.min(...rates))}〜{pct(Math.max(...rates))}%）。
          </>
        )}
      </p>
      {rows.map((r) => (
        <div key={`${r.year}-${r.month}`} className="grid grid-cols-[64px_minmax(0,1fr)_44px] items-center gap-2">
          <span className={`text-[13px] ${r.now ? "font-bold" : "text-sub"}`}>
            {String(r.year).slice(2)}年{r.month}月
          </span>
          <div className="h-2.5 overflow-hidden rounded-[5px] bg-ground">
            <div className={`h-full rounded-[5px] ${r.now ? "bg-over-fill" : "bg-faint"}`} style={{ width: `${(r.rate / max) * 100}%` }} />
          </div>
          <span className={`text-right text-[13px] ${r.now ? "font-bold text-over" : "text-sub"}`}>{pct(r.rate)}%</span>
        </div>
      ))}
    </Card>
  );
}
