import { cn } from "./cn"
import { tintFor } from "./tint"

const initials = (name?: string) =>
  (name || "?")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("")

export const Avatar = ({ name, size = "md", className }: { name?: string; size?: "sm" | "md"; className?: string }) => (
  <span
    title={name}
    className={cn(
      "inline-flex shrink-0 items-center justify-center rounded-full font-semibold",
      tintFor(name),
      size === "sm" ? "size-6 text-[10px]" : "size-8 text-2xs",
      className,
    )}
  >
    {initials(name)}
  </span>
)

export const AvatarStack = ({ names, max = 4 }: { names: string[]; max?: number }) => (
  <div className="flex -space-x-1.5">
    {names.slice(0, max).map((name, index) => (
      <Avatar key={`${name}-${index}`} name={name} size="sm" className="ring-2 ring-surface" />
    ))}
    {names.length > max && (
      <span className="inline-flex size-6 items-center justify-center rounded-full bg-sunken text-[10px] font-medium text-muted ring-2 ring-surface">
        +{names.length - max}
      </span>
    )}
  </div>
)
