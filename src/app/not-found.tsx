import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <p className="max-w-md text-neutral-400">
        The page you&apos;re looking for doesn&apos;t exist or may have been moved.
      </p>
      <Link
        href="/chat"
        className="rounded-lg bg-brand-600 px-4 py-2 font-medium text-white hover:bg-brand-500"
      >
        Back to MicroManus
      </Link>
    </div>
  );
}
