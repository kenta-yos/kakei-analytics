/**
 * GET /api/analysis/trend?range=24             → カテゴリ別の月次推移
 * GET /api/analysis/trend?range=24&category=食費 → 1カテゴリの月次推移と、項目名ごとの内訳
 */
import { NextRequest, NextResponse } from "next/server";
import { getTrendData, getTrendDetail, TREND_RANGES } from "@/lib/analysis";

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const r = Number(sp.get("range"));
    const range = (TREND_RANGES as readonly number[]).includes(r) ? r : 12;
    const category = sp.get("category");
    const data = category ? await getTrendDetail(category, range) : await getTrendData(range);
    return NextResponse.json({ data });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "取得に失敗しました" }, { status: 500 });
  }
}
