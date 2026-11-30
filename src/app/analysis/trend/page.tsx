"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import AnalysisHeader from "@/components/analysis/AnalysisHeader";
import BarChart, { BarAxis } from "@/components/charts/BarChart";
import { Card, CardTitle, ErrorBox, Loading, Page, Segmented, Skeleton, useApi } from "@/components/ui/kit";
import { ChevronLeft, ChevronRight } from "@/components/ui/icons";
import { num, yen } from "@/lib/format";
import type { TrendData, TrendDetail, TrendMonth } from "@/lib/analysis";

const RANGES = ["12", "24", "36"] as const;
type Range = (typeof RANGES)[number];

/** 途中の月を除いた月平均 */
function monthlyAvg(values: number[], partial: boolean) {
  const full = partial ? values.slice(0, -1) : values;
  return full.length ? full.reduce((a, b) => a + b, 0) / full.length : 0;
}

const mlabel = (m: TrendMonth) => `${m.year}年${m.month}月`;
const itemLabel = (name: string) => name || "（内容なし）";

export default function TrendPage() {
  return (
    <Suspense fallback={<Page><Loading /></Page>}>
      <Trend />
    </Suspense>
  );
}

function Trend() {
  const sp = useSearchParams();
  const router = useRouter();
  const category = sp.get("category");
  const range: Range = (RANGES as readonly string[]).includes(sp.get("range") ?? "") ? (sp.get("range") as Range) : "12";

  function href(next: { category?: string | null; range?: Range }) {
    const q = new URLSearchParams();
    const c = next.category === undefined ? category : next.category;
    if (c) q.set("category", c);
    q.set("range", next.range ?? range);
    return `/analysis/trend?${q.toString()}`;
  }

  const exportQuery = `view=trend&range=${range}${category ? `&category=${encodeURIComponent(category)}` : ""}`;

  return (
    <Page>
      <AnalysisHeader title={category ? `${category}の推移` : "カテゴリの推移"} exportQuery={exportQuery} exportLabel="カテゴリの推移" />
      <Segmented
        options={RANGES.map((r) => ({ value: r, label: `${r}か月` }))}
        value={range}
        onChange={(r) => router.replace(href({ range: r }), { scroll: false })}
      />
      {category ? (
        <Detail
          key={`${category}-${range}`}
          category={category}
          range={range}
          backHref={href({ category: null })}
          onSwitch={(c) => router.push(href({ category: c }), { scroll: false })}
        />
      ) : (
        <List range={range} detailHref={(c) => href({ category: c })} />
      )}
    </Page>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 一覧
// ─────────────────────────────────────────────────────────────────────────────

function List({ range, detailHref }: { range: Range; detailHref: (c: string) => string }) {
  const { data, error, loading } = useApi<TrendData>(`/api/analysis/trend?range=${range}`);
  const [sel, setSel] = useState<number | null>(null);
  const [cmp, setCmp] = useState<"avg" | "prev">("avg");
  const total = useMemo(
    () => (data ? data.months.map((_, i) => data.categories.reduce((s, c) => s + c.values[i], 0)) : []),
    [data]
  );

  if (error) return <ErrorBox message={error} />;
  if (loading && !data) return <Loading />;
  if (!data) return null;

  const lastIdx = data.months.length - 1;
  const idx = sel ?? lastIdx;
  const m = data.months[idx];
  const isPartial = data.partial && idx === lastIdx;
  const monthLabel = `${m.year}年${m.month}月${isPartial ? `（${Number(data.latestDate.slice(8))}日まで）` : ""}`;
  const last = data.months[lastIdx];
  const lastLabel = `${last.month}月${data.partial ? "（途中）" : ""}`;
  const avg = monthlyAvg(total, data.partial);
  const cur = total[idx] ?? 0;
  const breakdown = data.categories
    .map((c) => ({
      category: c.category,
      amount: c.values[idx],
      base: cmp === "avg" ? monthlyAvg(c.values, data.partial) : idx > 0 ? c.values[idx - 1] : null,
    }))
    .filter((c) => c.amount !== 0 || (c.base ?? 0) !== 0)
    .sort((a, b) => b.amount - a.amount);
  const showDiff = !(isPartial && cmp === "avg") && !(cmp === "prev" && idx === 0);
  const prevM = idx > 0 ? data.months[idx - 1] : null;

  return (
    <>
      <Card className="flex flex-col gap-2">
        <CardTitle right={<span className="lbl">貯蓄・積立は除く</span>}>支出の合計</CardTitle>
        <div className="grid grid-cols-2 gap-2">
          <Stat
            label={monthLabel}
            value={yen(cur)}
            sub={
              !isPartial && (
                <span className={`text-xs font-bold ${cur > avg ? "text-over" : "text-accent"}`}>
                  平均より {cur > avg ? "+" : "−"}
                  {num(Math.abs(cur - avg))}
                </span>
              )
            }
          />
          <Stat label="月平均" value={yen(avg)} />
        </div>
        <BarChart
          values={total}
          refLine={avg}
          partialLast={data.partial}
          height={130}
          selected={idx}
          onSelect={setSel}
          pointLabels={data.months.map(mlabel)}
          ariaLabel="月別の支出の合計。棒をタップでその月のカテゴリ別の内訳を表示"
        />
        <BarAxis months={data.months} />
        <span className="lbl -mt-1">棒をタップするとその月のカテゴリ別の内訳を表示 · 点線は月平均</span>
      </Card>

      <Card className="flex flex-col">
        <CardTitle>{m.month}月のカテゴリ別</CardTitle>
        <Segmented
          options={[
            { value: "avg" as const, label: "月平均との差" },
            { value: "prev" as const, label: prevM ? `前月（${prevM.month}月）との差` : "前月との差" },
          ]}
          value={cmp}
          onChange={setCmp}
        />
        {cmp === "prev" && prevM && (
          <p className="pt-2 text-[12px] text-sub">
            合計 {yen(cur)}（{prevM.month}月 {yen(total[idx - 1])}、{cur - total[idx - 1] > 0 ? "+" : "−"}
            {num(Math.abs(cur - total[idx - 1]))}）
          </p>
        )}
        <div className="mt-2" />
        {(cmp === "prev" ? [...breakdown].sort((a, b) => Math.abs(b.amount - (b.base ?? 0)) - Math.abs(a.amount - (a.base ?? 0))) : breakdown).map((c) => {
          const diff = c.amount - (c.base ?? 0);
          return (
            <Link key={c.category} href={detailHref(c.category)} className="flex flex-col gap-1 border-t border-line2 py-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="flex min-w-0 items-center gap-1 text-[14px] font-medium">
                  <span className="truncate">{c.category}</span>
                  <ChevronRight size={14} className="shrink-0 text-sub" />
                </span>
                <span className="shrink-0 text-[13px]">
                  <span className="font-bold">{num(c.amount)}</span>
                  <span className="text-sub"> · {Math.round((c.amount / (cur || 1)) * 100)}%</span>
                  {showDiff && (
                    <span className={`ml-1.5 inline-block min-w-[60px] text-right text-xs font-bold ${diff > 0 ? "text-over" : "text-accent"}`}>
                      {diff > 0 ? "+" : "−"}
                      {num(Math.abs(diff))}
                    </span>
                  )}
                </span>
              </div>
              <div className="h-1.5 w-full rounded bg-line2">
                <div className="h-full rounded bg-accent" style={{ width: `${Math.max(0, Math.min(1, c.amount / (cur || 1))) * 100}%` }} />
              </div>
            </Link>
          );
        })}
      </Card>

      <Card className="flex flex-col">
        <CardTitle right={<span className="lbl">月平均 · {lastLabel}</span>}>カテゴリ別の推移</CardTitle>
        {data.categories.map((c) => {
          const a = monthlyAvg(c.values, data.partial);
          const v = c.values[lastIdx] ?? 0;
          return (
            <Link key={c.category} href={detailHref(c.category)} className="flex flex-col gap-1.5 border-t border-line2 py-3">
              <div className="flex items-baseline justify-between gap-2">
                <span className="flex items-center gap-1 text-[15px] font-medium">
                  {c.category}
                  <ChevronRight size={14} className="text-sub" />
                </span>
                <span className="text-[13px]">
                  <span className="font-bold">{num(a)}</span>
                  <span className="text-sub"> · {num(v)}</span>
                </span>
              </div>
              <BarChart values={c.values} refLine={a} partialLast={data.partial} height={34} mini ariaLabel={`${c.category}の月別の支出`} />
            </Link>
          );
        })}
      </Card>
    </>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-xl border border-line bg-panel p-3">
      <span className="lbl">{label}</span>
      <span className="text-[20px] font-bold leading-tight">{value}</span>
      {sub}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// カテゴリの詳細
// ─────────────────────────────────────────────────────────────────────────────

type Tx = { id: number; date: string; itemName: string | null; memo: string | null; expenseAmount: number };

function Detail({
  category,
  range,
  backHref,
  onSwitch,
}: {
  category: string;
  range: Range;
  backHref: string;
  onSwitch: (c: string) => void;
}) {
  const { data, error, loading } = useApi<TrendDetail>(`/api/analysis/trend?range=${range}&category=${encodeURIComponent(category)}`);
  const list = useApi<TrendData>(`/api/analysis/trend?range=${range}`);
  const [sel, setSel] = useState<number | null>(null);
  const [item, setItem] = useState<string | null>(null);
  const [scope, setScope] = useState<"month" | "all">("month");
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    if (data && sel === null) setSel(data.months.length - 1);
  }, [data, sel]);

  if (error) return <ErrorBox message={error} />;
  if (loading && !data) return <Loading />;
  if (!data || sel === null) return null;

  const m = data.months[sel];
  const avg = monthlyAvg(data.values, data.partial);
  const cur = data.values[sel];
  const isPartial = data.partial && sel === data.months.length - 1;
  const itemData = item !== null ? data.items.find((i) => i.name === item) ?? null : null;

  const rows = data.items
    .map((it) => ({ ...it, amount: scope === "month" ? it.values[sel] : it.total }))
    .filter((it) => it.amount !== 0)
    .sort((a, b) => b.amount - a.amount);
  const denom = scope === "month" ? cur : data.values.reduce((a, b) => a + b, 0);
  const shown = showAll ? rows : rows.slice(0, 10);

  return (
    <>
      <Link href={backHref} className="-mb-1 flex h-9 items-center gap-1 self-start text-[13px] text-accent">
        <ChevronLeft size={16} />
        カテゴリ一覧
      </Link>

      <Card className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="lbl">カテゴリ</div>
            <div className="truncate text-[22px] font-bold leading-tight">{category}</div>
          </div>
          <select
            aria-label="カテゴリを切り替える"
            value={category}
            onChange={(e) => onSwitch(e.target.value)}
            className="h-11 max-w-[46%] shrink-0 rounded-[10px] border border-field bg-card px-2.5 text-[13px] text-ink"
          >
            {(list.data?.categories.map((c) => c.category) ?? [category]).map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Stat
            label={`${mlabel(m)}${isPartial ? `（${Number(data.latestDate.slice(8))}日まで）` : ""}`}
            value={yen(cur)}
            sub={
              !isPartial && (
                <span className={`text-xs font-bold ${cur > avg ? "text-over" : "text-accent"}`}>
                  平均より {cur > avg ? "+" : "−"}
                  {num(Math.abs(cur - avg))}
                </span>
              )
            }
          />
          <Stat label={`月平均（${data.partial ? data.months.length - 1 : data.months.length}か月）`} value={yen(avg)} />
        </div>
        {itemData && (
          <div className="flex items-center justify-between gap-2 rounded-[10px] bg-accent-soft px-3 py-2 text-[13px]">
            <span className="min-w-0 truncate">
              <span className="font-bold text-accent">{itemLabel(itemData.name)}</span>
              <span className="text-sub"> を濃く表示 · 月平均 {num(monthlyAvg(itemData.values, data.partial))}</span>
            </span>
            <button type="button" className="shrink-0 px-1 text-accent" onClick={() => setItem(null)}>
              解除
            </button>
          </div>
        )}
        <BarChart
          values={data.values}
          highlight={itemData?.values ?? null}
          refLine={avg}
          partialLast={data.partial}
          height={170}
          selected={sel}
          onSelect={setSel}
          pointLabels={data.months.map(mlabel)}
          ariaLabel={`${category}の月別の支出。棒をタップでその月を選択`}
        />
        <BarAxis months={data.months} />
        <span className="lbl -mt-1">棒をタップするとその月の内訳と明細を表示 · 点線は月平均</span>
      </Card>

      <Card className="flex flex-col">
        <CardTitle>内訳（内容ごと）</CardTitle>
        <Segmented
          options={[
            { value: "month", label: `${m.month}月` },
            { value: "all", label: `${data.months.length}か月の合計` },
          ]}
          value={scope}
          onChange={(v) => {
            setScope(v);
            setShowAll(false);
          }}
        />
        <div className="mt-2">
          {rows.length === 0 && <p className="py-3 text-sm text-sub">支出はありません。</p>}
          {shown.map((it) => {
            const on = item === it.name;
            return (
              <button
                key={it.name}
                type="button"
                aria-pressed={on}
                onClick={() => setItem(on ? null : it.name)}
                className={`flex w-full flex-col gap-1 border-t border-line2 px-1 py-2.5 text-left ${on ? "bg-accent-soft" : ""}`}
              >
                <div className="flex w-full items-baseline justify-between gap-2">
                  <span className={`min-w-0 truncate text-[14px] ${on ? "font-bold text-accent" : ""}`}>{itemLabel(it.name)}</span>
                  <span className="shrink-0 text-[13px]">
                    <span className="font-bold">{num(it.amount)}</span>
                    <span className="text-sub">
                      {" · "}
                      {scope === "month"
                        ? `${Math.round((it.amount / (denom || 1)) * 100)}%`
                        : `${it.count}回 · 月${num(it.total / data.months.length)}`}
                    </span>
                  </span>
                </div>
                <div className="h-1.5 w-full rounded bg-line2">
                  <div className="h-full rounded bg-accent" style={{ width: `${Math.max(0, Math.min(1, it.amount / (denom || 1))) * 100}%` }} />
                </div>
              </button>
            );
          })}
          {rows.length > 10 && (
            <button type="button" className="min-h-11 w-full border-t border-line2 text-[13px] text-accent" onClick={() => setShowAll((s) => !s)}>
              {showAll ? "上位10件だけ表示" : `すべて表示（${rows.length}件）`}
            </button>
          )}
        </div>
      </Card>

      <MonthTxs key={`${m.year}-${m.month}`} category={category} month={m} item={item} />
    </>
  );
}

function MonthTxs({ category, month, item }: { category: string; month: TrendMonth; item: string | null }) {
  const [txs, setTxs] = useState<Tx[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/transactions?year=${month.year}&month=${month.month}&category=${encodeURIComponent(category)}&type=支出&limit=500`)
      .then((r) => r.json())
      .then((j) => !cancelled && setTxs(j.data ?? []));
    return () => {
      cancelled = true;
    };
  }, [category, month.year, month.month]);

  const list = txs?.filter((t) => item === null || (t.itemName ?? "").trim() === item) ?? null;
  const searchHref = `/analysis/search?category=${encodeURIComponent(category)}&year=${month.year}&month=${month.month}${
    item ? `&keyword=${encodeURIComponent(item)}` : ""
  }`;

  return (
    <Card className="flex flex-col">
      <CardTitle right={<Link href={searchHref} className="text-[13px] text-accent">明細検索で開く</Link>}>
        {month.month}月の明細{item !== null ? `（${itemLabel(item)}）` : ""}
      </CardTitle>
      {!list && (
        <div className="flex flex-col gap-2" role="status" aria-label="読み込み中">
          <Skeleton className="h-3.5 w-full" />
          <Skeleton className="h-3.5 w-5/6" />
          <Skeleton className="h-3.5 w-2/3" />
        </div>
      )}
      {list?.length === 0 && <p className="py-2 text-sm text-sub">明細はありません。</p>}
      {list?.map((t) => (
        <div key={t.id} className="flex justify-between gap-2 border-t border-line2 py-2 text-[13px]">
          <span className="min-w-0">
            <span className="text-sub">{t.date.slice(5).replace("-", "/")}</span> {t.itemName || "—"}
            {t.memo && <span className="block truncate text-xs text-sub">{t.memo}</span>}
          </span>
          <span className="shrink-0 font-bold">{yen(t.expenseAmount)}</span>
        </div>
      ))}
    </Card>
  );
}
