/**
 * GET  /api/invest                    → 投資の画面（金融資産・投資に回せるお金・見込み・貯蓄（投信）の振替）
 * POST /api/invest { movedYear }      → 貯蓄（投信）を何年分まで移したかを記録（null で取り消し）
 */
import { NextRequest, NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { getInvestData } from "@/lib/invest";

export async function GET() {
  try {
    return NextResponse.json({ data: await getInvestData() });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "取得に失敗しました" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const b = await req.json();
    const movedYear = b.movedYear === null ? null : Number(b.movedYear);
    if (movedYear !== null && (!Number.isInteger(movedYear) || movedYear < 2000 || movedYear > 2999)) {
      return NextResponse.json({ error: "年が不正です" }, { status: 400 });
    }
    await db.execute(sql`UPDATE fire_settings SET savings_moved_year = ${movedYear}, updated_at = now() WHERE id = 1`);
    return NextResponse.json({ data: { ok: true } });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "保存に失敗しました" }, { status: 500 });
  }
}
