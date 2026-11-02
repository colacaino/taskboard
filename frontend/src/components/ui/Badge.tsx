import type React from "react"
import { Check, Hourglass, X } from "lucide-react"
import { cn } from "./cn"

type Tone = "neutral" | "ok" | "danger" | "attention" | "outline" | "brand"

const tones: Record<Tone, string> = {
  neutral: "bg-sunken text-muted",
  ok: "bg-ok-soft text-ok",
  danger: "bg-danger-soft text-danger",
  attention: "bg-highlight-soft text-ink",
  outline: "border border-line-strong text-muted",
  brand: "bg-brand-soft text-brand-ink",
}

export const Badge = ({ tone = "neutral", className, children }: { tone?: Tone; className?: string; children: React.ReactNode }) => (
  <span
    className={cn(
      "inline-flex h-5 items-center gap-1 rounded-sm px-1.5 text-2xs font-medium whitespace-nowrap [&_svg]:size-3",
      tones[tone],
      className,
    )}
  >
    {children}
  </span>
)

export type ReviewStatus = "none" | "pending" | "approved" | "rejected"

const reviewLabels: Record<Exclude<ReviewStatus, "none">, string> = {
  pending: "En revisión",
  approved: "Aprobada",
  rejected: "Rechazada",
}

const reviewIcons = { pending: Hourglass, approved: Check, rejected: X }

export const ReviewTag = ({ status, size = "sm", className }: { status?: ReviewStatus; size?: "sm" | "lg"; className?: string }) => {
  if (!status || status === "none") return null
  const Icon = reviewIcons[status]
  return (
    <span className={cn("stamp", size === "lg" && "stamp-lg", className)} data-status={status}>
      <Icon aria-hidden />
      {reviewLabels[status]}
    </span>
  )
}
