import { toneIcon, toneText, toneTint, type IconName, type Tone } from "@/lib/tone";
import { cn } from "./cn";
import { Icon } from "./Icon";

export interface StatusPillProps {
  tone: Tone;
  /** The status word. A pill always carries a word, never color alone. */
  children: React.ReactNode;
  /** Override the default icon for this tone, or pass false to hide it. */
  icon?: IconName | false;
  size?: "sm" | "md" | "lg";
  /** Let a long label wrap onto two lines in tight spaces (tables, phone widths). */
  wrap?: boolean;
  className?: string;
}

const sizes = {
  sm: { h: "h-6", cls: "gap-1 px-2 text-[12px]", icon: 12 },
  md: { h: "h-7", cls: "gap-1.5 px-2.5 text-[13px]", icon: 14 },
  lg: { h: "h-9", cls: "gap-2 px-3.5 text-[15px]", icon: 16 },
} as const;

export function StatusPill({
  tone,
  children,
  icon,
  size = "md",
  wrap = false,
  className,
}: StatusPillProps) {
  const s = sizes[size];
  const name = icon === undefined ? toneIcon[tone] : icon;
  return (
    <span
      className={cn(
        "inline-flex items-center font-semibold",
        wrap
          ? "min-w-0 rounded-[14px] py-1 text-left leading-[1.15]"
          : `shrink-0 rounded-full whitespace-nowrap ${s.h}`,
        s.cls,
        className,
      )}
      style={{ background: toneTint(tone), color: toneText(tone) }}
    >
      {name ? <Icon name={name} size={s.icon} strokeWidth={2.2} /> : null}
      <span>{children}</span>
    </span>
  );
}
