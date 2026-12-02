import type { Metadata } from "next";
import { ChartGallery } from "@/components/design/ChartGallery";

// Hidden review page: every chart and UI primitive with sample data.
export const metadata: Metadata = {
  title: "Chart kit",
  robots: { index: false, follow: false },
};

export default function DesignChartsPage() {
  return <ChartGallery />;
}
