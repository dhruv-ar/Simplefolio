import Link from "next/link";
import { Search } from "@/components/home/Search";
import { WatchlistRows } from "@/components/home/WatchlistRows";

const POPULAR = [
  { ticker: "NVDA", name: "NVIDIA" },
  { ticker: "AAPL", name: "Apple" },
  { ticker: "TSLA", name: "Tesla" },
  { ticker: "MSFT", name: "Microsoft" },
  { ticker: "AMZN", name: "Amazon" },
];

export default function Home() {
  return (
    <div className="flex flex-col items-center pt-20 pb-24 text-center sm:pt-32">
      <h1 className="headline-hero max-w-[14ch]">Stocks, explained plainly.</h1>
      <p className="text-ink-2 mt-5 max-w-[34ch] text-[19px] leading-snug sm:text-[21px]">
        Type a company. Get a calm, honest answer in plain English.
      </p>
      <div className="mt-10 flex w-full justify-center">
        <Search autoFocus />
      </div>

      <section aria-labelledby="popular-title" className="mt-10">
        <h2 id="popular-title" className="eyebrow mb-3">
          Popular right now
        </h2>
        <ul className="flex flex-wrap justify-center gap-2">
          {POPULAR.map((p) => (
            <li key={p.ticker}>
              <Link
                href={`/s/${p.ticker}`}
                className="border-line-strong text-ink hover:bg-surface-2 inline-flex h-11 items-center rounded-full border px-5 text-[15px] font-semibold transition-colors"
              >
                {p.ticker}
                <span className="sr-only">, {p.name}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section aria-label="Your watchlist" className="mt-14 w-full max-w-[720px]">
        <WatchlistRows />
      </section>
    </div>
  );
}
