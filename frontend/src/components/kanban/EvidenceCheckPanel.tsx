import { useEffect, useState } from "react"
import { AlertTriangle, Info, ShieldAlert, ShieldCheck } from "lucide-react"
import api from "../../services/authAPI"
import { cn } from "../ui"

type Level = "alert" | "warn" | "info"

interface EvidenceCheck {
  verdict: "ok" | "review" | "alert"
  headline: string
  findings: { level: Level; code: string; message: string; evidenceId?: string }[]
}

const LEVEL: Record<Level, { icon: React.ReactNode; className: string }> = {
  alert: { icon: <ShieldAlert className="size-4 shrink-0 text-danger" />, className: "text-ink" },
  warn: { icon: <AlertTriangle className="size-4 shrink-0 text-on-highlight dark:text-highlight" />, className: "text-ink" },
  info: { icon: <Info className="size-4 shrink-0 text-muted" />, className: "text-muted" },
}

export const EvidenceCheckPanel = ({ taskId, version }: { taskId: string; version: string }) => {
  const [check, setCheck] = useState<EvidenceCheck | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let alive = true
    api.get<EvidenceCheck>(`/tasks/${taskId}/evidence-check`).then(
      (response) => {
        if (!alive) return
        setCheck(response.data)
        setFailed(false)
      },
      () => alive && setFailed(true),
    )
    return () => {
      alive = false
    }
  }, [taskId, version])

  if (failed || !check) return null

  return (
    <section
      aria-label="Pre-revisión automática de la evidencia"
      className={cn(
        "mb-5 rounded-md border px-3 py-2.5",
        check.verdict === "ok" ? "border-ok/40 bg-ok-soft" : check.verdict === "alert" ? "border-danger/40 bg-danger-soft" : "border-highlight bg-highlight-soft",
      )}
    >
      <p className="flex items-center gap-2 text-sm font-semibold">
        {check.verdict === "ok" ? <ShieldCheck className="size-4 text-ok" /> : check.verdict === "alert" ? <ShieldAlert className="size-4 text-danger" /> : <AlertTriangle className="size-4" />}
        <span>
          <span className="sr-only">Pre-revisión: </span>
          {check.headline}
        </span>
      </p>
      {check.findings.length > 0 && (
        <ul className="mt-2 flex flex-col gap-1.5 pl-1">
          {check.findings.map((finding) => (
            <li key={`${finding.code}-${finding.evidenceId ?? ""}`} className={cn("flex gap-2 text-xs", LEVEL[finding.level].className)}>
              {LEVEL[finding.level].icon}
              <span>{finding.message}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-2xs text-muted">Revisión automática de huellas, ubicaciones y fechas. Solo avisa: la decisión es de quien revisa.</p>
    </section>
  )
}
