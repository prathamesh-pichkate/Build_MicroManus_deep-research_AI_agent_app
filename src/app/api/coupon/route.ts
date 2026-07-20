import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { COUPON_CODE, CREDITS_PER_UNLOCK } from "@/lib/billing";

export async function POST(request: Request) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  const body = await request.json().catch(() => ({}));
  const code = typeof body.code === "string" ? body.code.trim() : "";

  if (code !== COUPON_CODE) {
    return NextResponse.json({ error: "Invalid coupon code" }, { status: 400 });
  }

  const admin = createAdminClient();

  const { error: redemptionError } = await admin
    .from("coupon_redemptions")
    .insert({ user_id: user.id, code });

  if (redemptionError) {
    if (redemptionError.code === "23505") {
      return NextResponse.json(
        { error: "You've already redeemed this coupon" },
        { status: 400 }
      );
    }
    return NextResponse.json({ error: "Could not redeem coupon" }, { status: 500 });
  }

  const { error: grantError } = await admin.rpc("grant_credits", {
    p_user_id: user.id,
    p_amount: CREDITS_PER_UNLOCK,
  });

  if (grantError) {
    return NextResponse.json({ error: "Could not grant credits" }, { status: 500 });
  }

  return NextResponse.json({ ok: true, credits: CREDITS_PER_UNLOCK });
}
