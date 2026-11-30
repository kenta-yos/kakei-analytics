/**
 * 売却して確定した投資の損益
 * POST   /api/realized-gains        → 追加（body に id があれば更新）
 * DELETE /api/realized-gains?id=1   → 削除
 */
import { NextRequest, NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { realizedGains } from "@/lib/schema";

export async function POST(req: NextRequest) {
  try {
    const b = await req.json();
    const itemName = String(b.itemName ?? "").trim();
    const soldYm = Number(b.soldYm);
    const buyAmount = Math.round(Number(b.buyAmount));
    const sellAmount = Math.round(Number(b.sellAmount));
    if (!itemName) return NextResponse.json({ error: "商品名を入れてください" }, { status: 400 });
    if (!Number.isInteger(soldYm) || soldYm < 200001 || soldYm > 299912 || soldYm % 100 < 1 || soldYm % 100 > 12) {
      return NextResponse.json({ error: "売った月が不正です" }, { status: 400 });
    }
    if (!Number.isFinite(buyAmount) || !Number.isFinite(sellAmount) || buyAmount < 0 || sellAmount < 0) {
      return NextResponse.json({ error: "金額が不正です" }, { status: 400 });
    }
    const values = { itemName, soldYm, buyAmount, sellAmount, memo: b.memo ? String(b.memo) : null };
    if (b.id) {
      await db.update(realizedGains).set({ ...values, updatedAt: sql`now()` }).where(eq(realizedGains.id, Number(b.id)));
    } else {
      await db.insert(realizedGains).values(values);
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
    await db.delete(realizedGains).where(eq(realizedGains.id, id));
    return NextResponse.json({ data: { ok: true } });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "削除に失敗しました" }, { status: 500 });
  }
}
