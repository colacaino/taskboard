import { useCallback, useEffect, useRef, useState } from "react"
import { AlertTriangle, ArrowDownRight, ArrowUpRight, BarChart3, Camera, Hourglass, RefreshCw, Table2, UserCheck } from "lucide-react"
import { insightsAPI, type BoardInsights, type InsightsTask } from "../../services/insightsAPI"
import { getApiErrorMessage } from "../../utils/httpError"
import { Avatar, Badge, Button, EmptyState, FormError, Skeleton, cn } from "../ui"
import { BLOCK_LABELS, formatMinutes } from "../../utils/taskState"

const number = new Intl.NumberFormat("es", { maximumFractionDigits: 1 })
const shortDate = (iso: string) => new Date(iso).toLocaleDateString("es", { day: "numeric", month: "short" })
const plural = (count: number, one: string, many: string) => `${number.format(count)} ${count === 1 ? one : many}`

const duration = (days: number) => {
  if (days < 1 / 24) return "menos de 1 h"
  if (days < 1) return `${Math.round(days * 24)} h`
  return plural(Math.round(days * 10) / 10, "día", "días")
}

const niceStep = (max: number) => {
  const raw = Math.max(1, max / 4)
  const power = 10 ** Math.floor(Math.log10(raw))
  return ([1, 2, 5, 10].find((step) => step * power >= raw) ?? 10) * power
}

const Section = ({ title, description, action, children, className }: { title: string; description?: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) => (
  <section aria-label={title} className={cn("rounded-lg border border-line bg-surface p-4 sm:p-5", className)}>
    <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
      <div>
        <h2 className="font-display text-base font-bold">{title}</h2>
        {description && <p className="mt-0.5 max-w-xl text-xs text-muted">{description}</p>}
      </div>
      {action}
    </div>
    {children}
  </section>
)

const Stat = ({ label, value, hint, delta, goodWhenUp }: { label: string; value: string; hint?: string; delta?: { value: number; text: string } | null; goodWhenUp?: boolean }) => {
  const good = delta && delta.value !== 0 ? (delta.value > 0) === goodWhenUp : null
  return (
    <div className="flex flex-col gap-1 rounded-lg border border-line bg-surface px-4 py-3.5">
      <span className="text-xs text-muted">{label}</span>
      <span className="font-display text-[1.75rem] leading-none font-bold tabular-nums">{value}</span>
      {delta && delta.value !== 0 ? (
        <span className={cn("inline-flex items-center gap-1 text-2xs font-medium", good ? "text-ok" : "text-danger")}>
          {delta.value > 0 ? <ArrowUpRight className="size-3.5" aria-hidden /> : <ArrowDownRight className="size-3.5" aria-hidden />}
          {delta.text}
        </span>
      ) : (
        hint && <span className="text-2xs text-muted">{hint}</span>
      )}
    </div>
  )
}

const Swatch = ({ className }: { className: string }) => <span aria-hidden className={cn("inline-block size-2.5 rounded-[3px]", className)} />

const Meter = ({ value, total, label, detail }: { value: number; total: number; label: string; detail: string }) => {
  const share = total ? value / total : 0
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span>{label}</span>
        <span className="font-medium tabular-nums">{total ? `${Math.round(share * 100)}%` : "—"}</span>
      </div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-brand-soft" role="meter" aria-valuemin={0} aria-valuemax={total} aria-valuenow={value} aria-label={label}>
        <div className="h-full rounded-full bg-brand" style={{ width: `${share * 100}%` }} />
      </div>
      <p className="mt-1 text-2xs text-muted">{detail}</p>
    </div>
  )
}

const TaskLink = ({ task, onOpen, suffix }: { task: InsightsTask; onOpen: (id: string) => void; suffix: string }) => (
  <li>
    <button type="button" onClick={() => onOpen(task._id)} className="flex w-full items-baseline justify-between gap-3 rounded-sm px-1 py-1 text-left text-sm hover:bg-brand-soft">
      <span className="min-w-0">{task.title}</span>
      <span className="shrink-0 text-2xs text-muted">
        {duration(task.days)} {suffix}
      </span>
    </button>
  </li>
)

const FlowChart = ({ weeks }: { weeks: BoardInsights["flow"]["weeks"] }) => {
  const [asTable, setAsTable] = useState(false)
  const [hover, setHover] = useState<number | null>(null)
  const max = Math.max(1, ...weeks.flatMap((week) => [week.created, week.finished]))
  const step = niceStep(max)
  const top = Math.ceil(max / step) * step
  const ticks = Array.from({ length: top / step + 1 }, (_, index) => index * step)
  const range = (index: number) => {
    const start = new Date(weeks[index].start)
    const end = new Date(start.getTime() + 6 * 86_400_000)
    return index === weeks.length - 1 ? "Últimos 7 días" : `Del ${shortDate(start.toISOString())} al ${shortDate(end.toISOString())}`
  }
  const last = weeks[weeks.length - 1]

  return (
    <Section
      title="Trabajo que entra y sale"
      description="Tareas creadas y terminadas cada semana, en las últimas 8. Si entran más de las que salen por varias semanas, el tablero se está llenando."
      action={
        <Button variant="ghost" size="sm" icon={asTable ? <BarChart3 /> : <Table2 />} onClick={() => setAsTable((value) => !value)}>
          {asTable ? "Ver gráfico" : "Ver tabla"}
        </Button>
      }
    >
      <div className="mb-3 flex flex-wrap gap-4 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <Swatch className="bg-chart-created" /> Creadas
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Swatch className="bg-chart-finished" /> Terminadas
        </span>
      </div>

      {asTable ? (
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted">
            <tr>
              <th className="py-1.5 font-medium">Semana</th>
              <th className="py-1.5 text-right font-medium">Creadas</th>
              <th className="py-1.5 text-right font-medium">Terminadas</th>
            </tr>
          </thead>
          <tbody>
            {weeks.map((week, index) => (
              <tr key={week.start} className="border-t border-line">
                <td className="py-1.5">{range(index)}</td>
                <td className="py-1.5 text-right tabular-nums">{week.created}</td>
                <td className="py-1.5 text-right tabular-nums">{week.finished}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="flex gap-2">
          <div className="relative h-44 w-6 shrink-0 text-right text-2xs text-faint tabular-nums" aria-hidden>
            {ticks.map((tick) => (
              <span key={tick} className="absolute right-0" style={{ bottom: `${(tick / top) * 100}%`, transform: "translateY(50%)" }}>
                {tick}
              </span>
            ))}
          </div>
          <div className="min-w-0 flex-1">
            <div className="relative h-44">
              {ticks.map((tick) => (
                <div key={tick} aria-hidden className="absolute inset-x-0 h-px bg-line" style={{ bottom: `${(tick / top) * 100}%` }} />
              ))}
              <div className="absolute inset-0 flex">
                {weeks.map((week, index) => (
                  <div
                    key={week.start}
                    tabIndex={0}
                    role="img"
                    aria-label={`${range(index)}: ${plural(week.created, "creada", "creadas")}, ${plural(week.finished, "terminada", "terminadas")}`}
                    onMouseEnter={() => setHover(index)}
                    onMouseLeave={() => setHover(null)}
                    onFocus={() => setHover(index)}
                    onBlur={() => setHover(null)}
                    className={cn("relative flex flex-1 items-end justify-center gap-0.5 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-brand", hover === index && "bg-sunken/70")}
                  >
                    {(["created", "finished"] as const).map((key) => (
                      <div key={key} className="relative w-[min(14px,30%)]" style={{ height: `${(week[key] / top) * 100}%` }}>
                        <div className={cn("absolute inset-0 rounded-t-[4px]", key === "created" ? "bg-chart-created" : "bg-chart-finished", week[key] === 0 && "hidden")} />
                        {index === weeks.length - 1 && (
                          <span className="absolute -top-4 left-1/2 -translate-x-1/2 text-2xs font-medium text-ink tabular-nums">{week[key]}</span>
                        )}
                      </div>
                    ))}
                    {hover === index && (
                      <div
                        role="tooltip"
                        className={cn(
                          "pointer-events-none absolute top-0 z-10 w-max rounded-md bg-deep px-2.5 py-1.5 text-2xs text-on-deep shadow-pop",
                          index < weeks.length / 2 ? "left-full ml-1" : "right-full mr-1",
                        )}
                      >
                        <p className="font-medium">{range(index)}</p>
                        <p className="mt-0.5 flex items-center gap-1.5">
                          <Swatch className="bg-chart-created" /> {plural(week.created, "creada", "creadas")}
                        </p>
                        <p className="flex items-center gap-1.5">
                          <Swatch className="bg-chart-finished" /> {plural(week.finished, "terminada", "terminadas")}
                        </p>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
            <div className="mt-1.5 flex text-2xs text-muted" aria-hidden>
              {weeks.map((week, index) => (
                <span key={week.start} className={cn("flex-1 text-center", index % 2 === 1 && index !== weeks.length - 1 && "max-sm:invisible")}>
                  {index === weeks.length - 1 ? "Esta sem." : shortDate(week.start)}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
      {!asTable && last && (
        <p className="sr-only">
          Últimos 7 días: {last.created} creadas y {last.finished} terminadas.
        </p>
      )}
    </Section>
  )
}

export const BoardInsightsView = ({ boardId, version, onOpenTask }: { boardId: string; version: unknown; onOpenTask: (taskId: string) => void }) => {
  const [data, setData] = useState<BoardInsights | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const first = useRef(true)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setData(await insightsAPI.get(boardId))
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, "No se pudieron calcular los indicadores."))
    } finally {
      setLoading(false)
    }
  }, [boardId])

  useEffect(() => {
    if (first.current) {
      first.current = false
      void load()
      return
    }
    const timer = window.setTimeout(() => void load(), 1200)
    return () => window.clearTimeout(timer)
  }, [load, version])

  if (!data) {
    return (
      <div className="mx-auto flex max-w-6xl flex-col gap-4 p-4 sm:p-6">
        {error ? (
          <FormError>{error}</FormError>
        ) : (
          <>
            <Skeleton className="h-6 w-2/3" />
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {[0, 1, 2, 3].map((index) => (
                <Skeleton key={index} className="h-24" />
              ))}
            </div>
            <Skeleton className="h-64" />
          </>
        )}
      </div>
    )
  }

  if (data.totals.tasks === 0) {
    return (
      <div className="mx-auto max-w-6xl p-4 sm:p-6">
        <EmptyState icon={<BarChart3 />} title="Aún no hay nada que medir">
          Cuando el equipo cree y mueva tareas, aquí verás cuánto trabajo sale cada semana, dónde se detiene y cómo está repartida la carga.
        </EmptyState>
      </div>
    )
  }

  const { flow, review, evidence, client, time, blocked } = data
  const estimateRatio = time.estimate.estimatedMinutes ? time.estimate.spentMinutes / time.estimate.estimatedMinutes : null
  const openColumns = data.columns.filter((column) => !column.isDone)
  const doneCount = data.columns.filter((column) => column.isDone).reduce((sum, column) => sum + column.count, 0)
  const bottleneck = data.columns.find((column) => column.key === data.bottleneck)
  const maxInColumn = Math.max(1, ...openColumns.map((column) => column.count))
  const maxLoad = Math.max(1, ...data.workload.map((person) => person.open))
  const decided = review.approved + review.rejected

  const headline = [
    flow.finished30 === 0
      ? "En los últimos 30 días no se terminaron tareas."
      : flow.finished30 === 1
        ? `En los últimos 30 días se terminó 1 tarea${flow.leadTimeDays !== null ? `, que tomó ${duration(flow.leadTimeDays)} desde que se creó` : ""}.`
        : `En los últimos 30 días se terminaron ${flow.finished30} tareas${flow.leadTimeDays !== null ? ` y cada una tomó, en general, ${duration(flow.leadTimeDays)} desde que se creó` : ""}.`,
    bottleneck
      ? `El trabajo se está deteniendo en «${bottleneck.name}»: sus tareas llevan ${duration(bottleneck.medianDays ?? 0)} ahí.`
      : review.waitingCount > 0
        ? `${review.waitingCount === 1 ? "Hay 1 revisión esperando" : `Hay ${review.waitingCount} revisiones esperando`}.`
        : "No hay columnas atascadas.",
  ].join(" ")

  const finishedDelta = flow.finished30 - flow.finishedPrevious30
  const leadDelta = flow.leadTimeDays !== null && flow.leadTimePreviousDays !== null ? Math.round((flow.leadTimeDays - flow.leadTimePreviousDays) * 10) / 10 : null

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-3xl font-display text-lg leading-snug font-semibold text-pretty sm:text-xl">{headline}</p>
        <Button variant="ghost" size="sm" icon={<RefreshCw className={cn(loading && "animate-spin")} />} onClick={() => void load()} disabled={loading}>
          Actualizar
        </Button>
      </div>
      {error && <FormError>{error}</FormError>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label="Terminadas en 30 días"
          value={number.format(flow.finished30)}
          goodWhenUp
          hint={`${data.totals.open} abiertas ahora`}
          delta={finishedDelta !== 0 && flow.finishedPrevious30 > 0 ? { value: finishedDelta, text: `${finishedDelta > 0 ? "+" : ""}${finishedDelta} vs. los 30 días anteriores` } : null}
        />
        <Stat
          label="Tiempo de entrega"
          value={flow.leadTimeDays === null ? "—" : duration(flow.leadTimeDays)}
          goodWhenUp={false}
          hint="De creada a terminada, mediana de 30 días"
          delta={leadDelta ? { value: leadDelta, text: `${leadDelta > 0 ? "+" : "−"}${duration(Math.abs(leadDelta))} vs. el mes anterior` } : null}
        />
        <Stat label="Tiempo de revisión" value={review.medianHours === null ? "—" : duration(review.medianHours / 24)} hint="De enviada a resuelta, mediana de 30 días" />
        <Stat
          label="Revisiones rechazadas"
          value={review.rejectionRate === null ? "—" : `${Math.round(review.rejectionRate * 100)}%`}
          hint={decided ? `${review.rejected} de ${decided} en 30 días` : "Sin revisiones en 30 días"}
        />
      </div>

      <FlowChart weeks={flow.weeks} />

      <div className="grid gap-4 lg:grid-cols-2">
        <Section
          title="En qué se va el tiempo"
          description="Tres medidas distintas que no se suman entre sí: cuánto espera una tarea antes de que alguien la empiece, cuánto trabajo se registró y cuánto tarda la revisión."
        >
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <dt className="text-xs text-muted">Espera antes de empezar</dt>
              <dd className="font-display text-xl font-bold tabular-nums">{time.waitMedianHours === null ? "—" : duration(time.waitMedianHours / 24)}</dd>
              <dd className="text-2xs text-muted">
                Mediana de las {plural(time.startedCount, "tarea empezada", "tareas empezadas")} en 30 días. Horas corridas.
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Trabajo activo registrado</dt>
              <dd className="font-display text-xl font-bold tabular-nums">{formatMinutes(time.activeMinutes)}</dd>
              <dd className="text-2xs text-muted">Suma de las sesiones de todo el equipo en 30 días. Es esfuerzo, no tiempo transcurrido.</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Espera de revisión</dt>
              <dd className="font-display text-xl font-bold tabular-nums">{review.medianHours === null ? "—" : duration(review.medianHours / 24)}</dd>
              <dd className="text-2xs text-muted">Mediana de enviada a resuelta en 30 días. Horas corridas.</dd>
            </div>
          </dl>
          <p className="mt-4 border-t border-line pt-3 text-sm">
            {time.estimate.tasks === 0
              ? "Aún no hay tareas terminadas que tengan estimación y tiempo registrado, así que no se puede comparar."
              : `En ${plural(time.estimate.tasks, "tarea terminada", "tareas terminadas")} con estimación se calcularon ${formatMinutes(time.estimate.estimatedMinutes)} y se registraron ${formatMinutes(time.estimate.spentMinutes)}${
                  estimateRatio === null ? "" : estimateRatio > 1.1 ? `, un ${Math.round((estimateRatio - 1) * 100)}% más de lo estimado` : estimateRatio < 0.9 ? `, un ${Math.round((1 - estimateRatio) * 100)}% menos de lo estimado` : ", muy cerca de lo estimado"
                }.`}
          </p>
        </Section>

        <Section title="Asignadas que nadie ha empezado" description="Tareas abiertas con responsable y sin ninguna sesión de trabajo, con lo que llevan esperando desde que se crearon.">
          {time.notStartedCount === 0 ? (
            <p className="text-sm text-muted">Todas las tareas asignadas ya se empezaron.</p>
          ) : (
            <>
              <p className="text-sm">{time.notStartedCount === 1 ? "1 tarea asignada sigue sin empezar." : `${time.notStartedCount} tareas asignadas siguen sin empezar.`}</p>
              <ul className="mt-2">
                {time.notStarted.map((task) => (
                  <TaskLink key={task._id} task={task} onOpen={onOpenTask} suffix="esperando" />
                ))}
              </ul>
              {time.notStartedCount > time.notStarted.length && <p className="mt-1 text-2xs text-muted">Se muestran las {time.notStarted.length} más antiguas. En el tablero, filtra por "Sin empezar" para verlas todas.</p>}
            </>
          )}
        </Section>
      </div>

      {blocked.count > 0 && (
        <Section title="Bloqueos" description="Tareas abiertas que alguien marcó como bloqueadas, por causa. Muestra si el atraso viene de materiales, de otras personas o de decisiones pendientes.">
          <div className="flex flex-wrap gap-2">
            {(Object.keys(BLOCK_LABELS) as (keyof typeof BLOCK_LABELS)[])
              .filter((kind) => blocked.byKind[kind] > 0)
              .map((kind) => (
                <Badge key={kind} tone="danger">
                  {BLOCK_LABELS[kind]}: {blocked.byKind[kind]}
                </Badge>
              ))}
          </div>
          <ul className="mt-3">
            {blocked.tasks.map((task) => (
              <li key={task._id}>
                <button type="button" onClick={() => onOpenTask(task._id)} className="flex w-full flex-wrap items-baseline justify-between gap-x-3 rounded-sm px-1 py-1 text-left text-sm hover:bg-brand-soft">
                  <span className="min-w-0">
                    {task.title} <span className="text-xs text-muted">{task.reason}</span>
                  </span>
                  <span className="shrink-0 text-2xs text-muted">{duration(task.days)} bloqueada</span>
                </button>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Dónde se detiene el trabajo" description="Tareas abiertas en cada columna y cuánto llevan ahí, en general.">
          <ul className="flex flex-col gap-3">
            {openColumns.map((column) => (
              <li key={column.key}>
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="inline-flex min-w-0 items-center gap-2">
                    <span className="truncate font-medium">{column.name}</span>
                    {column.key === data.bottleneck && (
                      <Badge tone="attention">
                        <Hourglass className="size-3" aria-hidden /> Se está deteniendo
                      </Badge>
                    )}
                  </span>
                  <span className="shrink-0 text-2xs text-muted">
                    {column.count === 0 ? "vacía" : `llevan ${duration(column.medianDays ?? 0)}`}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center gap-2">
                  <div className="h-3.5 flex-1">
                    <div className="h-full rounded-r-[4px] bg-brand" style={{ width: `${(column.count / maxInColumn) * 100}%`, minWidth: column.count ? 4 : 0 }} />
                  </div>
                  <span className="w-16 shrink-0 text-xs tabular-nums">{plural(column.count, "tarea", "tareas")}</span>
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted">{plural(doneCount, "tarea lista", "tareas listas")} en total.</p>
          {bottleneck && bottleneck.oldest.length > 0 && (
            <div className="mt-4 border-t border-line pt-3">
              <h3 className="text-xs font-medium text-muted">Las que más llevan en «{bottleneck.name}»</h3>
              <ul className="mt-1">
                {bottleneck.oldest.map((task) => (
                  <TaskLink key={task._id} task={task} onOpen={onOpenTask} suffix="ahí" />
                ))}
              </ul>
            </div>
          )}
        </Section>

        <Section title="Carga del equipo" description="Tareas abiertas asignadas a cada persona, en orden alfabético. Sirve para repartir mejor, no para comparar a nadie.">
          <div className="mb-3 flex flex-wrap gap-4 text-xs text-muted">
            <span className="inline-flex items-center gap-1.5">
              <Swatch className="bg-brand" /> Al día
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Swatch className="bg-danger" /> Vencidas
            </span>
          </div>
          <ul className="flex flex-col gap-3">
            {data.workload.map((person) => {
              const onTime = person.open - person.overdue
              const details = [person.overdue && plural(person.overdue, "vencida", "vencidas"), person.inReview && plural(person.inReview, "en revisión", "en revisión")].filter(Boolean)
              return (
                <li key={person._id} className="flex items-center gap-3">
                  <Avatar name={person.name} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2 text-sm">
                      <span className="inline-flex min-w-0 items-center gap-2">
                        <span className="truncate">{person.name}</span>
                        {person.heavy && (
                          <Badge tone="attention">
                            <AlertTriangle className="size-3" aria-hidden /> Carga alta
                          </Badge>
                        )}
                      </span>
                      <span className="shrink-0 text-2xs text-muted">{details.join(", ")}</span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-2">
                      <div className="flex h-3 flex-1 gap-0.5" title={`${person.name}: ${plural(person.open, "abierta", "abiertas")}`}>
                        {onTime > 0 && <div className={cn("h-full bg-brand", person.overdue === 0 && "rounded-r-[4px]")} style={{ width: `${(onTime / maxLoad) * 100}%` }} />}
                        {person.overdue > 0 && <div className="h-full rounded-r-[4px] bg-danger" style={{ width: `${(person.overdue / maxLoad) * 100}%` }} />}
                      </div>
                      <span className="w-20 shrink-0 text-xs tabular-nums">{person.open === 0 ? "sin tareas" : plural(person.open, "abierta", "abiertas")}</span>
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
          {data.totals.unassigned > 0 && (
            <p className="mt-3 text-xs text-muted">
              Además hay <strong className="text-ink">{plural(data.totals.unassigned, "tarea abierta", "tareas abiertas")}</strong> sin responsable.
            </p>
          )}
        </Section>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Section title="Revisiones" description="Lo que espera la aprobación de un supervisor.">
          {review.waitingCount === 0 ? (
            <p className="text-sm text-muted">No hay revisiones esperando.</p>
          ) : (
            <>
              <p className="text-sm">{review.waitingCount === 1 ? "1 tarea espera revisión." : `${review.waitingCount} tareas esperan revisión.`}</p>
              <ul className="mt-2">
                {review.waiting.map((task) => (
                  <TaskLink key={task._id} task={task} onOpen={onOpenTask} suffix="esperando" />
                ))}
              </ul>
            </>
          )}
        </Section>

        <Section title="Evidencia" description="Respaldo del trabajo hecho.">
          <div className="flex flex-col gap-4">
            <Meter
              label="Columnas que la piden"
              value={evidence.requiredWithEvidence}
              total={evidence.required}
              detail={evidence.required ? `${evidence.requiredWithEvidence} de ${plural(evidence.required, "tarea tiene", "tareas tienen")} evidencia` : "Ninguna columna pide evidencia"}
            />
            <Meter
              label="Fotos de terreno con ubicación"
              value={evidence.withLocation}
              total={evidence.fromField}
              detail={evidence.fromField ? `${evidence.withLocation} de ${plural(evidence.fromField, "foto tomada", "fotos tomadas")} con la app` : "Aún no hay fotos tomadas con la app"}
            />
            {evidence.mocked > 0 && (
              <p className="flex items-center gap-1.5 text-xs text-danger">
                <Camera className="size-3.5" aria-hidden /> {plural(evidence.mocked, "foto con ubicación simulada", "fotos con ubicación simulada")}
              </p>
            )}
          </div>
        </Section>

        <Section title="Cliente" description="Respuestas a los enlaces de aprobación.">
          {client.pending + client.approved + client.rejected === 0 ? (
            <p className="text-sm text-muted">Aún no se ha enviado nada al cliente.</p>
          ) : (
            <dl className="grid grid-cols-3 gap-2 text-center">
              {[
                { label: "Esperando", value: client.pending },
                { label: "Aprobadas", value: client.approved },
                { label: "Con cambios", value: client.rejected },
              ].map((item) => (
                <div key={item.label} className="flex flex-col-reverse rounded-md bg-sunken px-2 py-3">
                  <dt className="text-2xs text-muted">{item.label}</dt>
                  <dd className="font-display text-2xl font-bold tabular-nums">{item.value}</dd>
                </div>
              ))}
            </dl>
          )}
          <p className="mt-3 inline-flex items-center gap-1.5 text-2xs text-muted">
            <UserCheck className="size-3.5" aria-hidden /> Se envían desde la ficha de cada tarea.
          </p>
        </Section>
      </div>

      <p className="text-2xs text-faint">
        Calculado con el historial del tablero el {new Date(data.generatedAt).toLocaleString("es", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}.
      </p>
    </div>
  )
}
