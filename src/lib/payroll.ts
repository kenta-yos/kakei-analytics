/**
 * 保険料タブ: 給与明細の実績と、来年の社会保険料・住民税の見込み
 */
import { sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { pensionStandard, residentTax, roundPremium, standardGrade, type ResidentTaxInput } from "@/lib/payroll-calc";

export type Slip = {
  payDate: string;
  year: number;
  month: number;
  kind: "給与" | "賞与";
  /** 見込み（明細がまだない月） */
  projected: boolean;
  gross: number;
  commute: number;
  health: number;
  childcare: number;
  pension: number;
  employment: number;
  residentTax: number;
  incomeTax: number;
  net: number;
  /** 給与は標準報酬月額、賞与は標準賞与額（円） */
  standard: number | null;
};

export type ItemKey = "health" | "childcare" | "pension" | "employment" | "residentTax";
export const ITEM_KEYS: ItemKey[] = ["health", "childcare", "pension", "employment", "residentTax"];
type Totals = Record<ItemKey, number> & { social: number; total: number; gross: number };

/** 介護医療保険料。家計簿にその年の支払いがないときに使う（2025年分の源泉徴収票の額） */
const MEDICAL_INSURANCE_FALLBACK = 22_121;
/**
 * 子ども・子育て支援金の率（被保険者負担）。2026年度は 0.115%（明細の実績）。
 * 2027年度は未発表のため、国の支援金総額（0.6兆円 → 0.8兆円）に比例すると見込む
 */
const CHILDCARE_RATE_NEXT_FY = (0.0023 * (0.8 / 0.6)) / 2;

function totals(slips: Slip[]): Totals {
  const t = { health: 0, childcare: 0, pension: 0, employment: 0, residentTax: 0, social: 0, total: 0, gross: 0 };
  slips.forEach((s) => {
    ITEM_KEYS.forEach((k) => (t[k] += s[k]));
    t.gross += s.gross;
  });
  t.social = t.health + t.childcare + t.pension + t.employment;
  t.total = t.social + t.residentTax;
  return t;
}

/** 給与の月（支給日の月）。保険料は前月分を当月の給与から引く */
const premiumFy = (year: number, month: number) => (month >= 5 ? year : year - 1);

export async function getInsuranceData() {
  const res = await db.execute(sql`
    SELECT pay_date::text AS pay_date, kind, gross, commute, health, nursing, childcare, pension, employment,
           resident_tax, income_tax, net, standard_amount, ytd_gross, ytd_social
    FROM payslips ORDER BY pay_date, kind
  `);
  const raw = res.rows as Record<string, unknown>[];
  if (!raw.length) return null;
  const n = (v: unknown) => Number(v ?? 0);
  const slips: Slip[] = raw.map((r) => {
    const d = String(r.pay_date);
    return {
      payDate: d,
      year: Number(d.slice(0, 4)),
      month: Number(d.slice(5, 7)),
      kind: r.kind as Slip["kind"],
      projected: false,
      gross: n(r.gross),
      commute: n(r.commute),
      health: n(r.health) + n(r.nursing),
      childcare: n(r.childcare),
      pension: n(r.pension),
      employment: n(r.employment),
      residentTax: n(r.resident_tax),
      incomeTax: n(r.income_tax),
      net: n(r.net),
      standard: r.standard_amount === null ? null : n(r.standard_amount) * 1000,
    };
  });
  const pays = slips.filter((s) => s.kind === "給与");
  const latest = pays[pays.length - 1];
  const thisYear = latest.year;
  const nextYear = thisYear + 1;
  const std = latest.standard ?? 0;

  // ── 給与の形（最新の明細を基準にする）
  const basePay = latest.gross - latest.commute;
  // 通勤手当: 直近 2 回の支給の間隔で、まとめ払い（6か月など）か毎月かを判断
  const commutes = pays.filter((s) => s.commute > 0);
  const lastC = commutes[commutes.length - 1];
  const prevC = commutes[commutes.length - 2];
  const interval = lastC && prevC ? (lastC.year - prevC.year) * 12 + (lastC.month - prevC.month) : 1;
  const commuteAt = (y: number, m: number) => {
    if (!lastC) return 0;
    const diff = (y - lastC.year) * 12 + (m - lastC.month);
    return diff % interval === 0 ? lastC.commute : 0;
  };
  const commuteMonthly = lastC ? lastC.commute / interval : 0;
  // 今年の昇給: 年の最初の給与と最新の給与の差（通勤手当を除く）と、上がった月
  const yearPays = pays.filter((s) => s.year === thisYear);
  const raiseAmount = basePay - (yearPays[0].gross - yearPays[0].commute);
  const raiseMonth = yearPays.find((s) => s.gross - s.commute === basePay)?.month ?? 5;

  // 料率（最新の明細から逆算し、0.001% 単位に丸める）
  const rate = (v: number) => Math.round(v * 1e5) / 1e5;
  const healthRate = std ? rate(latest.health / std) : 0;
  const childcareRate = std ? rate(latest.childcare / std) : 0;
  const pensionRate = std ? rate(latest.pension / pensionStandard(std)) : 0;
  const employmentRate = rate(latest.employment / latest.gross);

  // 今年の賞与（来年も同じ月・同じ額と見込む）
  const bonuses = slips.filter((s) => s.kind === "賞与" && s.year === thisYear);

  /** 来年（と今年の残り）の明細を見込む */
  function project(withRaise: boolean) {
    const out: Slip[] = [];
    const payOf = (y: number, m: number) => basePay + (withRaise && y === nextYear && m >= raiseMonth ? raiseAmount : 0);
    // 定時決定: 来年 4〜6 月の給与の平均（通勤手当は月割り）で、10月の給与から変わる
    const aprJun = [4, 5, 6].map((m) => payOf(nextYear, m) + commuteMonthly);
    const avg = aprJun.reduce((a, b) => a + b, 0) / 3;
    const grade = standardGrade(avg);
    const stdAt = (y: number, m: number) => (y === nextYear && m >= 10 ? grade.amount : std);
    const nextFyChildcare = (y: number, m: number) => premiumFy(y, m) >= nextYear;

    const months: { y: number; m: number }[] = [];
    for (let m = latest.month + 1; m <= 12; m++) months.push({ y: thisYear, m });
    for (let m = 1; m <= 12; m++) months.push({ y: nextYear, m });
    months.forEach(({ y, m }) => {
      const s = stdAt(y, m);
      const sameAsLatest = s === std;
      const ccRate = nextFyChildcare(y, m) ? CHILDCARE_RATE_NEXT_FY : childcareRate;
      const gross = payOf(y, m) + commuteAt(y, m);
      out.push({
        payDate: `${y}-${String(m).padStart(2, "0")}-25`,
        year: y,
        month: m,
        kind: "給与",
        projected: true,
        gross,
        commute: commuteAt(y, m),
        health: sameAsLatest ? latest.health : roundPremium(s * healthRate),
        childcare: sameAsLatest && ccRate === childcareRate ? latest.childcare : roundPremium(s * ccRate),
        pension: sameAsLatest ? latest.pension : roundPremium(pensionStandard(s) * pensionRate),
        employment: Math.floor(gross * employmentRate),
        residentTax: 0, // 後で入れる
        incomeTax: 0,
        net: 0,
        standard: s,
      });
      // 賞与
      bonuses
        .filter((b) => b.month === m && y === nextYear)
        .forEach((b) => {
          const sb = Math.floor(b.gross / 1000) * 1000;
          const cc = premiumFy(y, m + 1) >= nextYear ? CHILDCARE_RATE_NEXT_FY : childcareRate;
          out.push({
            ...b,
            payDate: `${y}${b.payDate.slice(4)}`,
            year: y,
            projected: true,
            health: roundPremium(sb * healthRate),
            childcare: roundPremium(sb * cc),
            pension: roundPremium(sb * pensionRate),
            employment: Math.floor(b.gross * employmentRate),
            residentTax: 0,
            incomeTax: 0,
            net: 0,
            standard: sb,
          });
        });
    });
    out.sort((a, b) => a.payDate.localeCompare(b.payDate) || (a.kind === "賞与" ? -1 : 1));
    return { slips: out, avg, grade };
  }

  // ── 住民税: 今年の所得から来年 6 月以降の額を出す
  const base = project(false);
  const restThisYear = base.slips.filter((s) => s.year === thisYear);
  const lastOfYear = slips.filter((s) => s.year === thisYear).at(-1)!;
  const salary = n(raw.find((r) => String(r.pay_date) === lastOfYear.payDate && r.kind === lastOfYear.kind)?.ytd_gross) +
    restThisYear.reduce((a, s) => a + s.gross - s.commute, 0);
  const social = n(raw.find((r) => String(r.pay_date) === lastOfYear.payDate && r.kind === lastOfYear.kind)?.ytd_social) +
    restThisYear.reduce((a, s) => a + s.health + s.childcare + s.pension + s.employment, 0);
  // iDeCo の掛金（家計簿の振替）。記録のない残りの月は最新の掛金で見込む
  const idecoRes = await db.execute(sql`
    SELECT month, sum(income_amount) AS amount FROM transactions
    WHERE category = '振替' AND asset_name = 'iDeCo' AND income_amount > 0 AND year = ${thisYear}
      AND coalesce(memo, '') <> '__initial_cost__'
    GROUP BY month ORDER BY month
  `);
  const idecoRows = idecoRes.rows as { month: number; amount: number }[];
  const idecoLast = idecoRows.length ? Number(idecoRows[idecoRows.length - 1].amount) : 0;
  const idecoLastMonth = idecoRows.length ? Number(idecoRows[idecoRows.length - 1].month) : 12;
  const ideco = idecoRows.reduce((a, r) => a + Number(r.amount), 0) + idecoLast * (12 - idecoLastMonth);
  // 医療保険の保険料（家計簿の特別経費B）
  const insRes = await db.execute(sql`
    SELECT coalesce(sum(expense_amount), 0) AS amount FROM transactions
    WHERE type = '支出' AND year = ${thisYear} AND item_name ~ '医療保険|生命保険'
  `);
  const insurancePaid = Number((insRes.rows[0] as { amount: unknown })?.amount ?? 0);
  const taxInput: ResidentTaxInput = {
    salary,
    social,
    ideco,
    medicalInsurancePremium: insurancePaid > 0 ? insurancePaid : MEDICAL_INSURANCE_FALLBACK,
  };
  const rt = residentTax(taxInput);
  const currentResident = latest.residentTax;
  const fillResident = (list: Slip[]) =>
    list.forEach((s) => {
      if (s.kind !== "給与") return;
      s.residentTax = s.year === nextYear && s.month >= 6 ? (s.month === 6 ? rt.june : rt.monthly) : currentResident;
    });

  const scenarios = [
    { key: "base", label: "昇給なし", ...base },
    { key: "raise", label: `昇給あり（+${raiseAmount.toLocaleString("ja-JP")}円）`, ...project(true) },
  ].map((sc) => {
    fillResident(sc.slips);
    const next = sc.slips.filter((s) => s.year === nextYear);
    return {
      key: sc.key,
      label: sc.label,
      slips: sc.slips,
      gradeAvg: Math.round(sc.avg),
      grade: sc.grade,
      totals: totals(next),
    };
  });

  const thisYearSlips = [...slips.filter((s) => s.year === thisYear), ...scenarios[0].slips.filter((s) => s.year === thisYear)];
  fillResident(thisYearSlips.filter((s) => s.projected));

  return {
    thisYear,
    nextYear,
    slips,
    years: Array.from(new Set(slips.map((s) => s.year))).map((y) => ({
      year: y,
      count: slips.filter((s) => s.year === y).length,
      totals: totals(y === thisYear ? thisYearSlips : slips.filter((s) => s.year === y)),
    })),
    thisYearProjectedCount: thisYearSlips.filter((s) => s.projected).length,
    current: {
      standard: std,
      residentTax: currentResident,
      raiseAmount,
      raiseMonth,
      commute: lastC ? { amount: lastC.commute, interval } : null,
    },
    scenarios,
    resident: { input: taxInput, base: rt, fiscalYear: nextYear },
  };
}

export type InsuranceData = NonNullable<Awaited<ReturnType<typeof getInsuranceData>>>;
