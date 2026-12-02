import { ArrowLeft } from "lucide-react";
import Link from "next/link";

export function BackToFeedLink() {
  return (
    <Link
      href="/"
      className="inline-flex min-h-9 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-50 focus-visible:outline-emerald-600 dark:text-emerald-400 dark:hover:bg-emerald-400/10"
    >
      <ArrowLeft aria-hidden="true" className="h-4 w-4" />
      Voltar ao feed
    </Link>
  );
}
