import { useCallback, useEffect, useState } from "react"
import toast from "react-hot-toast"
import { Link2, RefreshCw, Sparkles } from "lucide-react"
import { aiAPI, type TaskProposal, type WhiteboardProposal } from "../../services/aiAPI"
import type { Task } from "../../types/Task"
import { getApiErrorMessage } from "../../utils/httpError"
import { Button, FormError, Modal, Skeleton, cn } from "../ui"

interface Draft extends TaskProposal {
  selected: boolean
}

export const AiTasksModal = ({
  open,
  onClose,
  boardId,
  firstColumn,
  onCreate,
}: {
  open: boolean
  onClose: () => void
  boardId: string
  firstColumn: string
  onCreate: (drafts: TaskProposal[]) => Promise<Task[]>
}) => {
  const [data, setData] = useState<WhiteboardProposal | null>(null)
  const [drafts, setDrafts] = useState<Draft[]>([])
  const [loading, setLoading] = useState(false)
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(
    async (force: boolean) => {
      setLoading(true)
      setError(null)
      try {
        const result = await aiAPI.whiteboardTasks(boardId, force)
        setData(result)
        setDrafts(result.tasks.map((task) => ({ ...task, selected: true })))
      } catch (err: unknown) {
        setError(getApiErrorMessage(err, "No se pudieron proponer tareas."))
      } finally {
        setLoading(false)
      }
    },
    [boardId],
  )

  useEffect(() => {
    if (open) void load(false)
  }, [open, load])

  const selected = drafts.filter((draft) => draft.selected && draft.title.trim())

  const create = async () => {
    const kept = drafts.map((draft, index) => ({ draft, index })).filter(({ draft }) => draft.selected && draft.title.trim())
    const position = new Map(kept.map(({ index }, newIndex) => [index, newIndex]))
    const payload = kept.map(({ draft }) => ({
      ...draft,
      title: draft.title.trim(),
      dependsOn: draft.dependsOn.map((index) => position.get(index)).filter((index): index is number => index !== undefined),
    }))
    setCreating(true)
    try {
      const created = await onCreate(payload)
      toast.success(created.length === 1 ? `1 tarea creada en "${firstColumn}"` : `${created.length} tareas creadas en "${firstColumn}"`)
      onClose()
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, "No se pudieron crear las tareas."))
    } finally {
      setCreating(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Tareas desde la pizarra"
      description={`Se leyeron las notas, textos y flechas de la pizarra. Elige qué crear: las tareas quedan en "${firstColumn}" y su tarjeta aparece junto a las notas.`}
      size="lg"
      footer={
        <>
          {data?.quota && (
            <p className="mr-auto text-2xs text-muted">
              Quedan {data.quota.remaining} de {data.quota.limit} consultas hoy
            </p>
          )}
          <Button variant="secondary" icon={<RefreshCw />} onClick={() => void load(true)} disabled={loading || creating}>
            Volver a leer
          </Button>
          <Button onClick={() => void create()} loading={creating} disabled={!selected.length || loading}>
            {selected.length === 1 ? "Crear 1 tarea" : `Crear ${selected.length} tareas`}
          </Button>
        </>
      }
    >
      {error && <FormError>{error}</FormError>}
      {loading && (
        <div className="flex flex-col gap-3" aria-label="Leyendo la pizarra">
          <p className="flex items-center gap-2 text-sm text-muted">
            <Sparkles className="size-4 animate-pulse text-brand-ink" /> Leyendo la pizarra…
          </p>
          {[0, 1, 2].map((key) => (
            <Skeleton key={key} className="h-14 w-full" />
          ))}
        </div>
      )}
      {!loading && data && drafts.length === 0 && <p className="py-6 text-center text-sm text-muted">No se encontraron acciones nuevas en la pizarra. Prueba agregando notas con lo que hay que hacer.</p>}
      {!loading && drafts.length > 0 && (
        <ul className="flex flex-col gap-2">
          {drafts.map((draft, index) => (
            <li key={index} className={cn("flex gap-3 rounded-md border px-3 py-2.5 transition-colors", draft.selected ? "border-brand/50 bg-brand-soft/40" : "border-line bg-surface opacity-70")}>
              <input
                type="checkbox"
                checked={draft.selected}
                aria-label={`Crear "${draft.title}"`}
                onChange={(event) => setDrafts((prev) => prev.map((item, i) => (i === index ? { ...item, selected: event.target.checked } : item)))}
                className="mt-1.5 size-4 shrink-0 accent-[var(--brand)]"
              />
              <div className="min-w-0 flex-1">
                <input
                  value={draft.title}
                  aria-label="Título de la tarea"
                  onChange={(event) => setDrafts((prev) => prev.map((item, i) => (i === index ? { ...item, title: event.target.value } : item)))}
                  className="w-full rounded-sm bg-transparent px-1 py-0.5 text-sm font-semibold outline-none focus:bg-surface focus:ring-2 focus:ring-brand/40"
                />
                {draft.description && <p className="mt-0.5 px-1 text-xs text-muted">{draft.description}</p>}
                {draft.checklist.length > 0 && (
                  <p className="mt-1 px-1 text-2xs text-muted">Checklist: {draft.checklist.join(" · ")}</p>
                )}
                {draft.dependsOn.length > 0 && (
                  <p className="mt-1 flex items-center gap-1 px-1 text-2xs text-brand-ink">
                    <Link2 className="size-3" /> Espera a: {draft.dependsOn.map((dep) => `"${drafts[dep]?.title}"`).join(", ")}
                  </p>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {!loading && data?.note && <p className="mt-3 text-xs text-muted">{data.note}</p>}
      {!loading && data && <p className="mt-4 text-2xs text-faint">Propuesto por el {data.provider === "local" ? (data.engine.charAt(0).toLowerCase() + data.engine.slice(1)) : `motor ${data.engine}`}. Revisa los títulos antes de crear.</p>}
    </Modal>
  )
}
