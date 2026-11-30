/** GET /api/invest → 投資の画面（金融資産・投資に回せるお金・これまでの推移） */
import { NextResponse } from "next/server";
import { getInvestData } from "@/lib/invest";

export async function GET() {
  try {
    return NextResponse.json({ data: await getInvestData() });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "取得に失敗しました" }, { status: 500 });
  }
}
