import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { StockPage } from "@/components/stock/StockPage";
import { Card, Skeleton, SkeletonText } from "@/components/ui";
import { getSummary } from "@/lib/api";

type Props = PageProps<"/s/[ticker]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await connection();
  const { ticker } = await params;
  const result = await getSummary(ticker.toUpperCase());
  if (!result.ok) return { title: "Stock not found" };
  const s = result.data;
  const title = `${s.name} (${s.ticker}): ${s.verdict.label}`;
  return {
    title,
    description: s.verdict.headline,
    openGraph: { title, description: s.verdict.headline, type: "article" },
    twitter: { card: "summary_large_image", title, description: s.verdict.headline },
  };
}

function StockSkeleton() {
  return (
    <div className="pt-8 pb-16 sm:pt-12" role="status" aria-label="Loading stock">
      <div className="flex items-center gap-4">
        <Skeleton width={48} height={48} radius={16} />
        <div>
          <Skeleton width={180} height={28} />
          <div className="mt-2">
            <Skeleton width={90} height={14} />
          </div>
        </div>
      </div>
      <div className="mt-6">
        <Skeleton width={200} height={52} />
      </div>
      <Card className="mt-8">
        <Skeleton width={220} height={36} radius="full" />
        <div className="mt-5 max-w-[520px]">
          <SkeletonText lines={3} />
        </div>
        <div className="mt-8">
          <Skeleton width="100%" height={96} radius={16} />
        </div>
      </Card>
      <div className="mt-10 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} width="100%" height={230} radius={22} />
        ))}
      </div>
      <span className="sr-only">Loading</span>
    </div>
  );
}

function NotFound({
  ticker,
  message,
  missing,
}: {
  ticker: string;
  message: string;
  missing: boolean;
}) {
  return (
    <section className="flex flex-col items-center py-24 text-center">
      <h1 className="headline-2 max-w-[20ch]">
        {missing ? `We could not find "${ticker.slice(0, 12)}"` : "We could not load this stock"}
      </h1>
      <p className="text-ink-2 mt-4 max-w-[40ch] text-[17px]">
        {missing ? "Check the spelling, or search by company name." : message}
      </p>
      <Link
        href="/"
        className="bg-ink text-bg mt-8 inline-flex h-12 items-center rounded-full px-6 text-[16px] font-semibold"
      >
        Search for a stock
      </Link>
    </section>
  );
}

async function Content({ params }: { params: Props["params"] }) {
  // Prices change all day, so this part is always rendered at request time and
  // never stored as a finished page.
  await connection();
  const { ticker } = await params;
  const symbol = decodeURIComponent(ticker).toUpperCase();
  const result = await getSummary(symbol);
  if (!result.ok) {
    return <NotFound ticker={symbol} message={result.message} missing={result.status === 404} />;
  }
  return <StockPage s={result.data} />;
}

export default function Page({ params }: Props) {
  return (
    <Suspense fallback={<StockSkeleton />}>
      <Content params={params} />
    </Suspense>
  );
}
