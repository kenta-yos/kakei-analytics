/**
 * 保険料・住民税の計算（DB を使わない純粋な関数。画面でも使う）
 * 料率や控除額は 2026 年時点の制度。来年度の未発表の値は「見込み」として扱う
 */

/** 健康保険・厚生年金の標準報酬月額の区分（千円）。[下限, 等級の額] */
const STANDARD_GRADES: [number, number][] = [
  [0, 58], [63, 68], [73, 78], [83, 88], [93, 98], [101, 104], [107, 110], [114, 118], [122, 126], [130, 134],
  [138, 142], [146, 150], [155, 160], [165, 170], [175, 180], [185, 190], [195, 200], [210, 220], [230, 240],
  [250, 260], [270, 280], [290, 300], [310, 320], [330, 340], [350, 360], [370, 380], [395, 410], [425, 440],
  [455, 470], [485, 500], [515, 530], [545, 560], [575, 590], [605, 620], [635, 650], [665, 680], [695, 710],
  [730, 750], [770, 790], [810, 830], [855, 880], [905, 930], [955, 980], [1005, 1030], [1055, 1090],
  [1115, 1150], [1175, 1210], [1235, 1270], [1295, 1330], [1355, 1390],
];
/** 厚生年金の標準報酬月額の上限（千円） */
const PENSION_MAX = 650;

/** 報酬月額（円）→ 標準報酬月額（円）と、その等級の範囲 */
export function standardGrade(monthly: number, cap = Infinity) {
  let idx = 0;
  STANDARD_GRADES.forEach(([lo], i) => {
    if (monthly >= lo * 1000) idx = i;
  });
  const amount = Math.min(STANDARD_GRADES[idx][1], cap) * 1000;
  const lower = STANDARD_GRADES[idx][0] * 1000;
  const upper = STANDARD_GRADES[idx + 1] ? STANDARD_GRADES[idx + 1][0] * 1000 : Infinity;
  return { amount, lower, upper };
}
export const pensionStandard = (monthly: number) => standardGrade(monthly, PENSION_MAX).amount;

/** 被保険者負担の端数処理（50銭以下切り捨て、50銭超切り上げ） */
export function roundPremium(x: number) {
  const f = Math.floor(x);
  return x - f > 0.5 ? f + 1 : f;
}

// ─────────────────────────────────────────────────────────────────────────────
// 所得税・住民税の控除
// ─────────────────────────────────────────────────────────────────────────────

/** 給与所得控除（2025年分以降） */
export function salaryDeduction(income: number) {
  if (income <= 1_900_000) return Math.min(income, 650_000);
  if (income <= 3_600_000) return Math.floor(income * 0.3) + 80_000;
  if (income <= 6_600_000) return Math.floor(income * 0.2) + 440_000;
  if (income <= 8_500_000) return Math.floor(income * 0.1) + 1_100_000;
  return 1_950_000;
}

/** 介護医療保険料の控除（新制度）。住民税と所得税で計算が違う */
export function lifeInsuranceDeduction(premium: number, tax: "resident" | "income") {
  if (tax === "resident") {
    if (premium <= 12_000) return premium;
    if (premium <= 32_000) return Math.ceil(premium / 2 + 6_000);
    if (premium <= 56_000) return Math.ceil(premium / 4 + 14_000);
    return 28_000;
  }
  if (premium <= 20_000) return premium;
  if (premium <= 40_000) return Math.ceil(premium / 2 + 10_000);
  if (premium <= 80_000) return Math.ceil(premium / 4 + 20_000);
  return 40_000;
}

/**
 * 所得税の基礎控除（2026・2027年分。令和8年度改正で本則 62 万円＋時限の上乗せ）。
 * 合計所得 489 万円以下は上乗せ 42 万円（計 104 万円）、489 万円超は 5 万円
 */
export function incomeTaxBasicDeduction(totalIncome: number) {
  if (totalIncome <= 4_890_000) return 1_040_000;
  if (totalIncome <= 6_550_000) return 670_000;
  if (totalIncome <= 23_500_000) return 620_000;
  if (totalIncome <= 24_000_000) return 480_000;
  if (totalIncome <= 24_500_000) return 320_000;
  if (totalIncome <= 25_000_000) return 160_000;
  return 0;
}
/** 住民税の基礎控除 */
export const RESIDENT_BASIC_DEDUCTION = 430_000;

/** 所得税の税率（課税所得から）。復興特別所得税は別 */
export function incomeTaxRate(taxable: number) {
  if (taxable <= 1_949_000) return 0.05;
  if (taxable <= 3_299_000) return 0.1;
  if (taxable <= 6_949_000) return 0.2;
  if (taxable <= 8_999_000) return 0.23;
  if (taxable <= 17_999_000) return 0.33;
  if (taxable <= 39_999_000) return 0.4;
  return 0.45;
}

/** 住民税の計算に使う、所得と控除 */
export type ResidentTaxInput = {
  /** 給与収入（通勤手当を除く） */
  salary: number;
  /** 社会保険料 */
  social: number;
  /** iDeCo の掛金 */
  ideco: number;
  /** 介護医療保険料（支払額） */
  medicalInsurancePremium: number;
};

/**
 * 住民税（東京23区: 所得割10%・均等割5,000円）。furusato はふるさと納税の寄付額。
 * oneStop: ワンストップ特例（所得税で戻る分も住民税から引かれる）。確定申告なら false
 */
export function residentTax(input: ResidentTaxInput, furusato = 0, oneStop = false) {
  const salaryIncome = input.salary - salaryDeduction(input.salary);
  const life = lifeInsuranceDeduction(input.medicalInsurancePremium, "resident");
  const deductions = input.social + input.ideco + life + RESIDENT_BASIC_DEDUCTION;
  const taxable = Math.max(0, Math.floor((salaryIncome - deductions) / 1000) * 1000);
  // 調整控除（人的控除の差は基礎控除の 5 万円のみ）
  const adjust =
    taxable <= 2_000_000 ? Math.min(50_000, taxable) * 0.05 : Math.max((50_000 - (taxable - 2_000_000)) * 0.05, 2_500);
  const incomeLevy = Math.max(0, taxable * 0.1 - adjust);

  // 所得税の税率（ふるさと納税の特例分に使う）
  const itTaxable = Math.max(
    0,
    Math.floor(
      (salaryIncome -
        input.social -
        input.ideco -
        lifeInsuranceDeduction(input.medicalInsurancePremium, "income") -
        incomeTaxBasicDeduction(salaryIncome)) /
        1000
    ) * 1000
  );
  const itRate = incomeTaxRate(itTaxable);
  // ふるさと納税: 基本分 10% ＋ 特例分（所得割の 2 割まで）
  const over = Math.max(0, furusato - 2_000);
  const basic = over * 0.1;
  const special = Math.min(over * (0.9 - itRate * 1.021), incomeLevy * 0.2);
  // ワンストップ特例の申告特例控除（所得税で戻るはずだった分）
  const oneStopCredit = oneStop ? (special * (itRate * 1.021)) / (0.9 - itRate * 1.021) : 0;
  const credit = Math.min(incomeLevy, basic + special + oneStopCredit);
  const PER_CAPITA = 5_000; // 均等割（区 3,000・都 1,000）＋森林環境税 1,000
  const annual = Math.floor((incomeLevy - credit) / 100) * 100 + PER_CAPITA;
  // 6月は端数を含め、7月〜翌5月は 100 円未満を切り捨てた額
  const monthly = Math.floor(annual / 12 / 100) * 100;
  const june = annual - monthly * 11;
  // ふるさと納税の上限の目安（特例分が所得割の 2 割に収まる寄付額）
  const furusatoLimit = Math.floor((incomeLevy * 0.2) / (0.9 - itRate * 1.021) + 2_000);
  const incomeTaxRefund = oneStop ? 0 : Math.floor(over * itRate * 1.021);
  return {
    salaryIncome,
    deductions,
    life,
    taxable,
    adjust,
    incomeLevy,
    itRate,
    credit,
    annual,
    monthly,
    june,
    furusatoLimit,
    incomeTaxRefund,
  };
}
