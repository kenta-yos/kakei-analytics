"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import AnalysisHeader from "@/components/analysis/AnalysisHeader";
import { Card, ErrorBox, Loading, Page, Segmented, Skeleton, useApi } from "@/components/ui/kit";
import { CloseIcon } from "@/components/ui/icons";
import { num } from "@/lib/format";

const PAGE_SIZE = 50;

type Tx = {
  id: number;
  date: string;
  type: string;
  category: string;
  itemName: string | null;
  memo: string | null;
  assetName: string | null;
  expenseAmount: number;
  incomeAmount: number;
};

type Result = { data: Tx[]; total: number; sumExpense: number; sumIncome: number };
type Meta = { categories: string[]; years: number[] };
type Kind = "" | "支出" | "収入";
type Sort = "date" | "amount";

export default function SearchPage() {
  return (
    <Suspense fallback={<Page><Loading /></Page>}>
      <Search />
    </Suspense>
  );
}

function Search() {
  const sp = useSearchParams();
  const router = useRouter();
  const meta = useApi<Meta>("/api/transactions/meta");

  const [keyword, setKeyword] = useState(sp.get("keyword") ?? "");
  const [debounced, setDebounced] = useState(keyword);
  const [category, setCategory] = useState(sp.get("category") ?? "");
  const [year, setYear] = useState(sp.get("year") ?? "");
  const [month, setMonth] = useState(sp.get("month") ?? "");
  const [kind, setKind] = useState<Kind>((sp.get("type") as Kind) ?? "");
  const [sort, setSort] = useState<Sort>(sp.get("sort") === "amount" ? "amount" : "date");

  const [result, setResult] = useState<Result | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(keyword.trim()), 350);
    return () => clearTimeout(t);
  }, [keyword]);

  const query = (() => {
    const q = new URLSearchParams();
    if (debounced) q.set("keyword", debounced);
    if (category) q.set("category", category);
    if (year) q.set("year", year);
    if (year && month) q.set("month", month);
    if (kind) q.set("type", kind);
    if (sort === "amount") q.set("sort", "amount");
    return q.toString();
  })();

  // 条件を URL に残す（戻ったときに同じ検索を開けるように）
  useEffect(() => {
    router.replace(`/analysis/search${query ? `?${query}` : ""}`, { scroll: false });
  }, [query, router]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch(`/api/transactions?${query}&page=${page}&limit=${PAGE_SIZE}`)
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error ?? "取得に失敗しました");
        return j as Result;
      })
      .then((j) => {
        if (cancelled) return;
        setResult((prev) => (page === 1 || !prev ? j : { ...j, data: [...prev.data, ...j.data] }));
      })
      .catch((e) => !cancelled && setError(e instanceof Error ? e.message : "取得に失敗しました"))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [query, page]);

  // 条件が変わったら1ページ目から
  useEffect(() => {
    setPage(1);
  }, [query]);

  const select = "h-11 w-full min-w-0 rounded-[10px] border border-field bg-card px-2.5 text-[14px] text-ink outline-none focus:border-accent";
  const filtered = Boolean(debounced || category || year || kind);

  return (
    <Page>
      <AnalysisHeader title="明細を検索" />

      <Card className="flex flex-col gap-2.5">
        <div className="relative">
          <input
            type="search"
            inputMode="search"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="内容・メモで検索（例: 小町食堂）"
            aria-label="内容・メモで検索"
            className="h-12 w-full rounded-[10px] border border-field bg-card pl-3 pr-11 text-[15px] outline-none focus:border-accent focus:ring-2 focus:ring-accent"
          />
          {keyword && (
            <button
              type="button"
              aria-label="キーワードを消す"
              onClick={() => setKeyword("")}
              className="absolute right-0 top-0 flex h-12 w-11 items-center justify-center text-sub"
            >
              <CloseIcon size={18} />
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <select aria-label="カテゴリ" className={select} value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">すべてのカテゴリ</option>
            {meta.data?.categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
            {category && !meta.data?.categories.includes(category) && <option value={category}>{category}</option>}
          </select>
          <div className="grid grid-cols-2 gap-1.5">
            <select
              aria-label="年"
              className={select}
              value={year}
              onChange={(e) => {
                setYear(e.target.value);
                if (!e.target.value) setMonth("");
              }}
            >
              <option value="">全期間</option>
              {(meta.data?.years ?? (year ? [Number(year)] : [])).map((y) => (
                <option key={y} value={y}>
                  {y}年
                </option>
              ))}
            </select>
            <select aria-label="月" className={select} value={month} disabled={!year} onChange={(e) => setMonth(e.target.value)}>
              <option value="">全月</option>
              {Array.from({ length: 12 }, (_, i) => (
                <option key={i + 1} value={i + 1}>
                  {i + 1}月
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Segmented
            options={[
              { value: "" as Kind, label: "すべて" },
              { value: "支出" as Kind, label: "支出" },
              { value: "収入" as Kind, label: "収入" },
            ]}
            value={kind}
            onChange={setKind}
          />
          <Segmented
            options={[
              { value: "date" as Sort, label: "新しい順" },
              { value: "amount" as Sort, label: "金額順" },
            ]}
            value={sort}
            onChange={setSort}
          />
        </div>
        {filtered && (
          <button
            type="button"
            className="self-start text-[13px] text-accent"
            onClick={() => {
              setKeyword("");
              setCategory("");
              setYear("");
              setMonth("");
              setKind("");
            }}
          >
            条件をすべて解除
          </button>
        )}
      </Card>

      {error && <ErrorBox message={error} />}

      <Card className="flex flex-col">
        {result ? (
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 pb-2">
            <span className="text-sm font-bold">{num(result.total)}件</span>
            <span className="text-[13px] text-sub">
              支出 <span className="font-bold text-ink">¥{num(result.sumExpense)}</span>
              {result.sumIncome > 0 && (
                <>
                  {" "}
                  · 収入 <span className="font-bold text-accent">¥{num(result.sumIncome)}</span>
                </>
              )}
            </span>
          </div>
        ) : (
          <Skeleton className="mb-2 h-4 w-1/3" />
        )}

        {result?.data.length === 0 && !loading && <p className="border-t border-line2 py-4 text-sm text-sub">見つかりませんでした。</p>}
        {result?.data.map((t) => (
          <TxRow key={t.id} t={t} onCategory={(c) => setCategory(c)} />
        ))}

        {loading && (
          <div className="flex flex-col gap-2 border-t border-line2 py-3" role="status" aria-label="読み込み中">
            <Skeleton className="h-3.5 w-full" />
            <Skeleton className="h-3.5 w-5/6" />
          </div>
        )}
        {result && !loading && result.data.length < result.total && (
          <button type="button" className="min-h-11 border-t border-line2 text-[13px] text-accent" onClick={() => setPage((p) => p + 1)}>
            さらに表示（残り {num(result.total - result.data.length)}件）
          </button>
        )}
      </Card>
    </Page>
  );
}

function TxRow({ t, onCategory }: { t: Tx; onCategory: (c: string) => void }) {
  const income = t.incomeAmount > 0 && t.expenseAmount === 0;
  const amount = income ? t.incomeAmount : t.expenseAmount;
  const transfer = t.type === "振替" || t.category === "振替";
  return (
    <div className="flex gap-3 border-t border-line2 py-2.5">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex items-baseline gap-2">
          <span className="shrink-0 text-xs text-sub">{t.date.replaceAll("-", "/")}</span>
          <span className="min-w-0 truncate text-[14px]">{t.itemName || "（内容なし）"}</span>
        </div>
        <div className="flex min-w-0 items-center gap-1.5 text-xs text-sub">
          <button type="button" onClick={() => onCategory(t.category)} className="shrink-0 rounded-full bg-line2 px-2 py-0.5 text-ink2">
            {t.category}
          </button>
          {t.assetName && <span className="shrink-0">{t.assetName}</span>}
          {t.memo && <span className="min-w-0 truncate">· {t.memo}</span>}
        </div>
      </div>
      <span className={`shrink-0 self-center text-[14px] font-bold ${transfer ? "text-sub" : income ? "text-accent" : "text-ink"}`}>
        {income ? "+" : ""}¥{num(amount)}
      </span>
    </div>
  );
}
