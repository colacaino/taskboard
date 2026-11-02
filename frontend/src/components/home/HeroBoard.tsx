import { useCallback, useEffect, useRef, useState } from "react"
import type React from "react"
import { CalendarDays, Check, CheckSquare, FileCheck2, Lock, MessageSquare, Play, RotateCcw, X } from "lucide-react"
import { Avatar, Badge, ReviewTag, buttonClasses, cn, tintFor } from "../ui"
import { personColor } from "../whiteboard/palette"
import { useInView, useReducedMotion, withTransition } from "./motion"

type Stage = "working" | "evidence" | "review" | "approved" | "rejected"
type Column = "doing" | "review" | "done"

interface SampleCard {
  title: string
  meta: string
  person: string
  tag?: string
  review?: "approved"
  due?: boolean
}

const COLUMNS: Array<{ key: Column; name: string; color: string; evidence?: boolean; cards: SampleCard[] }> = [
  {
    key: "doing",
    name: "En curso",
    color: "#fef3c7",
    cards: [
      { title: "Inventario de bodega norte", meta: "3/5", person: "Lucía Paredes", tag: "Bodega" },
      { title: "Cotización cliente Andes", meta: "Mañana", person: "Martín Soto", due: true },
    ],
  },
  { key: "review", name: "En revisión", color: "#e0e7ff", evidence: true, cards: [] },
  {
    key: "done",
    name: "Aprobado",
    color: "#dcfce7",
    cards: [{ title: "Manual de onboarding v2", meta: "4/4", person: "Andrea Ruiz", tag: "RR. HH.", review: "approved" }],
  },
]

const columnOf: Record<Stage, Column> = { working: "doing", evidence: "doing", review: "review", approved: "done", rejected: "doing" }

type Cursor = { name: string; x: number; y: number; visible: boolean }

const SmallCard = ({ card }: { card: SampleCard }) => (
  <div className="flex flex-col gap-2 rounded-md bg-surface px-3 pt-2.5 pb-2.5 shadow-edge">
    {card.review && <ReviewTag status={card.review} className="self-start" />}
    <p className="text-[13px] leading-snug font-medium">{card.title}</p>
    <div className="flex items-center gap-2 text-2xs text-muted">
      {card.tag && <span className={cn("rounded-sm px-1.5 py-0.5 font-medium", tintFor(card.tag.toLowerCase()))}>{card.tag}</span>}
      <span className={cn("inline-flex items-center gap-1 tabular-nums", card.due && "text-danger")}>
        {card.due ? <CalendarDays className="size-3.5" /> : <CheckSquare className="size-3.5" />}
        {card.meta}
      </span>
      <span className="ml-auto">
        <Avatar name={card.person} size="sm" />
      </span>
    </div>
  </div>
)

interface FeaturedProps {
  stage: Stage
  checks: number
  showHint: boolean
  onDecide: (next: "approved" | "rejected" | "review") => void
}

const FeaturedCard = ({ stage, checks, showHint, onDecide }: FeaturedProps) => (
  <div
    data-anchor="card"
    className={cn("relative flex flex-col gap-2.5 rounded-md border-2 bg-surface px-3.5 pt-3 pb-3 shadow-lift", stage === "review" ? "border-highlight" : "border-transparent")}
    style={{ viewTransitionName: "featured-card" } as React.CSSProperties}
  >
    {stage === "review" && <ReviewTag status="pending" className="self-start" />}
    {(stage === "approved" || stage === "rejected") && <ReviewTag key={stage} status={stage} size="lg" className="stamp-land my-1 self-start" />}
    <p className="text-sm leading-snug font-semibold">Informe de visita a obra, semana 42</p>
    {stage !== "working" && (
      <div className="flex flex-wrap gap-1.5">
        <span className="inline-flex animate-[pop-in_260ms_ease-out] items-center gap-1.5 rounded-sm bg-ok-soft px-1.5 py-0.5 text-2xs font-medium text-ok">
          <FileCheck2 className="size-3" />
          acta_visita_s42.pdf
        </span>
        <span className="inline-flex animate-[pop-in_260ms_120ms_ease-out_both] items-center gap-1.5 rounded-sm bg-ok-soft px-1.5 py-0.5 text-2xs font-medium text-ok">
          <FileCheck2 className="size-3" />3 fotos
        </span>
      </div>
    )}
    {stage === "rejected" && (
      <p className="flex gap-2 rounded-sm bg-danger-soft px-2 py-1.5 text-2xs text-ink">
        <MessageSquare className="mt-px size-3.5 shrink-0 text-danger" />
        <span>
          <span className="font-semibold">Tú:</span> falta la foto del tablero eléctrico.
        </span>
      </p>
    )}
    <div className="flex items-center gap-2 text-2xs text-muted">
      <span data-anchor="checklist" className={cn("inline-flex items-center gap-1 tabular-nums", checks === 6 && "text-ok")}>
        <CheckSquare className="size-3.5" />
        <span key={checks} className="animate-[pop-in_220ms_ease-out]">
          {checks}/6
        </span>
      </span>
      <span className="ml-auto">
        <Avatar name="Tomás Vidal" size="sm" />
      </span>
    </div>
    {stage === "review" && (
      <div className="relative -mx-3.5 -mb-3 mt-0.5 flex flex-wrap items-center justify-end gap-2 rounded-b-[6px] border-t border-line bg-canvas px-3 py-2.5">
        {showHint && (
          <span className="pointer-events-none absolute -top-9 right-2 animate-[nudge_1.6s_ease-in-out_infinite] rounded-md bg-highlight px-2 py-1 text-2xs font-semibold whitespace-nowrap text-on-highlight shadow-lift">
            Tu turno: revísala
            <span aria-hidden className="absolute -bottom-1 right-6 size-2 rotate-45 bg-highlight" />
          </span>
        )}
        <button type="button" onClick={() => onDecide("rejected")} className={buttonClasses("secondary", "sm", "h-7 px-2.5")}>
          <X /> Rechazar
        </button>
        <button type="button" data-anchor="approve" onClick={() => onDecide("approved")} className={buttonClasses("primary", "sm", "h-7 px-2.5")}>
          <Check /> Aprobar
        </button>
      </div>
    )}
    {(stage === "approved" || stage === "rejected") && (
      <button type="button" onClick={() => onDecide("review")} className="inline-flex items-center gap-1.5 self-start rounded-sm text-2xs font-medium text-brand-ink hover:underline">
        <RotateCcw className="size-3" />
        Devolver a revisión
      </button>
    )}
  </div>
)

export const HeroBoard = () => {
  const root = useRef<HTMLDivElement | null>(null)
  const inView = useInView(root, { threshold: 0.3 })
  const reduced = useReducedMotion()

  const [stage, setStage] = useState<Stage>("working")
  const [placed, setPlaced] = useState<Column>("doing")
  const [checks, setChecks] = useState(5)
  const [cursor, setCursor] = useState<Cursor>({ name: "Tomás Vidal", x: 40, y: 40, visible: false })
  const [interacted, setInteracted] = useState(false)
  const [run, setRun] = useState(0)
  const timers = useRef<number[]>([])
  const latest = useRef<Stage>("working")

  const clearTimers = () => {
    timers.current.forEach((id) => window.clearTimeout(id))
    timers.current = []
  }

  const pointAt = useCallback((name: string, anchor: string) => {
    const box = root.current?.getBoundingClientRect()
    const target = root.current?.querySelector(`[data-anchor="${anchor}"]`)?.getBoundingClientRect()
    if (!box || !target) return
    setCursor({ name, x: target.left - box.left + target.width * 0.55, y: target.top - box.top + target.height * 0.6, visible: true })
  }, [])

  const decide = useCallback((next: Stage, fromVisitor: boolean) => {
    if (fromVisitor) {
      clearTimers()
      setInteracted(true)
      setCursor((prev) => ({ ...prev, visible: false }))
    }
    latest.current = next
    if (next === "review" || reduced) {
      withTransition(() => {
        setStage(next)
        setPlaced(columnOf[next])
      })
      return
    }
    setStage(next)
    const id = window.setTimeout(() => {
      if (latest.current === next) withTransition(() => setPlaced(columnOf[next]))
    }, 650)
    timers.current.push(id)
  }, [reduced])

  useEffect(() => {
    if (!inView || interacted || reduced) return
    const steps: Array<[number, () => void]> = [
      [0, () => {
        latest.current = "working"
        setChecks(5)
        withTransition(() => {
          setStage("working")
          setPlaced("doing")
        })
      }],
      [900, () => pointAt("Tomás Vidal", "checklist")],
      [800, () => setChecks(6)],
      [700, () => pointAt("Tomás Vidal", "card")],
      [600, () => setStage("evidence")],
      [1200, () => {
        setCursor((prev) => ({ ...prev, visible: false }))
        latest.current = "review"
        withTransition(() => {
          setStage("review")
          setPlaced("review")
        })
      }],
      [7000, () => pointAt("Andrea Ruiz", "approve")],
      [900, () => decide("approved", false)],
      [1200, () => setCursor((prev) => ({ ...prev, visible: false }))],
      [3800, () => setRun((value) => value + 1)],
    ]
    let at = 0
    for (const [delay, step] of steps) {
      at += delay
      timers.current.push(window.setTimeout(step, at))
    }
    return clearTimers
  }, [inView, interacted, reduced, run, pointAt, decide])

  useEffect(() => clearTimers, [])

  useEffect(() => {
    if (!reduced || interacted) return
    setChecks(6)
    setStage("review")
    setPlaced("review")
  }, [reduced, interacted])

  const replay = () => {
    clearTimers()
    setInteracted(false)
    setRun((value) => value + 1)
  }

  return (
    <div ref={root} className="relative">
      <div className="rounded-xl bg-canvas p-2.5 text-ink shadow-pop ring-1 ring-black/5 sm:p-3">
        <div className="flex items-center gap-3 px-1.5 pt-0.5 pb-3">
          <span className="font-display text-sm font-bold">Obras zona sur</span>
          <Badge tone="attention">
            <Lock /> Supervisado
          </Badge>
          <span className="ml-auto flex items-center gap-2 text-2xs text-muted">
            <span className="relative flex size-2">
              <span className="absolute inset-0 rounded-full bg-ok opacity-60 motion-safe:animate-ping" />
              <span className="relative size-2 rounded-full bg-ok" />
            </span>
            <span className="hidden sm:inline">3 personas en vivo</span>
          </span>
        </div>
        <div className="grid gap-2.5 sm:grid-cols-3">
          {COLUMNS.map((column) => {
            const hasFeatured = placed === column.key
            return (
              <section
                key={column.key}
                aria-label={column.name}
                className={cn("col-tint flex flex-col gap-2 rounded-lg border-t-[3px] p-2 [border-top-color:var(--col-strong)]", !hasFeatured && "hidden sm:flex")}
                style={{ "--col": column.color } as React.CSSProperties}
              >
                <header className="flex items-center gap-2 px-1 pt-0.5 pb-0.5">
                  <span aria-hidden className="size-2 rounded-full bg-[var(--col-strong)]" />
                  <span className="font-display text-[13px] font-bold">{column.name}</span>
                  {column.evidence && (
                    <span className="text-brand-ink" title="Pide evidencia">
                      <FileCheck2 className="size-3.5" />
                    </span>
                  )}
                  <span className="ml-auto rounded-full bg-surface/80 px-1.5 text-2xs text-muted tabular-nums">{column.cards.length + (hasFeatured ? 1 : 0)}</span>
                </header>
                {hasFeatured && <FeaturedCard stage={stage} checks={checks} showHint={!interacted} onDecide={(next) => decide(next, true)} />}
                {column.cards.map((card) => (
                  <SmallCard key={card.title} card={card} />
                ))}
                {column.cards.length === 0 && !hasFeatured && <p className="rounded-md border border-dashed border-ink/10 py-5 text-center text-2xs text-muted">Sin tareas</p>}
              </section>
            )
          })}
        </div>
      </div>

      <div
        aria-hidden
        className={cn("pointer-events-none absolute top-0 left-0 z-10 transition-[transform,opacity] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]", cursor.visible ? "opacity-100" : "opacity-0")}
        style={{ transform: `translate(${cursor.x}px, ${cursor.y}px)` }}
      >
        <svg viewBox="0 0 16 16" className="size-5 drop-shadow">
          <path d="M1 1l5.5 13 1.8-5.2L13.5 7z" fill={personColor(cursor.name)} stroke="#fff" strokeWidth="1.2" strokeLinejoin="round" />
        </svg>
        <span className="ml-4 inline-block rounded-sm px-1.5 py-0.5 text-2xs font-semibold whitespace-nowrap text-white shadow-edge" style={{ background: personColor(cursor.name) }}>
          {cursor.name.split(" ")[0]}
        </span>
      </div>

      <p className="mt-3 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center text-xs text-on-deep-muted">
        {interacted ? "Así se ve para todo el equipo, en vivo." : "Mira cómo avanza la tarea. Cuando llegue a revisión, decides tú."}
        {interacted && (
          <button type="button" onClick={replay} className="inline-flex items-center gap-1 font-medium text-highlight hover:underline">
            <Play className="size-3" /> Ver de nuevo
          </button>
        )}
      </p>
    </div>
  )
}
