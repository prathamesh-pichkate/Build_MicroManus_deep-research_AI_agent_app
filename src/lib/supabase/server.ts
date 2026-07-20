import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { cookies } from "next/headers";

type CookieToSet = { name: string; value: string; options: CookieOptions };

// Server client bound to the incoming request's cookies. Use this inside
// Server Components, Route Handlers, and Server Actions. Respects RLS —
// it acts as the logged-in user, not an admin.
//
// Uses the getAll/setAll cookie interface (not the deprecated per-cookie
// get/set/remove) — the deprecated form calls set()/remove() once per
// cookie, and independently-recreating the response on each call can drop
// earlier cookies in the same batch (e.g. losing the refresh token while
// keeping the access token). Supabase's own docs call this out as a cause
// of random logouts and early session termination.
export function createClient() {
  const cookieStore = cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet: CookieToSet[]) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // Called from a Server Component without a mutable cookie jar.
            // Middleware handles the actual session refresh in that case.
          }
        },
      },
    }
  );
}
