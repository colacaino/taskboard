import type React from "react"
import { cn } from "./cn"

interface EmptyStateProps {
  icon?: React.ReactNode
  title: string
  children?: React.ReactNode
  action?: React.ReactNode
  className?: string
}

export const EmptyState = ({ icon, title, children, action, className }: EmptyStateProps) => (
  <div className={cn("flex flex-col items-start gap-3 rounded-lg border-2 border-dashed border-line-strong bg-surface/50 px-6 py-10", className)}>
    {icon && <div className="flex size-11 items-center justify-center rounded-md bg-brand-soft text-brand-ink [&_svg]:size-5">{icon}</div>}
    <div>
      <h3 className="font-display text-base font-bold">{title}</h3>
      {children && <p className="mt-1 max-w-md text-xs text-muted">{children}</p>}
    </div>
    {action}
  </div>
)
