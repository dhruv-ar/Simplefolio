"use client";

import { useState } from "react";
import { ChartFrame, TableHeatmap } from "@/components/charts";
import { Card, Expander, InfoTip } from "@/components/ui";
import { formatCompactMoney, formatMoney, formatMultiple, formatPct } from "@/lib/format";
import type { Details, Summary } from "@/lib/types";
import { useApi } from "@/lib/useApi";
import { ErrorNote, StatList, TextSkeleton, Unavailable } from "./shared";
import { PriceChartBlock } from "./VitalCharts";

const pct0 = (v: number) => formatPct(v, { digits: 0 });
const pct1 = (v: number) => formatPct(v, { digits: 1, sign: true });
const orDash = (v: number | null, f: (n: number) => string) => (v === null ? "–" : f(v));

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-10 first:mt-2">
      <h3 className="headline-3 mb-4">{title}</h3>
      {children}
    </section>
  );
}

function Table({
  head,
  rows,
  caption,
}: {
  head: string[];
  rows: (string | React.ReactNode)[][];
  caption: string;
}) {
  return (
    <div className="-mx-1 overflow-x-auto px-1">
      <table className="tabular w-full min-w-[440px] border-collapse text-[14px]">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {head.map((h, i) => (
              <th
                key={h}
                scope="col"
                className={`text-ink-3 border-line border-b py-2 font-medium ${i === 0 ? "text-left" : "text-right"}`}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((cell, j) =>
                j === 0 ? (
                  <th
                    key={j}
                    scope="row"
                    className="text-ink border-line border-b py-2.5 pr-3 text-left font-medium"
                  >
                    {cell}
                  </th>
                ) : (
                  <td key={j} className="text-ink border-line border-b py-2.5 pl-3 text-right">
                    {cell}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Body({ s }: { s: Summary }) {
  const { data: d, error, retry } = useApi<Details>(`stock/${s.ticker}/details`);
  if (error) return <ErrorNote message={error} onRetry={retry} />;
  if (!d) return <TextSkeleton lines={6} />;
  const dcf = d.dcf;
  const v = d.validation;
  return (
    <div>
      <Block title="Full price chart">
        <Card>
          <PriceChartBlock ticker={s.ticker} name={s.name} />
        </Card>
      </Block>

      <Block title="Key numbers">
        <StatList stats={d.stats} />
      </Block>

      {d.multiples.some((m) => m.current !== null) ? (
        <Block title="Price compared with its past and with similar companies">
          <Table
            caption="Price measures compared with the stock's own five-year middle value and similar companies"
            head={["Measure", "Today", "Its usual", "Similar companies"]}
            rows={d.multiples
              .filter((m) => m.current !== null)
              .map((m) => [
                <InfoTip key={m.key} term={m.key}>
                  {m.label}
                </InfoTip>,
                orDash(m.current, formatMultiple),
                orDash(m.own_median, formatMultiple),
                orDash(m.peer_median, formatMultiple),
              ])}
          />
        </Block>
      ) : null}

      {d.peers.length > 1 ? (
        <Block title="Similar companies">
          <Table
            caption="Comparison with similar companies"
            head={["Company", "Value", "Price vs. profits", "Sales growth", "Profit margin"]}
            rows={d.peers.map((p) => [
              <span key={p.ticker} className={p.is_self ? "font-bold" : ""}>
                {p.name}
              </span>,
              orDash(p.market_cap, formatCompactMoney),
              orDash(p.pe !== null && p.pe > 0 ? p.pe : null, formatMultiple),
              orDash(p.growth, pct0),
              orDash(p.margin, pct0),
            ])}
          />
        </Block>
      ) : null}

      {dcf ? (
        <Block title="How we estimate what it is worth">
          {dcf.unavailable !== undefined ? (
            <Unavailable>{dcf.unavailable}</Unavailable>
          ) : (
            <>
              <p className="text-ink-2 mb-4 max-w-[62ch] text-[15px] leading-snug">
                We project the cash the business could earn over the next ten years, with growth
                slowing each year, and work out what that future cash is worth today. Our estimate
                is {formatMoney(dcf.fair_value)} a share, and anywhere from {formatMoney(dcf.low)}{" "}
                to {formatMoney(dcf.high)} is reasonable. Estimates like this are rough and lean
                cautious.
              </p>
              <StatList stats={dcf.assumptions} />
              <Card className="mt-6">
                <ChartFrame headline={dcf.sensitivity.headline} explain="dcf" expandable={false}>
                  <TableHeatmap
                    rowLabels={dcf.sensitivity.growth.map((g) => pct0(g))}
                    colLabels={dcf.sensitivity.discount_rate.map((r) =>
                      formatPct(r, { digits: 1 }),
                    )}
                    values={dcf.sensitivity.values.map((row) => row.map((x) => x ?? 0))}
                    rowTitle="Growth in year 1"
                    colTitle="Yearly return investors require"
                    format={(x) => (x > 0 ? formatMoney(x, { cents: x < 20 }) : "–")}
                    reference={dcf.price}
                    highlight={{ row: 2, col: 2 }}
                    caption={`Green cells are above today's price of ${formatMoney(dcf.price)}. The outlined cell is our main estimate.`}
                    ariaLabel="What the stock would be worth under different growth and return assumptions"
                  />
                </ChartFrame>
              </Card>
            </>
          )}
        </Block>
      ) : null}

      <Block title="How the Plainly Score adds up">
        <Table
          caption="Score for each vital sign and how much it counts"
          head={["Vital sign", "Score", "Counts for"]}
          rows={d.score.parts.map((p) => [
            p.name,
            p.score === null ? "Not available" : String(Math.round(p.score)),
            pct0(p.weight),
          ])}
        />
        <p className="text-ink-3 mt-3 text-[13px] leading-snug">
          The score is a weighted average of the available vital signs. A few plain rules can then
          lower the verdict, for example when the price is very high or the ride is very bumpy.
        </p>
      </Block>

      <Block title="How well do our models hold up?">
        {v ? (
          <div className="space-y-6">
            <div>
              <h4 className="text-ink text-[16px] font-semibold">Price ranges</h4>
              <p className="text-ink-2 mt-1 max-w-[62ch] text-[15px] leading-snug">
                {v.forecast.text}
              </p>
              <div className="mt-3">
                <Table
                  caption="How often real prices landed inside the forecast ranges"
                  head={[
                    "Method",
                    "Ahead",
                    "Past forecasts",
                    "Inside the 80% range",
                    "Inside the 50% range",
                  ]}
                  rows={v.forecast.rows.map((r) => [
                    r.label,
                    r.horizon_days === 21 ? "1 month" : "3 months",
                    r.forecasts.toLocaleString("en-US"),
                    pct0(r.inside_80_range),
                    pct0(r.inside_50_range),
                  ])}
                />
              </div>
              {d.forecast_test ? (
                <p className="text-ink-3 mt-3 text-[13px] leading-snug">
                  For {s.name} we use the method that did best on its own history:{" "}
                  {d.forecast_test.methods.find((m) => m.used)?.label.toLowerCase()}.
                </p>
              ) : null}
            </div>
            <div>
              <h4 className="text-ink text-[16px] font-semibold">The Plainly Score</h4>
              <p className="text-ink-2 mt-1 max-w-[62ch] text-[15px] leading-snug">
                {v.score.text}
              </p>
              <div className="mt-3">
                <Table
                  caption="Average return above the S&P 500 after a high, middle or low score"
                  head={["Looking ahead", "High scores", "Middle", "Low scores"]}
                  rows={v.score.rows.map((r) => [
                    `${r.months} months`,
                    pct1(r.high),
                    pct1(r.middle),
                    pct1(r.low),
                  ])}
                />
              </div>
              <p className="text-ink-3 mt-3 text-[13px] leading-snug">
                Average return above the S&amp;P 500, {v.score.period}, {v.stocks} large companies.
                Covers the price-based {pct0(v.score.share_of_score)} of the score.
              </p>
            </div>
            <div>
              <h4 className="text-ink text-[16px] font-semibold">What it is worth</h4>
              <p className="text-ink-2 mt-1 max-w-[62ch] text-[15px] leading-snug">
                {v.valuation.text}
              </p>
            </div>
            <ul className="text-ink-3 list-disc space-y-1 pl-5 text-[13px] leading-snug">
              {v.limits.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          </div>
        ) : (
          <Unavailable>We do not have test results to show yet.</Unavailable>
        )}
      </Block>

      <p className="text-ink-3 mt-8 text-[13px]">
        Worked out{" "}
        {new Date(d.computed_at).toLocaleString("en-US", {
          dateStyle: "medium",
          timeStyle: "short",
        })}
        . Prices can be delayed by 15 minutes or more.
      </p>
    </div>
  );
}

export function DetailsSection({ s }: { s: Summary }) {
  const [open, setOpen] = useState(false);
  return (
    <Expander
      label="Details for the curious"
      openLabel="Hide details"
      variant="row"
      open={open}
      onOpenChange={setOpen}
    >
      {open ? <Body s={s} /> : null}
    </Expander>
  );
}
