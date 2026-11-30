"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import LineChart from "@/components/charts/LineChart";
import { Card, CardTitle, ErrorBox, Legend, Loading, Page, PageTitle, useApi } from "@/components/ui/kit";
import { CheckIcon, PencilIcon } from "@/components/ui/icons";
import { num, yen } from "@/lib/format";
import type { InvestData } from "@/lib/invest";

const PROJECTION_YEARS = 10;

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
  const prev = data.savings.prevYear;
  const pendingPrev = prev && !prev.done ? prev.amount : 0;
  const available = poolTotal + pendingPrev + data.savings.thisYear;
  const monthlyOut = data.monthlyFund + data.monthlyIdeco;
  const runway = monthlyOut > 0 ? Math.floor(available / monthlyOut) : null;
  const runwayEnd = runway !== null ? addMonths(data.year, data.month, runway) : null;

  // 増える見込み: 毎月、原資から投信・iDeCo へ積み立て、運用中は想定利回りで増える
  const projection = useMemo(() => {
    const r = Math.pow(1 + data.expectedReturn / 100, 1 / 12) - 1;
    let pool = available;
    let inv = investedTotal;
    let cost = costTotal;
    const rows = [{ total: pool + inv, inv, cost }];
    for (let i = 1; i <= PROJECTION_YEARS * 12; i++) {
      pool += data.monthlyInflow;
      const out = Math.min(pool, monthlyOut);
      pool -= out;
      inv = inv * (1 + r) + out;
      cost += out;
      rows.push({ total: pool + inv, inv, cost });
    }
    return rows;
  }, [available, investedTotal, costTotal, monthlyOut, data.monthlyInflow, data.expectedReturn]);

  const asOf = data.invested.map((i) => i.valuedYm).filter((v): v is number => v !== null);
  const oldestVal = asOf.length ? Math.min(...asOf) : null;
  const nowYm = data.year * 100 + data.month;

  return (
    <>
      {/* いまの金融資産 */}
      <Card className="flex flex-col gap-3">
        <div>
          <div className="lbl">いまの金融資産（{data.month}月末）</div>
          <div className="text-[30px] font-bold leading-tight">{yen(total)}</div>
          <div className={`text-[13px] font-bold ${investedTotal - costTotal >= 0 ? "text-accent" : "text-over"}`}>
            含み益 {investedTotal - costTotal >= 0 ? "+" : "−"}
            {yen(Math.abs(investedTotal - costTotal))}（元本 {man(costTotal)}）
          </div>
        </div>
        <div className="flex flex-col">
          <div className="flex justify-between border-t border-line2 py-2 text-[13px] font-bold">
            <span>運用中</span>
            <span>{yen(investedTotal)}</span>
          </div>
          {data.invested.map((i) => (
            <div key={i.name} className="flex items-baseline justify-between gap-2 py-1 pl-3 text-[13px]">
              <span className="min-w-0">
                {i.name === "投資信託/SBI" ? "投資信託（SBI）" : i.name}
                <span className={`ml-1.5 text-xs font-bold ${i.gain >= 0 ? "text-accent" : "text-over"}`}>
                  {i.gain >= 0 ? "+" : "−"}
                  {num(Math.abs(i.gain))}（{i.cost > 0 ? `${i.gain >= 0 ? "+" : "−"}${Math.abs((i.gain / i.cost) * 100).toFixed(1)}%` : "—"}）
                </span>
              </span>
              <span className="shrink-0 font-bold">{yen(i.value)}</span>
            </div>
          ))}
          <div className="flex justify-between border-t border-line2 py-2 text-[13px] font-bold">
            <span>原資（まだ運用していないお金）</span>
            <span>{yen(poolTotal)}</span>
          </div>
          {data.pool.map((p) => (
            <div key={p.name} className="flex justify-between py-1 pl-3 text-[13px]">
              <span>{p.name}</span>
              <span className="font-bold">{yen(p.balance)}</span>
            </div>
          ))}
        </div>
        {oldestVal !== null && oldestVal < nowYm && (
          <p className="rounded-[10px] bg-panel px-3 py-2 text-[12px] text-sub">
            評価額は{ymText(oldestVal)}末の入力分に、その後の積立（元本）を足しています。
            <Link href="/valuation" className="ml-1 font-bold text-accent">
              {data.month}月末の評価額を入力
            </Link>
          </p>
        )}
      </Card>

      {/* 投資に回せるお金 */}
      <Card className="flex flex-col gap-2.5">
        <CardTitle>投資に回せるお金</CardTitle>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 text-[13px]">
          <span className="text-sub">原資（ゆうちょ(投資用)・SBI証券）</span>
          <span className="text-right">{yen(poolTotal)}</span>
          {pendingPrev > 0 && (
            <>
              <span className="text-sub">{data.year - 1}年の貯蓄（投信）・未移動</span>
              <span className="text-right">{yen(pendingPrev)}</span>
            </>
          )}
          <span className="text-sub">
            {data.year}年の貯蓄（投信）{data.savings.thisYearUpTo ? `・${data.savings.thisYearUpTo}月の予算まで` : ""}
          </span>
          <span className="text-right">{yen(data.savings.thisYear)}</span>
          <span className="border-t border-line pt-1 font-bold">合計</span>
          <span className="border-t border-line pt-1 text-right text-base font-bold">{yen(available)}</span>
        </div>
        {runway !== null && runwayEnd && (
          <div className="rounded-[10px] bg-accent-soft px-3 py-2.5">
            <div className="text-[13px] text-ink2">
              毎月 {yen(monthlyOut)}（投信 {num(data.monthlyFund)}・iDeCo {num(data.monthlyIdeco)}）で
            </div>
            <div className="text-lg font-bold text-accent">
              あと {runway}か月（{runwayEnd.year}年{runwayEnd.month}月まで）
            </div>
            <div className="text-[11px] text-sub">これから積み上げる貯蓄（投信）は含めていません</div>
          </div>
        )}
      </Card>

      {/* 貯蓄（投信）の振替 */}
      <SavingsCard data={data} reload={reload} />

      {/* 増える見込み */}
      <Card className="flex flex-col gap-2.5">
        <CardTitle right={<span className="lbl">利回り {data.expectedReturn}%（FIREの設定）</span>}>増える見込み</CardTitle>
        <div className="grid grid-cols-3 gap-2">
          {[1, 5, 10].map((y) => {
            const p = projection[y * 12];
            return (
              <div key={y} className="flex flex-col gap-0.5 rounded-xl border border-line bg-panel p-2.5">
                <span className="lbl">{y}年後</span>
                <span className="text-[17px] font-bold leading-tight">{man(p.total)}</span>
                <span className="text-[11px] text-accent">うち増えた分 {man(p.inv - p.cost)}</span>
              </div>
            );
          })}
        </div>
        <LineChart
          xCount={projection.length}
          height={150}
          series={[
            { values: projection.map((p) => p.total), color: "#1F5F8B", width: 2.4, area: true },
            { values: projection.map((p) => p.cost + (p.total - p.inv)), color: "#8A8D93", width: 1.5, dash: "4 3" },
          ]}
          ariaLabel={`この先${PROJECTION_YEARS}年の金融資産の見込み`}
        />
        <YearAxis years={PROJECTION_YEARS} startYear={data.year} />
        <Legend
          items={[
            { label: "金融資産（見込み）", swatch: <span className="h-[3px] w-3.5 bg-accent" /> },
            { label: "入れたお金（元本＋原資）", swatch: <span className="w-3.5 border-t-[1.5px] border-dashed border-band" /> },
          ]}
        />
        <p className="text-[11px] text-sub">
          毎月の追加は貯蓄（投信）の配分 {yen(data.monthlyInflow)}（直近6か月の中央値）。原資がなくなったら、その分だけ積み立てる計算です。
        </p>
      </Card>

      {/* これまでの推移 */}
      <Card className="flex flex-col gap-2.5">
        <CardTitle>これまでの推移（{data.history.length}か月）</CardTitle>
        <LineChart
          xCount={data.history.length}
          height={140}
          series={[
            { values: data.history.map((h) => h.pool + h.invested), color: "#1F5F8B", width: 2.4, endDot: true },
            { values: data.history.map((h) => h.invested), color: "#8FB8D8", width: 2 },
            { values: data.history.map((h) => h.cost), color: "#8A8D93", width: 1.5, dash: "4 3" },
          ]}
          ariaLabel="金融資産・運用中の評価額・元本の推移"
        />
        <MonthAxis yms={data.history.map((h) => h.ym)} />
        <Legend
          items={[
            { label: "金融資産", swatch: <span className="h-[3px] w-3.5 bg-accent" /> },
            { label: "運用中（評価額）", swatch: <span className="h-[3px] w-3.5 bg-invest" /> },
            { label: "運用中（元本）", swatch: <span className="w-3.5 border-t-[1.5px] border-dashed border-band" /> },
          ]}
        />
      </Card>
    </>
  );
}

function SavingsCard({ data, reload }: { data: InvestData; reload: () => Promise<void> }) {
  const prev = data.savings.prevYear;
  const [saving, setSaving] = useState(false);

  async function mark(movedYear: number | null) {
    setSaving(true);
    try {
      await fetch("/api/invest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ movedYear }),
      });
      await reload();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="flex flex-col gap-2.5">
      <CardTitle>貯蓄（投信）の振替</CardTitle>
      <p className="-mt-1 text-[12px] text-sub">
        1年分を予算に積み上げ、年明けにゆうちょ → ゆうちょ(投資用)へ移す。予算のリセット（1月のマイナスの配分）は手で入れる。
      </p>
      {prev && (
        <div
          className={`flex items-center justify-between gap-2 rounded-[10px] px-3 py-2.5 ${prev.done ? "bg-accent-soft" : "bg-over-soft"}`}
        >
          <div className="min-w-0">
            <div className="text-[13px] font-bold">
              {prev.year}年分 {yen(prev.amount)}
            </div>
            <div className="text-[11px] text-sub">
              {prev.done ? "ゆうちょ(投資用)へ移し済み" : "まだ移していません。移したら「移した」を押してください"}
            </div>
          </div>
          {prev.done ? (
            <button
              type="button"
              className="flex h-11 shrink-0 items-center gap-1 px-1 text-[13px] font-bold text-accent"
              onClick={() => mark(prev.year - 1)}
              disabled={saving}
              aria-label={`${prev.year}年分を未に戻す`}
            >
              <CheckIcon size={16} />済
            </button>
          ) : (
            <button type="button" className="btn-small shrink-0" onClick={() => mark(prev.year)} disabled={saving}>
              {saving ? "記録中…" : "移した"}
            </button>
          )}
        </div>
      )}
      <div className="flex items-center justify-between gap-2 rounded-[10px] bg-panel px-3 py-2.5">
        <div className="min-w-0">
          <div className="text-[13px] font-bold">
            {data.year}年分 {yen(data.savings.thisYear)}
            {data.savings.thisYearUpTo && data.savings.thisYearUpTo < 12 && (
              <span className="font-normal text-sub">（{data.savings.thisYearUpTo}月まで）</span>
            )}
          </div>
          <div className="text-[11px] text-sub">{data.year + 1}年1月にリセットして、ゆうちょ(投資用)へ移す</div>
        </div>
        <span className="shrink-0 text-[13px] text-sub">積み上げ中</span>
      </div>
    </Card>
  );
}

function YearAxis({ years, startYear }: { years: number; startYear: number }) {
  const marks = [0, 2, 4, 6, 8, 10].filter((y) => y <= years);
  return (
    <div className="relative h-4 text-[11px] text-sub">
      {marks.map((y) => (
        <span
          key={y}
          className="absolute -translate-x-1/2 whitespace-nowrap first:translate-x-0 last:-translate-x-full"
          style={{ left: `calc(4px + (100% - 8px) * ${y / years})` }}
        >
          {y === 0 ? "いま" : `${startYear + y}`}
        </span>
      ))}
    </div>
  );
}

function MonthAxis({ yms }: { yms: number[] }) {
  const n = yms.length;
  return (
    <div className="relative h-8 text-[11px] text-sub">
      {yms.map((ym, i) => {
        const m = ym % 100;
        if (!(m === 1 || (m - 1) % 3 === 0)) return null;
        return (
          <span
            key={ym}
            className="absolute -translate-x-1/2 whitespace-nowrap text-center leading-tight"
            style={{ left: `calc(4px + (100% - 8px) * ${n <= 1 ? 0 : i / (n - 1)})` }}
          >
            {m}
            {m === 1 && <span className="block font-bold text-ink2">{Math.floor(ym / 100)}</span>}
          </span>
        );
      })}
    </div>
  );
}
