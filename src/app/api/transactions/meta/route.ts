/** GET /api/transactions/meta → 明細検索の選択肢（カテゴリ・年） */
import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { sortCategories } from "@/lib/categories";

export async function GET() {
  try {
    const [cats, years] = await Promise.all([
      db.execute(sql`SELECT DISTINCT category FROM transactions WHERE category IS NOT NULL`),
      db.execute(sql`SELECT DISTINCT year FROM transactions ORDER BY year DESC`),
    ]);
    return NextResponse.json({
      data: {
        categories: sortCategories(cats.rows.map((r) => String(r.category))),
        years: years.rows.map((r) => Number(r.year)),
      },
    });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "取得に失敗しました" }, { status: 500 });
  }
}
