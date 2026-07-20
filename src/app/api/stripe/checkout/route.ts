import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getStripe } from "@/lib/stripe";
import { UNLOCK_PRICE_USD } from "@/lib/billing";

export async function POST() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL!;
  const stripe = getStripe();

  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    payment_method_types: ["card"],
    line_items: [
      {
        price_data: {
          currency: "usd",
          product_data: {
            name: "MicroManus — 5 chat credits",
            description: "Unlocks the agent and grants 5 usage credits.",
          },
          unit_amount: UNLOCK_PRICE_USD * 100,
        },
        quantity: 1,
      },
    ],
    success_url: `${appUrl}/api/stripe/success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${appUrl}/paywall`,
    client_reference_id: user.id,
    metadata: { user_id: user.id },
  });

  const admin = createAdminClient();
  await admin.from("payments").insert({
    user_id: user.id,
    stripe_session_id: session.id,
    amount_cents: UNLOCK_PRICE_USD * 100,
    status: "pending",
  });

  return NextResponse.json({ url: session.url });
}
