import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getStripe } from "@/lib/stripe";
import { CREDITS_PER_UNLOCK } from "@/lib/billing";
import type Stripe from "stripe";

export async function POST(request: NextRequest) {
  const stripe = getStripe();
  const body = await request.text();
  const signature = request.headers.get("stripe-signature");
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!signature || !webhookSecret) {
    return NextResponse.json({ error: "Missing signature" }, { status: 400 });
  }

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, signature, webhookSecret);
  } catch (err) {
    return NextResponse.json(
      { error: `Webhook signature verification failed: ${(err as Error).message}` },
      { status: 400 }
    );
  }

  if (event.type === "checkout.session.completed") {
    const session = event.data.object as Stripe.Checkout.Session;
    const userId = session.metadata?.user_id || (session.client_reference_id ?? undefined);

    if (userId) {
      const admin = createAdminClient();
      const { data: payment } = await admin
        .from("payments")
        .select("status")
        .eq("stripe_session_id", session.id)
        .maybeSingle();

      if (!payment || payment.status !== "completed") {
        await admin
          .from("payments")
          .update({ status: "completed" })
          .eq("stripe_session_id", session.id);
        await admin.rpc("grant_credits", { p_user_id: userId, p_amount: CREDITS_PER_UNLOCK });
      }
    }
  }

  return NextResponse.json({ received: true });
}
