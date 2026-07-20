import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getStripe } from "@/lib/stripe";
import { CREDITS_PER_UNLOCK } from "@/lib/billing";

// Fires when Stripe redirects the browser back after checkout. This gives
// the user instant feedback; the webhook below is the durable source of
// truth in case the browser never returns here (e.g. tab closed).
export async function GET(request: NextRequest) {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL!;
  const sessionId = request.nextUrl.searchParams.get("session_id");

  if (!sessionId) {
    return NextResponse.redirect(`${appUrl}/paywall`);
  }

  const stripe = getStripe();
  const session = await stripe.checkout.sessions.retrieve(sessionId);

  if (session.payment_status !== "paid") {
    return NextResponse.redirect(`${appUrl}/paywall`);
  }

  const userId = session.metadata?.user_id || (session.client_reference_id ?? undefined);
  if (!userId) {
    return NextResponse.redirect(`${appUrl}/paywall`);
  }

  const admin = createAdminClient();

  const { data: payment } = await admin
    .from("payments")
    .select("status")
    .eq("stripe_session_id", sessionId)
    .maybeSingle();

  if (payment && payment.status !== "completed") {
    await admin
      .from("payments")
      .update({ status: "completed" })
      .eq("stripe_session_id", sessionId);
    await admin.rpc("grant_credits", { p_user_id: userId, p_amount: CREDITS_PER_UNLOCK });
  }

  return NextResponse.redirect(`${appUrl}/chat`);
}
