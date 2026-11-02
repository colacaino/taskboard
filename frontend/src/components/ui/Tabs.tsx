import type React from "react"
import { cn } from "./cn"

interface TabsProps<T extends string> {
  value: T
  onChange: (value: T) => void
  items: Array<{ value: T; label: string; icon?: React.ReactNode; count?: number }>
  label: string
  className?: string
}

export function Tabs<T extends string>({ value, onChange, items, label, className }: TabsProps<T>) {
  return (
    <div role="tablist" aria-label={label} className={cn("flex gap-1 overflow-x-auto border-b border-line", className)}>
      {items.map((item) => {
        const active = item.value === value
        return (
          <button
            key={item.value}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.value)}
            className={cn(
              "relative -mb-px inline-flex h-10 items-center gap-2 px-3 text-sm whitespace-nowrap transition-colors [&_svg]:size-4",
              active ? "font-medium text-brand-ink" : "text-muted hover:text-ink",
            )}
          >
            {item.icon}
            {item.label}
            {typeof item.count === "number" && (
              <span className={cn("rounded-full px-1.5 text-2xs tabular-nums", active ? "bg-brand-soft text-brand-ink" : "bg-sunken text-faint")}>{item.count}</span>
            )}
            {active && <span aria-hidden className="absolute inset-x-2 bottom-0 h-[3px] rounded-t-sm bg-brand" />}
          </button>
        )
      })}
    </div>
  )
}

export function Segmented<T extends string>({ value, onChange, items, label, className }: TabsProps<T>) {
  return (
    <div role="radiogroup" aria-label={label} className={cn("inline-flex rounded-md border border-line-strong bg-surface p-0.5", className)}>
      {items.map((item) => {
        const active = item.value === value
        return (
          <button
            key={item.value}
            role="radio"
            aria-checked={active}
            title={item.label}
            onClick={() => onChange(item.value)}
            className={cn(
              "inline-flex h-7 items-center gap-1.5 rounded-[5px] px-2.5 text-xs transition-colors [&_svg]:size-3.5",
              active ? "bg-brand font-medium text-white dark:text-[#120c2e]" : "text-muted hover:text-ink",
            )}
          >
            {item.icon}
            <span className={item.icon ? "hidden sm:inline" : undefined}>{item.label}</span>
          </button>
        )
      })}
    </div>
  )
}
