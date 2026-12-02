import type { IconName } from "@/lib/tone";

const paths: Record<IconName, React.ReactNode> = {
  check: <path d="M4.5 10.5l3.5 3.5 7.5-8" />,
  arrowUpRight: <path d="M6 14l8-8M7.5 6H14v6.5" />,
  alert: (
    <>
      <path d="M10 6.2v4.6" />
      <path d="M10 13.8v.1" />
    </>
  ),
  x: <path d="M5.5 5.5l9 9M14.5 5.5l-9 9" />,
  minus: <path d="M5 10h10" />,
  info: (
    <>
      <circle cx="10" cy="10" r="7.25" />
      <path d="M10 9.2v4.3" />
      <path d="M10 6.5v.1" />
    </>
  ),
  arrowUp: <path d="M10 15.5v-11M5.5 9L10 4.5 14.5 9" />,
  arrowDown: <path d="M10 4.5v11M5.5 11l4.5 4.5 4.5-4.5" />,
  arrowRight: <path d="M4.5 10h11M11 5.5l4.5 4.5-4.5 4.5" />,
  chevronDown: <path d="M5.5 7.75L10 12.25l4.5-4.5" />,
  expand: <path d="M11.5 4.5h4v4M8.5 15.5h-4v-4M15.5 4.5l-4.75 4.75M4.5 15.5l4.75-4.75" />,
  close: <path d="M5 5l10 10M15 5L5 15" />,
  clock: (
    <>
      <circle cx="10" cy="10" r="7.25" />
      <path d="M10 6v4.2l2.8 1.8" />
    </>
  ),
  calendar: (
    <>
      <rect x="3.5" y="4.5" width="13" height="12" rx="2.5" />
      <path d="M3.5 8.5h13M7 3v3M13 3v3" />
    </>
  ),
  star: <path d="M10 3.2l2.1 4.3 4.7.7-3.4 3.3.8 4.7-4.2-2.2-4.2 2.2.8-4.7-3.4-3.3 4.7-.7z" />,
  share: (
    <path d="M10 12.5v-9M6.5 6.5L10 3l3.5 3.5M4.5 10.5v4.25c0 .97.78 1.75 1.75 1.75h7.5c.97 0 1.75-.78 1.75-1.75V10.5" />
  ),
  search: (
    <>
      <circle cx="9" cy="9" r="5.25" />
      <path d="M13 13l3.5 3.5" />
    </>
  ),
  plus: <path d="M10 4.5v11M4.5 10h11" />,
};

export interface IconProps {
  name: IconName;
  /** Pixel size of the square icon. Default 16. */
  size?: number;
  /** Stroke width in the 20px grid. Default 1.8. */
  strokeWidth?: number;
  className?: string;
  /** Accessible name. Omit for decorative icons (the default). */
  title?: string;
}

export function Icon({ name, size = 16, strokeWidth = 1.8, className, title }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
      style={{ flexShrink: 0 }}
    >
      {paths[name]}
    </svg>
  );
}
