/**
 * 分析画面の集計。画面の API と「AIに渡す」の両方から使う。
 */
import { sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { BONUS_CATEGORY, sortCategories } from "@/lib/categories";
import {
  getBonusLedger,
  getConsumptionByMonthCategory,
  getConsumptionByMonthItem,
  getConsumptionMonthToDay,
  getLatestData,
  getStandardBudgets,
} from "@/lib/finance";
import { nextMonth, prevMonth, ymKey } from "@/lib/format";
import type { PaceData } from "@/lib/pace";

// ─────────────────────────────────────────────────────────────────────────────
// 例年比ペース
// ─────────────────────────────────────────────────────────────────────────────

export async function getPaceData(): Promise<PaceData | null> {
  const latest = await getLatestData();
  if (!latest) return null;
  const fromYear = latest.year - 7;
  const [data, monthData] = await Promise.all([
    getConsumptionByMonthCategory(fromYear),
    getConsumptionMonthToDay(fromYear, latest.month, latest.day),
  ]);

  const monthTotals: Record<number, number> = {};
  const monthCats = new Map<string, Record<number, number>>();
  for (const r of monthData) {
    monthTotals[r.year] = (monthTotals[r.year] ?? 0) + r.amount;
    if (!monthCats.has(r.category)) monthCats.set(r.category, {});
    monthCats.get(r.category)![r.year] = r.amount;
  }

  const yearMap = new Map<number, number[]>();
  const catMap = new Map<string, Record<number, number>>();
  for (const r of data) {
    if (!yearMap.has(r.year)) yearMap.set(r.year, Array(12).fill(0));
    yearMap.get(r.year)![r.month - 1] += r.amount;
    // カテゴリ別の累計: 対象の月より前は1か月分まるごと、対象の月は同じ日までの分（下で足す）
    if (r.month < latest.month) {
      if (!catMap.has(r.category)) catMap.set(r.category, {});
      const byYear = catMap.get(r.category)!;
      byYear[r.year] = (byYear[r.year] ?? 0) + r.amount;
    }
  }

  for (const r of monthData) {
    if (!catMap.has(r.category)) catMap.set(r.category, {});
    const byYear = catMap.get(r.category)!;
    byYear[r.year] = (byYear[r.year] ?? 0) + r.amount;
  }

  return {
    year: latest.year,
    upToMonth: latest.month,
    latestDate: latest.date,
    years: Array.from(yearMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([year, monthly]) => ({ year, monthly })),
    categories: Array.from(catMap.entries()).map(([category, byYear]) => ({ category, byYear })),
    month: {
      month: latest.month,
      day: latest.day,
      daysInMonth: new Date(latest.year, latest.month, 0).getDate(),
      totals: monthTotals,
      categories: Array.from(monthCats.entries()).map(([category, byYear]) => ({ category, byYear })),
    },
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 特別経費B（予定のルールを月に展開し、終わった月は実績で置き換える）
// ─────────────────────────────────────────────────────────────────────────────

export type BonusPlanRule = {
  id: number;
  kind: "支出" | "収入";
  itemName: string;
  amount: number;
  startYm: number;
  endYm: number | null;
  /** 0 = 1回だけ、1 = 毎月、12 = 毎年、n = n か月ごと */
  intervalMonths: number;
};

export type BonusRow = {
  year: number;
  month: number;
  /** done = 終わった月（実績）、current = データが月の途中、future = これから */
  status: "done" | "current" | "future";
  start: number;
  in: number;
  out: number;
  end: number;
  /** 保存済みの予算の配分（なければ null） */
  allocation: number | null;
  /** 実際の支出（done・current のみ） */
  spent: number | null;
  plannedIn: number;
  plannedOut: number;
  /** この月に当たる予定 */
  items: { ruleId: number; kind: "支出" | "収入"; itemName: string; amount: number }[];
};

const BONUS_PAST_MONTHS = 6;
const BONUS_FUTURE_MONTHS = 12;

const ymToIndex = (ym: number) => Math.floor(ym / 100) * 12 + (ym % 100) - 1;

/** ルールがその月に当たるか */
export function ruleHits(r: Pick<BonusPlanRule, "startYm" | "endYm" | "intervalMonths">, ym: number) {
  if (ym < r.startYm) return false;
  if (r.intervalMonths <= 0) return ym === r.startYm;
  if (r.endYm !== null && ym > r.endYm) return false;
  return (ymToIndex(ym) - ymToIndex(r.startYm)) % r.intervalMonths === 0;
}

/** ルールが最後に当たる月（終わりがなければ null） */
export function ruleLastYm(r: Pick<BonusPlanRule, "startYm" | "endYm" | "intervalMonths">) {
  if (r.intervalMonths <= 0) return r.startYm;
  if (r.endYm === null) return null;
  const n = Math.floor((ymToIndex(r.endYm) - ymToIndex(r.startYm)) / r.intervalMonths);
  const idx = ymToIndex(r.startYm) + n * r.intervalMonths;
  return Math.floor(idx / 12) * 100 + (idx % 12) + 1;
}

export async function getBonusPlans(): Promise<BonusPlanRule[]> {
  const r = await db.execute(sql`
    SELECT id, kind, item_name, amount, start_ym, end_ym, interval_months FROM special_b_plans ORDER BY start_ym, id
  `);
  return (r.rows as Record<string, unknown>[]).map((x) => ({
    id: Number(x.id),
    kind: x.kind === "収入" ? "収入" : "支出",
    itemName: String(x.item_name),
    amount: Number(x.amount),
    startYm: Number(x.start_ym),
    endYm: x.end_ym === null ? null : Number(x.end_ym),
    intervalMonths: Number(x.interval_months),
  }));
}

export async function getBonusData() {
  const [latest, ledger, standard, plans] = await Promise.all([getLatestData(), getBonusLedger(), getStandardBudgets(), getBonusPlans()]);
  if (!latest || ledger.length === 0) return null;

  const latestYm = ymKey(latest.year, latest.month);
  const partial = latest.day < new Date(latest.year, latest.month, 0).getDate();
  const done = ledger.filter((l) => l.ym <= latestYm);
  const byYm = new Map(ledger.map((l) => [l.ym, l]));
  const stdAlloc = standard.get(BONUS_CATEGORY) ?? 0;

  // 使うペース（賞与の積み増しから何か月で何割使ったか）
  const bonusIdx = done.map((l, i) => (l.isBonus ? i : -1)).filter((i) => i >= 0);
  const lastBonusIdx = bonusIdx[bonusIdx.length - 1] ?? 0;
  const monthsSince = done.length - lastBonusIdx;
  const usageAfter = (startIdx: number, months: number) => {
    const start = done[startIdx];
    const window = done.slice(startIdx, startIdx + months);
    if (!start || window.length < months || start.allocation <= 0) return null;
    const used = window.reduce((s, l) => s + l.spent, 0);
    return { year: start.year, month: start.month, bonus: start.allocation, used, rate: used / start.allocation };
  };
  const usage = usageAfter(lastBonusIdx, monthsSince);
  const pastUsage = bonusIdx
    .slice(0, -1)
    .map((i) => usageAfter(i, monthsSince))
    .filter((u): u is NonNullable<typeof u> => u !== null)
    .reverse();

  // 表示する月: 過去6か月 + データの月 + 先12か月
  const months: { year: number; month: number }[] = [];
  let cur = { year: latest.year, month: latest.month };
  for (let i = 0; i < BONUS_PAST_MONTHS; i++) cur = prevMonth(cur.year, cur.month);
  for (let i = 0; i <= BONUS_PAST_MONTHS + BONUS_FUTURE_MONTHS; i++) {
    months.push(cur);
    cur = nextMonth(cur.year, cur.month);
  }

  const rows: BonusRow[] = [];
  let prevEnd: number | null = null;
  for (const m of months) {
    const ym = ymKey(m.year, m.month);
    const l = byYm.get(ym);
    const items = plans
      .filter((p) => ruleHits(p, ym))
      .map((p) => ({ ruleId: p.id, kind: p.kind, itemName: p.itemName, amount: p.amount }));
    const plannedIn = items.filter((i) => i.kind === "収入").reduce((s, i) => s + i.amount, 0);
    const plannedOut = items.filter((i) => i.kind === "支出").reduce((s, i) => s + i.amount, 0);
    const status: BonusRow["status"] = ym < latestYm || (ym === latestYm && !partial) ? "done" : ym === latestYm ? "current" : "future";

    if (status !== "future") {
      if (!l) continue; // 予算が保存されていない過去の月は飛ばす
      const start = l.totalBudget - l.allocation;
      const out = status === "done" ? l.spent : Math.max(l.spent, plannedOut);
      const end = l.totalBudget - out;
      rows.push({ ...m, status, start, in: l.allocation, out, end, allocation: l.allocation, spent: l.spent, plannedIn, plannedOut, items });
      prevEnd = end;
      continue;
    }
    // これからの月: 予算を保存済みならその配分、なければ標準予算。収入の予定はその上に足す
    // （保存済みの配分のほうが大きければ、収入の予定はもう配分に入っているとみなす）
    const allocation = l?.allocation ?? null;
    const base = allocation ?? stdAlloc;
    const inAmt = plannedIn > 0 ? Math.max(base, stdAlloc + plannedIn) : base;
    const start: number = prevEnd ?? 0;
    const end: number = start + inAmt - plannedOut;
    rows.push({ ...m, status, start, in: inAmt, out: plannedOut, end, allocation, spent: null, plannedIn, plannedOut, items });
    prevEnd = end;
  }

  const last = done[done.length - 1];
  return {
    latestDate: latest.date,
    standardAllocation: stdAlloc,
    current: { year: last.year, month: last.month, balance: last.balanceEnd },
    lastBonus: { year: done[lastBonusIdx].year, month: done[lastBonusIdx].month, allocation: done[lastBonusIdx].allocation },
    monthsSince,
    usage,
    pastUsage,
    rows,
    plans,
    ledger: done.slice(-24),
  };
}


// ─────────────────────────────────────────────────────────────────────────────
// カテゴリの月次推移
// ─────────────────────────────────────────────────────────────────────────────

export const TREND_RANGES = [12, 24, 36] as const;

export type TrendMonth = { year: number; month: number };

type TrendBase = {
  months: TrendMonth[];
  /** 最後の月が途中（データの最終日が月末より前） */
  partial: boolean;
  latestDate: string;
};

export type TrendData = TrendBase & { categories: { category: string; values: number[] }[] };

export type TrendDetail = TrendBase & {
  category: string;
  values: number[];
  /** 項目名ごとの月別（期間合計の大きい順）。項目名が空の取引は name = "" */
  items: { name: string; values: number[]; total: number; count: number }[];
};

async function trendBase(range: number): Promise<TrendBase | null> {
  const latest = await getLatestData();
  if (!latest) return null;
  const months: TrendMonth[] = [];
  let ym = { year: latest.year, month: latest.month };
  for (let i = 0; i < range; i++) {
    months.unshift(ym);
    ym = prevMonth(ym.year, ym.month);
  }
  const daysInMonth = new Date(latest.year, latest.month, 0).getDate();
  return { months, partial: latest.day < daysInMonth, latestDate: latest.date };
}

function monthIndex(months: TrendMonth[]) {
  return new Map(months.map((m, i) => [ymKey(m.year, m.month), i]));
}

/** 消費支出のカテゴリ別・月別（直近 range か月） */
export async function getTrendData(range: number): Promise<TrendData | null> {
  const base = await trendBase(range);
  if (!base) return null;
  const idx = monthIndex(base.months);
  const data = await getConsumptionByMonthCategory(base.months[0].year);
  const cats = new Map<string, number[]>();
  for (const r of data) {
    const i = idx.get(ymKey(r.year, r.month));
    if (i === undefined) continue;
    if (!cats.has(r.category)) cats.set(r.category, Array(range).fill(0));
    cats.get(r.category)![i] += r.amount;
  }
  return {
    ...base,
    categories: sortCategories(Array.from(cats.keys())).map((category) => ({ category, values: cats.get(category)! })),
  };
}

/** 1カテゴリの月別と、項目名ごとの内訳（直近 range か月） */
export async function getTrendDetail(category: string, range: number): Promise<TrendDetail | null> {
  const base = await trendBase(range);
  if (!base) return null;
  const idx = monthIndex(base.months);
  const first = base.months[0];
  const last = base.months[base.months.length - 1];
  const data = await getConsumptionByMonthItem(category, ymKey(first.year, first.month), ymKey(last.year, last.month));
  const values = Array(range).fill(0);
  const items = new Map<string, { name: string; values: number[]; total: number; count: number }>();
  for (const r of data) {
    const i = idx.get(ymKey(r.year, r.month));
    if (i === undefined) continue;
    values[i] += r.amount;
    const name = r.item.trim();
    if (!items.has(name)) items.set(name, { name, values: Array(range).fill(0), total: 0, count: 0 });
    const it = items.get(name)!;
    it.values[i] += r.amount;
    it.total += r.amount;
    it.count += r.count;
  }
  return { ...base, category, values, items: Array.from(items.values()).sort((a, b) => b.total - a.total) };
}
