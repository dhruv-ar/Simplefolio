"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/components/ui/cn";

export const navItems = [
  { href: "/compare", label: "Compare" },
  { href: "/watchlist", label: "Watchlist" },
  { href: "/learn", label: "Learn" },
] as const;

function Links({ pathname }: { pathname: string | null }) {
  return (
    <ul className="flex items-center gap-1 sm:gap-2">
      {navItems.map((item) => {
        const active = pathname === item.href || pathname?.startsWith(`${item.href}/`);
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "inline-flex h-11 items-center rounded-full px-2.5 text-[14px] font-medium transition-colors sm:px-3",
                active ? "text-ink" : "text-ink-2 hover:text-ink",
              )}
            >
              {item.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** Nav links with the current page marked. Reads the URL, so it sits inside Suspense. */
export function NavLinks() {
  return <Links pathname={usePathname()} />;
}

/** Same links with no page marked, used as the prerendered fallback. */
export function NavLinksFallback() {
  return <Links pathname={null} />;
}
