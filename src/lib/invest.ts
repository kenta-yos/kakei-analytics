/**
 * 投資の画面の集計。
 * 原資（まだ運用していないお金）: ゆうちょ(投資用)・SBI証券
 * 運用中: 投資信託/SBI・iDeCo（評価額は手入力。入力した月より後の積立は元本のまま足す）
 * 原資への追加: 予算「貯蓄（投信）」に1年間積み上げ、年明けにゆうちょ(投資用)へ移す（リセットは手動）
 */
import { sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { getLatestData, INVESTMENT_ACCOUNTS } from "@/lib/finance";
import { prevMonth, ymKey } from "@/lib/format";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
async function q(query: ReturnType<typeof sql>): Promise<Row[]> {
  return (await db.execute(query)).rows as Row[];
}

export const POOL_BUDGET_CATEGORY = "貯蓄（投信）";
const POOL_ASSETS = INVESTMENT_ACCOUNTS.filter((a) => a.role === "pool").map((a) => a.asset);
const INVESTED = INVESTMENT_ACCOUNTS.filter((a) => a.role === "invested") as { asset: string; product: string }[];
const HISTORY_MONTHS = 24;

function median(vals: number[]) {
  if (vals.length === 0) return 0;
  const s = [...vals].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export async function getInvestData() {
  const latest = await getLatestData();
  if (!latest) return null;
  const nowYm = ymKey(latest.year, latest.month);

  const [snapRows, valRows, contribRows, budgetRows, settingsRows] = await Promise.all([
    q(sql`
      SELECT asset_name, (year * 100 + month) AS ym, closing_balance FROM asset_snapshots
      WHERE asset_name IN (${sql.join(POOL_ASSETS.map((a) => sql`${a}`), sql`, `)})
    `),
    q(sql`SELECT product_name, (year * 100 + month) AS ym, market_value FROM investment_valuations`),
    q(sql`
      SELECT asset_name, (year * 100 + month) AS ym, sum(income_amount) AS amount FROM transactions
      WHERE category = '振替' AND income_amount > 0
        AND asset_name IN (${sql.join(INVESTED.map((a) => sql`${a.asset}`), sql`, `)})
      GROUP BY asset_name, ym
    `),
    q(sql`
      SELECT year, month, (year * 100 + month) AS ym, allocation, total_budget FROM budgets
      WHERE category_name = ${POOL_BUDGET_CATEGORY} ORDER BY ym
    `),
    q(sql`SELECT expected_return_rate, savings_moved_year FROM fire_settings WHERE id = 1`),
  ]);

  // 月の並び（過去 HISTORY_MONTHS か月）
  const months: number[] = [];
  let c = { year: latest.year, month: latest.month };
  for (let i = 0; i < HISTORY_MONTHS; i++) {
    months.unshift(ymKey(c.year, c.month));
    c = prevMonth(c.year, c.month);
  }

  /** その月以前で最新の残高（フィルフォワード） */
  const poolAt = (asset: string, ym: number) => {
    const r = snapRows
      .filter((s) => s.asset_name === asset && Number(s.ym) <= ym)
      .sort((a, b) => Number(b.ym) - Number(a.ym))[0];
    return r ? Number(r.closing_balance) : 0;
  };
  const contrib = (asset: string, ym: number) =>
    Number(contribRows.find((r) => r.asset_name === asset && Number(r.ym) === ym)?.amount ?? 0);
  const contribUpTo = (asset: string, ym: number) =>
    contribRows.filter((r) => r.asset_name === asset && Number(r.ym) <= ym).reduce((s, r) => s + Number(r.amount), 0);

  /** 運用中の商品の、その月末の見込み評価額: 入力済みの評価額 + その後の積立 */
  const investedAt = (a: { asset: string; product: string }, ym: number) => {
    const v = valRows
      .filter((r) => r.product_name === a.product && Number(r.ym) <= ym)
      .sort((x, y) => Number(y.ym) - Number(x.ym))[0];
    if (!v) return { value: contribUpTo(a.asset, ym), valuedYm: null as number | null };
    const after = contribRows
      .filter((r) => r.asset_name === a.asset && Number(r.ym) > Number(v.ym) && Number(r.ym) <= ym)
      .reduce((s, r) => s + Number(r.amount), 0);
    return { value: Number(v.market_value) + after, valuedYm: Number(v.ym) };
  };

  const pool = POOL_ASSETS.map((asset) => ({ name: asset, balance: poolAt(asset, nowYm) }));
  const invested = INVESTED.map((a) => {
    const { value, valuedYm } = investedAt(a, nowYm);
    const cost = contribUpTo(a.asset, nowYm);
    return { name: a.asset, product: a.product, value, cost, gain: value - cost, valuedYm };
  });

  // 評価額の記録がそろっている月から（それより前は運用中の金額がわからない）
  const firstValued = Math.max(
    ...INVESTED.map((a) => Math.min(...valRows.filter((r) => r.product_name === a.product).map((r) => Number(r.ym)), nowYm))
  );
  const history = months.filter((ym) => ym >= firstValued).map((ym) => {
    const p = POOL_ASSETS.reduce((s, a) => s + poolAt(a, ym), 0);
    const inv = INVESTED.reduce((s, a) => s + investedAt(a, ym).value, 0);
    const cost = INVESTED.reduce((s, a) => s + contribUpTo(a.asset, ym), 0);
    return { ym, pool: p, invested: inv, cost };
  });

  // 毎月の積立（直近6か月の中央値）
  const recent = months.slice(-6);
  const monthlyFund = Math.round(median(recent.map((ym) => contrib("投資信託/SBI", ym))));
  const monthlyIdeco = Math.round(median(recent.map((ym) => contrib("iDeCo", ym))));

  // 貯蓄（投信）: 今年の積み上げ（予算を保存済みの最後の月まで）と、前年の分を移したか
  // 確定している予算だけ: データのある月（いまの月）まで。先の月に保存済みの予算は含めない
  const yearRows = budgetRows.filter((r) => Number(r.year) === latest.year && Number(r.ym) <= nowYm);
  const lastThisYear = yearRows[yearRows.length - 1];
  const prevDec = budgetRows.find((r) => Number(r.year) === latest.year - 1 && Number(r.month) === 12);
  const prevTotal = prevDec ? Number(prevDec.total_budget) : 0;
  // 今年1〜12月の配分のうち、前年分を打ち消すマイナスの配分を除いた額（＝今年の積み上げ）
  const thisYearTotal = lastThisYear ? Number(lastThisYear.total_budget) : 0;
  const monthlyInflow = Math.round(
    median(budgetRows.filter((r) => recent.includes(Number(r.ym))).map((r) => Math.max(0, Number(r.allocation))))
  );

  // 前年分を移したかは、画面の「移した」ボタンで記録する（CSV にはゆうちょ間の振替が入らないため）
  const movedYear = settingsRows[0]?.savings_moved_year === null || settingsRows[0]?.savings_moved_year === undefined
    ? null
    : Number(settingsRows[0].savings_moved_year);
  const prevYearTransfer =
    prevTotal > 0 ? { year: latest.year - 1, amount: prevTotal, done: movedYear !== null && movedYear >= latest.year - 1 } : null;

  return {
    latestDate: latest.date,
    year: latest.year,
    month: latest.month,
    pool,
    invested,
    history,
    monthlyFund,
    monthlyIdeco,
    monthlyInflow,
    expectedReturn: Number(settingsRows[0]?.expected_return_rate ?? 400) / 100,
    savings: {
      thisYear: thisYearTotal,
      thisYearUpTo: lastThisYear ? Number(lastThisYear.month) : null,
      prevYear: prevYearTransfer,
    },
  };
}

export type InvestData = NonNullable<Awaited<ReturnType<typeof getInvestData>>>;
