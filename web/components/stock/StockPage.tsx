import { Card, Icon } from "@/components/ui";
import type { Summary } from "@/lib/types";
import { DetailsSection } from "./DetailsSection";
import { ForecastSection } from "./Forecast";
import { StickyBar, StockHeader } from "./Header";
import { NewsSection } from "./News";
import { Section } from "./shared";
import { VerdictCard } from "./VerdictCard";
import { VitalSigns } from "./VitalSigns";
import { WhatIfSection } from "./WhatIf";

function ComingUp({ s }: { s: Summary }) {
  const { earnings, dividend } = s.coming_up;
  if (!earnings && !dividend) return null;
  return (
    <Section id="coming-up" title="Coming up">
      <div className="grid gap-4 sm:grid-cols-2">
        {earnings ? (
          <Card padding="md" className="flex gap-4">
            <Icon name="calendar" size={22} className="text-ink-3 mt-0.5 shrink-0" />
            <p className="text-ink text-[16px] leading-snug">{earnings.text}</p>
          </Card>
        ) : null}
        {dividend ? (
          <Card padding="md" className="flex gap-4">
            <Icon name="clock" size={22} className="text-ink-3 mt-0.5 shrink-0" />
            <p className="text-ink text-[16px] leading-snug">{dividend.text}</p>
          </Card>
        ) : null}
      </div>
    </Section>
  );
}

/** The stock page, top to bottom in the order of the product brief (A to I). */
export function StockPage({ s }: { s: Summary }) {
  return (
    <article className="pb-16">
      <StickyBar s={s} />
      <StockHeader s={s} />
      {s.notice ? (
        <p
          role="status"
          className="bg-amber-tint text-ink mt-5 flex gap-3 rounded-2xl px-5 py-4 text-[15px] leading-snug"
        >
          <Icon name="info" size={18} className="text-amber-text mt-0.5 shrink-0" />
          {s.notice}
        </p>
      ) : null}
      <VerdictCard s={s} />
      <div id="stock-header-end" aria-hidden="true" />

      <Section id="vital-signs" title="Five vital signs">
        <VitalSigns s={s} />
      </Section>

      <Section id="forecast" title="Where could it go?">
        <ForecastSection s={s} />
      </Section>

      <Section id="what-if" title="What if I had invested?">
        <WhatIfSection s={s} />
      </Section>

      <ComingUp s={s} />

      <Section id="news" title="In the news">
        <NewsSection s={s} />
      </Section>

      <div id="details-anchor" className="py-6">
        <DetailsSection s={s} />
      </div>
    </article>
  );
}
