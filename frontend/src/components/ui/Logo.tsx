import { cn } from "./cn"

export const LogoMark = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 48 48" aria-hidden className={cn("size-7", className)}>
    <rect width="48" height="48" rx="12" fill="#4a2bd6" />
    <g transform="rotate(-12 24 24)">
      <circle cx="24" cy="24" r="15.5" fill="none" stroke="#fff" strokeWidth="2.6" />
      <circle cx="24" cy="24" r="11.6" fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth="1.6" strokeDasharray="0.1 3.2" strokeLinecap="round" />
      <path d="M17.8 24.4l4.4 4.4 8-9" fill="none" stroke="#ffb627" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    </g>
  </svg>
)

export const Logo = ({ className, inverse }: { className?: string; inverse?: boolean }) => (
  <span
    className={cn(
      "inline-flex items-center gap-2 font-display text-[17px] font-bold tracking-[-0.03em]",
      inverse ? "text-on-deep" : "text-ink",
      className,
    )}
  >
    <LogoMark />
    TaskBoard
  </span>
)
