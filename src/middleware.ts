import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const PUBLIC_PATHS = ["/", "/auth/callback", "/auth/auth-code-error"];

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request: { headers: request.headers } });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get(name: string) {
          return request.cookies.get(name)?.value;
        },
        set(name: string, value: string, options: CookieOptions) {
          request.cookies.set({ name, value, ...options });
          response = NextResponse.next({ request: { headers: request.headers } });
          response.cookies.set({ name, value, ...options });
        },
        remove(name: string, options: CookieOptions) {
          request.cookies.set({ name, value: "", ...options });
          response = NextResponse.next({ request: { headers: request.headers } });
          response.cookies.set({ name, value: "", ...options });
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const path = request.nextUrl.pathname;
  const isApiRoute = path.startsWith("/api/");
  const isPublic = PUBLIC_PATHS.includes(path) || path.startsWith("/api/stripe/webhook");

  // API routes handle their own auth (401/402 JSON) and credit gating
  // (consume_credit) — redirecting a fetch() here would turn a clean JSON
  // error into a followed redirect to an HTML page. Only gate page routes.
  if (!user && !isPublic && !isApiRoute) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    return NextResponse.redirect(url);
  }

  // Gate pages (never API routes) behind "unlocked", except the paywall itself.
  const needsUnlockCheck = user && !isPublic && !isApiRoute && path !== "/paywall";

  if (needsUnlockCheck) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("unlocked_at")
      .eq("user_id", user!.id)
      .maybeSingle();

    if (!profile?.unlocked_at) {
      const url = request.nextUrl.clone();
      url.pathname = "/paywall";
      return NextResponse.redirect(url);
    }
  }

  return response;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static, _next/image, favicon
     * - static assets
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
