import { useCallback, useEffect, useState } from "react"
import { AlertTriangle, ArrowRight, CheckCircle2, RefreshCw, Sparkles } from "lucide-react"
import { aiAPI, type BoardSummary } from "../../services/aiAPI"
import type { Task } from "../../types/Task"
import { getApiErrorMessage } from "../../utils/httpError"
import { Button, FormError, Modal, Skeleton } from "../ui"

const when = (iso: string) => new Date(iso).toLocaleString("es", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })

export const BoardSummaryModal = ({ open, onClose, boardId, tasks, onOpenTask }: { open: boolean; onClose: () => void; boardId: string; tasks: Task[]; onOpenTask: (task: Task) => void }) => {
  const [data, setData] = useState<BoardSummary | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(
    async (force: boolean) => {
      setLoading(true)
      setError(null)
      try {
        setData(await aiAPI.summary(boardId, force))
      } catch (err: unknown) {
        setError(getApiErrorMessage(err, "No se pudo generar el resumen."))
      } finally {
        setLoading(false)
      }
    },
    [boardId],
  )

  useEffect(() => {
    if (open) void load(false)
  }, [open, load])

  const summary = data?.summary

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Resumen del tablero"
      description="Lo que está pasando en el tablero, lo que pide atención y qué hacer después."
      size="lg"
      footer={
        <>
          <p className="mr-auto text-2xs text-muted">
            {data &&
              `${data.cached ? "Sin cambios desde el" : "Generado el"} ${when(data.generatedAt)}${data.quota ? ` · quedan ${data.quota.remaining} de ${data.quota.limit} consultas hoy` : ""}`}
          </p>
          <Button variant="secondary" icon={<RefreshCw />} onClick={() => void load(true)} loading={loading && Boolean(data)} disabled={loading}>
            Actualizar
          </Button>
          <Button onClick={onClose}>Listo</Button>
        </>
      }
    >
      {error && <FormError>{error}</FormError>}
      {loading && !summary && (
        <div className="flex flex-col gap-3" aria-label="Generando resumen">
          <p className="flex items-center gap-2 text-sm text-muted">
            <Sparkles className="size-4 animate-pulse text-brand-ink" /> Leyendo el tablero…
          </p>
          <Skeleton className="h-6 w-3/4" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
          <Skeleton className="mt-3 h-16 w-full" />
        </div>
      )}
      {summary && (
        <div className={loading ? "opacity-60 transition-opacity" : undefined}>
          <p className="font-display text-xl leading-snug font-bold">{summary.headline}</p>
          <p className="mt-2 text-sm text-muted">{summary.progress}</p>

          {summary.risks.length > 0 && (
            <section className="mt-6">
              <h3 className="text-xs font-semibold text-ink">Pide atención</h3>
              <ul className="mt-2 flex flex-col gap-2">
                {summary.risks.map((risk) => {
                  const related = risk.taskIds.map((id) => tasks.find((task) => task._id === id)).filter((task): task is Task => Boolean(task))
                  return (
                    <li key={risk.title} className="rounded-md border border-highlight/60 bg-highlight-soft px-3 py-2.5">
                      <p className="flex items-start gap-2 text-sm font-semibold">
                        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-on-highlight" />
                        {risk.title}
                      </p>
                      <p className="mt-1 pl-6 text-sm text-muted">{risk.detail}</p>
                      {related.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5 pl-6">
                          {related.map((task) => (
                            <button
                              key={task._id}
                              type="button"
                              onClick={() => onOpenTask(task)}
                              className="inline-flex items-center gap-1 rounded-sm bg-surface px-2 py-0.5 text-2xs font-medium text-brand-ink shadow-edge hover:underline"
                            >
                              {task.title} <ArrowRight className="size-3" />
                            </button>
                          ))}
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            </section>
          )}

          {summary.highlights.length > 0 && (
            <section className="mt-6">
              <h3 className="text-xs font-semibold text-ink">Avances</h3>
              <ul className="mt-2 flex flex-col gap-1.5">
                {summary.highlights.map((item) => (
                  <li key={item} className="flex gap-2 text-sm">
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-ok" />
                    {item}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {summary.nextSteps.length > 0 && (
            <section className="mt-6">
              <h3 className="text-xs font-semibold text-ink">Próximos pasos</h3>
              <ol className="mt-2 flex flex-col gap-1.5">
                {summary.nextSteps.map((step, index) => (
                  <li key={step} className="flex gap-2.5 text-sm">
                    <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-brand-soft text-2xs font-semibold text-brand-ink tabular-nums">{index + 1}</span>
                    {step}
                  </li>
                ))}
              </ol>
            </section>
          )}

          <p className="mt-6 text-2xs text-faint">
            {data?.provider === "local"
              ? `Hecho por el ${(data.engine.charAt(0).toLowerCase() + data.engine.slice(1))} a partir de las tareas y la actividad del tablero.`
              : `Generado con ${data?.engine} a partir de las tareas y la actividad del tablero. Revísalo antes de compartirlo.`}
          </p>
        </div>
      )}
    </Modal>
  )
}
