import Link from "next/link";

export default function AuthCodeError() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="text-2xl font-semibold">Sign-in failed</h1>
      <p className="max-w-md text-neutral-400">
        We couldn&apos;t complete the sign-in. This can happen if the OAuth
        redirect URL isn&apos;t configured correctly in Supabase, or the link
        expired. Please try again.
      </p>
      <Link
        href="/"
        className="rounded-lg bg-brand-600 px-4 py-2 font-medium text-white hover:bg-brand-500"
      >
        Back to sign in
      </Link>
    </div>
  );
}
