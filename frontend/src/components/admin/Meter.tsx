import { AlertTriangle } from "lucide-react"
import { cn } from "../ui"

const whole = (value: number) => value.toLocaleString("es")

export const Meter = ({
  label,
  used,
  limit,
  format = whole,
  hint,
}: {
  label: string
  used: number | null
  limit: number | null
  format?: (value: number) => string
  hint?: string
}) => {
  const ratio = used !== null && limit ? Math.min(1, used / limit) : null
  const percent = ratio === null ? null : Math.round(ratio * 100)
  const warning = percent !== null && percent >= 70
  const critical = percent !== null && percent >= 90
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-medium">{label}</span>
        <span className="text-xs text-muted">
          {used === null ? "No disponible" : limit ? `${format(used)} de ${format(limit)}` : format(used)}
        </span>
      </div>
      {ratio !== null && (
        <div
          role="progressbar"
          aria-label={label}
          aria-valuenow={percent ?? 0}
          aria-valuemin={0}
          aria-valuemax={100}
          className="mt-2 h-1.5 overflow-hidden rounded-full bg-sunken"
        >
          <div
            className={cn("h-full rounded-full", critical ? "bg-danger" : warning ? "bg-highlight" : "bg-brand")}
            style={{ width: `${Math.max(ratio * 100, used ? 1.5 : 0)}%` }}
          />
        </div>
      )}
      <p className="mt-1.5 flex items-center gap-1.5 text-2xs text-muted">
        {warning && <AlertTriangle aria-hidden className="size-3 shrink-0" />}
        {percent !== null && <span>{percent} % usado.</span>}
        {hint && <span>{hint}</span>}
      </p>
    </div>
  )
}
