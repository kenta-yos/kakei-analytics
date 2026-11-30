"use client";
import Link from "next/link";
import { useState } from "react";
import BarChart, { BarAxis } from "@/components/charts/BarChart";
import { Card, CardTitle, ErrorBox, Legend, Loading, Page, PageTitle, useApi } from "@/components/ui/kit";
import { PencilIcon } from "@/components/ui/icons";
import { num, yen } from "@/lib/format";
import type { InvestData } from "@/lib/invest";

const ymText = (ym: number) => `${Math.floor(ym / 100)}年${ym % 100}月`;
const man = (v: number) => `${(v / 10000).toLocaleString("ja-JP", { maximumFractionDigits: 0 })}万`;

function addMonths(year: number, month: number, n: number) {
  const idx = year * 12 + (month - 1) + n;
  return { year: Math.floor(idx / 12), month: (idx % 12) + 1 };
}

export default function InvestPage() {
  const { data, error, loading } = useApi<InvestData>("/api/invest");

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
      {data && <Body data={data} />}
    </Page>
  );
}

function Body({ data }: { data: InvestData }) {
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

      <HistoryCard data={data} />
    </>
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
        <span className="lbl">{ymText(cur.ym)}末の金融資産</span>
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
            <span className="h-2.5 w-2.5 rounded-sm bg-accent-line" />原資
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
        height={170}
        selected={i}
        onSelect={setSel}
        pointLabels={h.map((x) => ymText(x.ym))}
        ariaLabel="月末の金融資産。濃い部分が運用中、薄い部分が原資。折れ線は含み益。棒をタップでその月の金額を表示"
      />
      <BarAxis months={h.map((x) => ({ year: Math.floor(x.ym / 100), month: x.ym % 100 }))} />
      <Legend
        items={[
          { label: "運用中", swatch: <span className="h-2.5 w-2.5 rounded-sm bg-accent" /> },
          { label: "原資", swatch: <span className="h-2.5 w-2.5 rounded-sm bg-accent-line" /> },
          { label: "含み益（別の目盛り）", swatch: <span className="h-[3px] w-3.5 bg-over-fill" /> },
        ]}
      />
      <span className="lbl -mt-1">棒をタップするとその月の金額を表示</span>
    </Card>
  );
}
