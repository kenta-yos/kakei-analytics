/** GET /api/analysis/insurance → 給与明細の保険料・住民税の実績と、来年の見込み */
import { NextResponse } from "next/server";
import { getInsuranceData } from "@/lib/payroll";

export async function GET() {
  try {
    return NextResponse.json({ data: await getInsuranceData() });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "取得に失敗しました" }, { status: 500 });
  }
}
