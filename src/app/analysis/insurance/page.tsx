"use client";
import { useMemo, useState } from "react";
import AnalysisHeader from "@/components/analysis/AnalysisHeader";
import { Card, CardTitle, ErrorBox, Legend, Loading, Page, Segmented, useApi } from "@/components/ui/kit";
import { num, signed, yen } from "@/lib/format";
import { residentTax } from "@/lib/payroll-calc";
import type { InsuranceData, ItemKey, Slip } from "@/lib/payroll";

const ITEMS: { key: ItemKey; label: string; color: string }[] = [
  { key: "health", label: "健康保険", color: "#1F5F8B" },
  { key: "childcare", label: "子育て支援金", color: "#4F86B3" },
  { key: "pension", label: "厚生年金", color: "#8FB8D8" },
  { key: "employment", label: "雇用保険", color: "#B9B6AE" },
  { key: "residentTax", label: "住民税", color: "#C8661C" },
];
const sumOf = (s: Slip) => ITEMS.reduce((a, i) => a + s[i.key], 0);
const man = (v: number) => `${Number((v / 10000).toFixed(1))}万`;

export default function InsurancePage() {
  const { data, error, loading } = useApi<InsuranceData | null>("/api/analysis/insurance");
  const [scenarioKey, setScenarioKey] = useState("base");

  return (
    <Page>
      <AnalysisHeader title="保険料" />
      {error && <ErrorBox message={error} />}
      {loading && !data && <Loading />}
      {!loading && !error && !data && <Card className="text-sm text-sub">給与明細がまだありません</Card>}
      {data && (
        <>
          <Summary data={data} />
          <SlipChart data={data} scenarioKey={scenarioKey} />
          <Forecast data={data} scenarioKey={scenarioKey} onScenario={setScenarioKey} />
          <ResidentTax data={data} />
          <Assumptions data={data} />
        </>
      )}
    </Page>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 今年と来年の合計
// ─────────────────────────────────────────────────────────────────────────────

function Summary({ data }: { data: InsuranceData }) {
  const now = data.years.find((y) => y.year === data.thisYear)!.totals;
  const [base, raise] = data.scenarios;
  return (
    <Card className="grid grid-cols-2 gap-3">
      <div>
        <div className="lbl">{data.thisYear}年に引かれた額</div>
        <div className="text-2xl font-bold">{yen(now.total)}</div>
        <div className="text-[11px] text-sub">
          社会保険 {yen(now.social)}・住民税 {yen(now.residentTax)}
          {data.thisYearProjectedCount > 0 && "（12月の給与は見込み）"}
        </div>
      </div>
      <div>
        <div className="lbl">{data.nextYear}年の見込み</div>
        <div className="text-2xl font-bold">{yen(base.totals.total)}</div>
        <div className="text-[11px] text-sub">
          {data.thisYear}年より <b className="text-over">{signed(base.totals.total - now.total)}</b>
          {raise.totals.total !== base.totals.total && <>・昇給があると {signed(raise.totals.total - now.total)}</>}
        </div>
      </div>
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 明細ごとの積み上げ棒（実績と見込み）
// ─────────────────────────────────────────────────────────────────────────────

function SlipChart({ data, scenarioKey }: { data: InsuranceData; scenarioKey: string }) {
  const scenario = data.scenarios.find((s) => s.key === scenarioKey)!;
  const list = useMemo(() => [...data.slips, ...scenario.slips], [data.slips, scenario.slips]);
  const lastActual = data.slips.length - 1;
  const [sel, setSel] = useState<number | null>(null);
  const selected = sel ?? lastActual;
  const s = list[Math.min(selected, list.length - 1)];
  const max = Math.max(...list.map(sumOf));
  const H = 140;

  return (
    <Card>
      <CardTitle>明細ごとの内訳</CardTitle>
      <Legend items={ITEMS.map((i) => ({ label: i.label, swatch: <span className="h-2.5 w-2.5 rounded-sm" style={{ background: i.color }} /> }))} />
      <div className="mt-3 flex items-end gap-[2px]" style={{ height: H }}>
        {list.map((x, i) => {
          const total = sumOf(x);
          return (
            <button
              key={`${x.payDate}${x.kind}`}
              type="button"
              aria-label={`${x.year}年${x.month}月の${x.kind}を選択`}
              aria-pressed={i === selected}
              onClick={() => setSel(i)}
              className="relative flex h-full flex-1 flex-col justify-end"
            >
              <span
                className={`flex w-full flex-col-reverse overflow-hidden rounded-t-[2px] ${i === selected ? "ring-2 ring-ink ring-offset-1" : ""}`}
                style={{ height: `${(total / max) * 100}%`, opacity: x.projected ? 0.45 : 1 }}
              >
                {ITEMS.map((it) => (
                  <span key={it.key} style={{ height: `${(x[it.key] / (total || 1)) * 100}%`, background: it.color }} />
                ))}
              </span>
            </button>
          );
        })}
      </div>
      <div className="mt-1 flex gap-[2px] text-center text-[9.5px] leading-tight text-sub">
        {list.map((x, i) => (
          <span key={i} className="flex-1 overflow-visible whitespace-nowrap">
            {x.kind === "賞与" ? <b className="text-ink2">賞</b> : x.month % 3 === 1 || i === 0 ? x.month : ""}
            {x.kind === "給与" && (x.month === 1 || i === 0) && <span className="block font-bold text-ink2">{String(x.year).slice(2)}年</span>}
          </span>
        ))}
      </div>
      <div className="mt-1 text-[11px] text-sub">濃い棒が明細の実績、薄い棒が見込みです。棒を押すと内訳が出ます。</div>
      <SlipDetail s={s} />
    </Card>
  );
}

function SlipDetail({ s }: { s: Slip }) {
  const total = sumOf(s);
  return (
    <div className="mt-3 rounded-[10px] bg-panel p-3">
      <div className="flex items-baseline justify-between gap-2">
        <div className="text-[14px] font-bold">
          {s.year}年{s.month}月の{s.kind}
          {s.projected && <span className="ml-1.5 rounded bg-line2 px-1.5 py-0.5 text-[10.5px] font-normal text-sub">見込み</span>}
        </div>
        <div className="text-[12px] text-sub">支給 {yen(s.gross)}</div>
      </div>
      <div className="mt-2 flex flex-col gap-1">
        {ITEMS.filter((i) => s[i.key] !== 0).map((i) => (
          <div key={i.key} className="flex items-center justify-between text-[13px]">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: i.color }} />
              {i.label}
            </span>
            <span>{yen(s[i.key])}</span>
          </div>
        ))}
        <div className="mt-1 flex items-center justify-between border-t border-line pt-1.5 text-[13px] font-bold">
          <span>合計（支給の {((total / s.gross) * 100).toFixed(1)}%）</span>
          <span>{yen(total)}</span>
        </div>
        {!s.projected && (
          <div className="flex justify-between text-[12px] text-sub">
            <span>ほかに所得税 {yen(s.incomeTax)}</span>
            <span>手取り {yen(s.net)}</span>
          </div>
        )}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 来年の見込み
// ─────────────────────────────────────────────────────────────────────────────

function Forecast({ data, scenarioKey, onScenario }: { data: InsuranceData; scenarioKey: string; onScenario: (k: string) => void }) {
  const now = data.years.find((y) => y.year === data.thisYear)!.totals;
  const scenario = data.scenarios.find((s) => s.key === scenarioKey)!;
  const t = scenario.totals;

  // 来年の給与で、前の給与から金額が変わるところ
  const changes = useMemo(() => {
    const pays = scenario.slips.filter((s) => s.kind === "給与");
    const out: { month: number; label: string; from: number; to: number }[] = [];
    pays.forEach((s, i) => {
      if (i === 0 || s.year !== data.nextYear) return;
      const p = pays[i - 1];
      ITEMS.filter((it) => it.key !== "employment").forEach((it) => {
        if (s[it.key] !== p[it.key]) out.push({ month: s.month, label: it.label, from: p[it.key], to: s[it.key] });
      });
    });
    // 6月の住民税は端数を含むので、6月は 7 月以降の毎月の額で見せ、7月の変化は出さない
    const monthly = pays.find((s) => s.year === data.nextYear && s.month === 7)?.residentTax;
    return out
      .filter((c) => !(c.label === "住民税" && c.month === 7))
      .map((c) => (c.label === "住民税" && c.month === 6 && monthly ? { ...c, to: monthly, label: `住民税（6月だけ ${num(c.to)}）` } : c));
  }, [scenario, data.nextYear]);

  const g = scenario.grade;
  const room = g.upper - scenario.gradeAvg;
  // 等級が上がったときの増え方（昇給ありの見込みの 10 月の給与と、昇給なしとの差）
  const octOf = (key: string) => data.scenarios.find((x) => x.key === key)!.slips.find((x) => x.kind === "給与" && x.year === data.nextYear && x.month === 10)!;
  const [oBase, oRaise] = [octOf("base"), octOf("raise")];
  const gradeUp = oRaise.health + oRaise.childcare + oRaise.pension - (oBase.health + oBase.childcare + oBase.pension);

  return (
    <Card>
      <CardTitle right={<Segmented options={data.scenarios.map((s) => ({ value: s.key, label: s.key === "base" ? "昇給なし" : "昇給あり" }))} value={scenarioKey} onChange={onScenario} />}>
        {data.nextYear}年の見込み
      </CardTitle>
      {scenarioKey !== "base" && (
        <div className="mb-2 text-[12px] text-sub">
          今年と同じく {data.current.raiseMonth}月の給与から月 {yen(data.current.raiseAmount)} 上がる場合。賞与は今年と同じ額と見込んでいます。
        </div>
      )}
      <table className="w-full text-[13px]">
        <thead>
          <tr className="text-[11px] text-sub">
            <th className="pb-1 text-left font-normal" />
            <th className="pb-1 text-right font-normal">{data.thisYear}年</th>
            <th className="pb-1 text-right font-normal">{data.nextYear}年</th>
            <th className="pb-1 text-right font-normal">差</th>
          </tr>
        </thead>
        <tbody>
          {ITEMS.map((i) => (
            <tr key={i.key} className="border-t border-line2">
              <td className="py-1.5">
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm" style={{ background: i.color }} />
                  {i.label}
                </span>
              </td>
              <td className="py-1.5 text-right">{num(now[i.key])}</td>
              <td className="py-1.5 text-right">{num(t[i.key])}</td>
              <td className={`py-1.5 text-right ${t[i.key] - now[i.key] > 0 ? "text-over" : "text-sub"}`}>{signed(t[i.key] - now[i.key])}</td>
            </tr>
          ))}
          <tr className="border-t border-ink font-bold">
            <td className="py-1.5">合計</td>
            <td className="py-1.5 text-right">{num(now.total)}</td>
            <td className="py-1.5 text-right">{num(t.total)}</td>
            <td className={`py-1.5 text-right ${t.total - now.total > 0 ? "text-over" : ""}`}>{signed(t.total - now.total)}</td>
          </tr>
        </tbody>
      </table>

      <div className="mt-4 text-[13px] font-bold">変わるところ</div>
      <ul className="mt-1.5 flex flex-col gap-1.5">
        {changes.map((c, i) => (
          <li key={i} className="grid grid-cols-[64px_minmax(0,1fr)_auto] items-baseline gap-2 text-[13px]">
            <span className="text-sub">{c.month}月の給与</span>
            <span>{c.label}</span>
            <span className="text-right">
              {num(c.from)} → <b>{num(c.to)}</b> <span className="text-over">（{signed(c.to - c.from)}）</span>
            </span>
          </li>
        ))}
      </ul>

      <div className="mt-4 rounded-[10px] bg-panel p-3 text-[12.5px] leading-relaxed">
        <div className="font-bold">社会保険の等級（10月の給与から見直し）</div>
        <div className="mt-1">
          4〜6月の給与の平均（通勤手当は月割り）が <b>{yen(scenario.gradeAvg)}</b> になり、等級は <b>{man(g.amount)}</b>（{man(g.lower)}〜{man(g.upper)}）。
          {g.amount === data.current.standard
            ? ` 今と同じです。平均があと ${yen(room)} 増えると1つ上の等級に上がり、健康保険・厚生年金が月に約${num(Math.round(gradeUp / 100) * 100)}円増えます。`
            : ` 今の ${man(data.current.standard)} から上がり、健康保険と厚生年金が増えます。`}
        </div>
      </div>
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 住民税（来年 6 月から）とふるさと納税
// ─────────────────────────────────────────────────────────────────────────────

function ResidentTax({ data }: { data: InsuranceData }) {
  const [furusato, setFurusato] = useState(0);
  const r = residentTax(data.resident.input, furusato);
  const b = data.resident.base;
  const inp = data.resident.input;
  const steps = [
    { label: `${data.thisYear}年の給与・賞与（通勤手当を除く）`, value: inp.salary },
    { label: "給与所得（給与所得控除を引いた額）", value: b.salaryIncome },
    { label: "社会保険料", value: -inp.social },
    { label: "iDeCo", value: -inp.ideco },
    { label: "生命保険料控除・基礎控除", value: -(b.life + 430_000) },
    { label: "課税所得", value: b.taxable, bold: true },
  ];
  return (
    <Card>
      <CardTitle>住民税（{data.nextYear}年6月の給与から）</CardTitle>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <div className="lbl">いま（毎月）</div>
          <div className="text-xl font-bold">{yen(data.current.residentTax)}</div>
        </div>
        <div>
          <div className="lbl">6月から（毎月）</div>
          <div className="text-xl font-bold">{yen(r.monthly)}</div>
          <div className="text-[11px] text-sub">
            年 {yen(r.annual)}（6月だけ {yen(r.june)}）
          </div>
        </div>
      </div>

      <div className="mt-3 flex flex-col gap-1 text-[12.5px]">
        {steps.map((s) => (
          <div key={s.label} className={`flex justify-between ${s.bold ? "border-t border-line pt-1 font-bold" : ""}`}>
            <span className={s.bold ? "" : "text-sub"}>{s.label}</span>
            <span>{s.value < 0 ? `−${num(-s.value)}` : num(s.value)}</span>
          </div>
        ))}
        <div className="text-[11px] text-sub">課税所得の10%から調整控除を引き、均等割 5,000円を足した額です。</div>
      </div>

      <div className="mt-4 rounded-[10px] bg-panel p-3">
        <div className="text-[13px] font-bold">ふるさと納税をすると</div>
        <label className="mt-2 flex items-center gap-2 text-[13px]">
          <span className="shrink-0">{data.thisYear}年の寄付額</span>
          <input
            className="input h-10 flex-1 text-base"
            inputMode="numeric"
            value={furusato ? num(furusato) : ""}
            placeholder="0"
            onChange={(e) => setFurusato(Number(e.target.value.replace(/[^\d]/g, "")) || 0)}
          />
          <span>円</span>
        </label>
        <div className="mt-2 text-[12.5px] leading-relaxed">
          上限の目安は <b>{yen(b.furusatoLimit)}</b>（これを超えた分は自己負担が増えます）。
          {furusato > 2000 && (
            <>
              <br />
              住民税が年 <b>{yen(b.annual - r.annual)}</b> 下がり（月 {yen(r.monthly)}）、所得税が約 {yen(r.incomeTaxRefund)} 戻ります。
              自己負担は約 {yen(Math.max(2000, furusato - (b.annual - r.annual) - r.incomeTaxRefund))} です。
            </>
          )}
        </div>
        <div className="mt-1 text-[11px] text-sub">ワンストップ特例なら所得税の分も住民税から引かれます（合計はほぼ同じ）。12月31日までの寄付が対象です。</div>
      </div>
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 前提
// ─────────────────────────────────────────────────────────────────────────────

function Assumptions({ data }: { data: InsuranceData }) {
  const c = data.current;
  return (
    <Card>
      <CardTitle>見込みの前提</CardTitle>
      <ul className="flex list-disc flex-col gap-1.5 pl-4 text-[12.5px] leading-relaxed text-ink2">
        <li>給与は最新の明細と同じ額、賞与は今年と同じ月・同じ額と見込んでいます。</li>
        {c.commute && (
          <li>
            通勤手当は {c.commute.interval}か月ごとに {yen(c.commute.amount)}。雇用保険はその月だけ増えます。
          </li>
        )}
        <li>健康保険・厚生年金・雇用保険の料率は今と同じとしています。来年度の料率が発表されたら変わります。</li>
        <li>
          子ども・子育て支援金は、来年度の率が未発表のため、国の支援金総額の増え方（0.6兆円 → 0.8兆円）から 0.23% → 約0.31%（本人負担 約0.15%）と見込んでいます。5月の給与から変わります。
        </li>
        <li>住民税は東京23区で計算しています。iDeCo（{yen(data.resident.input.ideco)}）と医療保険の保険料（{yen(data.resident.input.medicalInsurancePremium)}）は家計簿の今年の支払いです。iDeCo の12月分は11月と同じ額で見込んでいます。</li>
        <li>同じ計算で、去年の所得（源泉徴収票）・ふるさと納税 38,000円・iDeCo 約19万円から今年度の住民税を出すと、明細の額（年 368,700円）と一致します。</li>
      </ul>
    </Card>
  );
}
