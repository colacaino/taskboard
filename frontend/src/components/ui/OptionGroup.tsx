import type React from "react"
import { cn } from "./cn"

interface Option<T extends string> {
  value: T
  title: string
  description?: string
  icon?: React.ReactNode
}

interface OptionGroupProps<T extends string> {
  name: string
  legend: string
  value: T
  onChange: (value: T) => void
  options: Option<T>[]
  columns?: 2 | 3
  disabled?: boolean
}

export function OptionGroup<T extends string>({ name, legend, value, onChange, options, columns = 3, disabled }: OptionGroupProps<T>) {
  return (
    <fieldset className="flex flex-col gap-1.5" disabled={disabled}>
      <legend className="mb-1.5 text-xs font-medium">{legend}</legend>
      <div className={cn("grid gap-2", columns === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2")}>
        {options.map((option) => {
          const checked = option.value === value
          return (
            <label
              key={option.value}
              className={cn(
                "relative flex cursor-pointer flex-col gap-1 rounded-md border px-3 py-2.5 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand",
                checked ? "border-brand bg-brand-soft/60 shadow-[0_0_0_1px_var(--brand)]" : "border-line-strong bg-surface hover:border-brand/50",
              )}
            >
              <input
                type="radio"
                name={name}
                value={option.value}
                checked={checked}
                onChange={() => onChange(option.value)}
                className="sr-only"
              />
              <span className="flex items-center gap-2 text-sm font-medium [&_svg]:size-4 [&_svg]:text-brand-ink">
                {option.icon}
                {option.title}
                {checked && <span aria-hidden className="ml-auto size-2.5 rounded-full bg-brand ring-3 ring-brand/20" />}
              </span>
              {option.description && <span className="text-xs text-muted">{option.description}</span>}
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}
