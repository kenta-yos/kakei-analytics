/**
 * 特別経費B の予定（ルール）
 * POST   /api/special-b-plans        → 追加（body に id があれば更新）
 * DELETE /api/special-b-plans?id=1   → 削除
 */
import { NextRequest, NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { specialBPlans } from "@/lib/schema";

const validYm = (v: unknown) => typeof v === "number" && Number.isInteger(v) && v >= 200001 && v <= 299912 && v % 100 >= 1 && v % 100 <= 12;

export async function POST(req: NextRequest) {
  try {
    const b = await req.json();
    const itemName = String(b.itemName ?? "").trim();
    const amount = Math.round(Number(b.amount));
    const intervalMonths = Math.round(Number(b.intervalMonths));
    const kind = b.kind === "収入" ? "収入" : "支出";
    const endYm = intervalMonths === 0 || b.endYm === null || b.endYm === undefined ? null : Number(b.endYm);
    if (!itemName) return NextResponse.json({ error: "内容を入れてください" }, { status: 400 });
    if (!Number.isFinite(amount) || amount < 0) return NextResponse.json({ error: "金額が不正です" }, { status: 400 });
    if (!Number.isFinite(intervalMonths) || intervalMonths < 0 || intervalMonths > 120) {
      return NextResponse.json({ error: "繰り返しが不正です" }, { status: 400 });
    }
    if (!validYm(b.startYm)) return NextResponse.json({ error: "開始月が不正です" }, { status: 400 });
    if (endYm !== null && (!validYm(endYm) || endYm < b.startYm)) {
      return NextResponse.json({ error: "終了月は開始月より後にしてください" }, { status: 400 });
    }

    const values = { kind, itemName, amount, startYm: b.startYm as number, endYm, intervalMonths };
    if (b.id) {
      await db.update(specialBPlans).set({ ...values, updatedAt: sql`now()` }).where(eq(specialBPlans.id, Number(b.id)));
    } else {
      await db.insert(specialBPlans).values(values);
    }
    return NextResponse.json({ data: { ok: true } });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "保存に失敗しました" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const id = Number(req.nextUrl.searchParams.get("id"));
    if (!id) return NextResponse.json({ error: "id が必要です" }, { status: 400 });
    await db.delete(specialBPlans).where(eq(specialBPlans.id, id));
    return NextResponse.json({ data: { ok: true } });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "削除に失敗しました" }, { status: 500 });
  }
}
