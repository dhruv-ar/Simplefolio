import { Suspense } from "react";
import Link from "next/link";
import { NavLinks, NavLinksFallback } from "./NavLinks";

export function SiteHeader() {
  return (
    <header className="border-line border-b">
      <nav
        aria-label="Main"
        className="max-w-page mx-auto flex h-14 w-full items-center justify-between px-4 sm:px-6"
      >
        <Link
          href="/"
          className="text-ink -ml-1 inline-flex h-11 items-center rounded-full px-1 text-[19px] font-bold tracking-[-0.03em]"
        >
          Plainly
        </Link>
        <Suspense fallback={<NavLinksFallback />}>
          <NavLinks />
        </Suspense>
      </nav>
    </header>
  );
}
