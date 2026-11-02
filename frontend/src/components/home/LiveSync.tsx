import { useEffect, useRef, useState } from "react"
import type React from "react"
import { ArrowRight, Wifi } from "lucide-react"
import { Avatar, cn } from "../ui"
import { useInView, useReducedMotion } from "./motion"

type Col = "todo" | "doing" | "done"
const COLS: Array<{ key: Col; name: string; color: string }> = [
  { key: "todo", name: "Por hacer", color: "#fee2e2" },
  { key: "doing", name: "En curso", color: "#fef3c7" },
  { key: "done", name: "Listo", color: "#dcfce7" },
]
const NEXT: Record<Col, Col> = { todo: "doing", doing: "done", done: "todo" }
const NAME: Record<Col, string> = { todo: "Por hacer", doing: "En curso", done: "Listo" }

const CARDS = [
  { id: "fotos", title: "Fotos del piloto", person: "Lucía Paredes" },
  { id: "stand", title: "Reservar stand en la feria", person: "Andrea Ruiz" },
  { id: "brochure", title: "Brochure digital", person: "Tomás Vidal" },
]
const START: Record<string, Col> = { fotos: "todo", stand: "doing", brochure: "doing" }
const LAG = 380

type Notice = { id: number; text: string }

const Screen = ({
  label,
  owner,
  positions,
  flash,
  notice,
  onMove,
}: {
  label: string
  owner: string
  positions: Record<string, Col>
  flash: string | null
  notice: Notice | null
  onMove?: (id: string) => void
}) => (
  <div className="relative overflow-hidden rounded-xl border border-line bg-canvas shadow-pop">
    <div className="flex items-center gap-2 border-b border-line bg-surface px-3 py-2">
      <span className="flex gap-1" aria-hidden>
        <span className="size-2 rounded-full bg-[#ff6159]" />
        <span className="size-2 rounded-full bg-[#ffbd2e]" />
        <span className="size-2 rounded-full bg-[#28c941]" />
      </span>
      <span className="ml-2 text-2xs font-semibold">{label}</span>
      <span className="ml-auto flex items-center gap-1.5 text-2xs text-muted">
        <Avatar name={owner} size="sm" />
      </span>
    </div>
    <div className="grid grid-cols-3 gap-1.5 p-2">
      {COLS.map((col) => (
        <div key={col.key} className="col-tint flex min-h-40 flex-col gap-1.5 rounded-md p-1.5" style={{ "--col": col.color } as React.CSSProperties}>
          <p className="px-0.5 text-[11px] font-bold">{col.name}</p>
          {CARDS.filter((card) => positions[card.id] === col.key).map((card) => {
            const content = (
              <>
                <span className="text-[11px] leading-tight font-medium">{card.title}</span>
                <span className="mt-1.5 flex items-center justify-between">
                  <Avatar name={card.person} size="sm" />
                  {onMove && <ArrowRight className="size-3 text-faint" />}
                </span>
              </>
            )
            const className = cn(
              "flex animate-[pop-in_260ms_ease-out] flex-col rounded-[5px] bg-surface p-1.5 text-left shadow-edge",
              flash === card.id && "animate-[flash_900ms_ease-out]",
            )
            return onMove ? (
              <button
                key={`${card.id}-${col.key}`}
                type="button"
                onClick={() => onMove(card.id)}
                aria-label={`Mover "${card.title}" a ${NAME[NEXT[col.key]]}`}
                className={cn(className, "cursor-pointer transition-transform hover:-translate-y-0.5 hover:shadow-lift")}
              >
                {content}
              </button>
            ) : (
              <div key={`${card.id}-${col.key}`} className={className}>
                {content}
              </div>
            )
          })}
        </div>
      ))}
    </div>
    {notice && (
      <p key={notice.id} className="absolute right-2 bottom-2 left-2 animate-[toast-up_2.6s_ease-out_both] rounded-md bg-deep px-2.5 py-1.5 text-2xs text-on-deep shadow-pop">
        {notice.text}
      </p>
    )}
  </div>
)

export const LiveSync = () => {
  const root = useRef<HTMLDivElement | null>(null)
  const inView = useInView(root, { threshold: 0.4 })
  const reduced = useReducedMotion()
  const [mine, setMine] = useState(START)
  const [theirs, setTheirs] = useState(START)
  const [flash, setFlash] = useState<{ mine: string | null; theirs: string | null }>({ mine: null, theirs: null })
  const [notice, setNotice] = useState<{ mine: Notice | null; theirs: Notice | null }>({ mine: null, theirs: null })
  const [lastTouch, setLastTouch] = useState(0)
  const counter = useRef(0)
  const theirsRef = useRef(START)
  const timers = useRef<number[]>([])

  useEffect(() => () => timers.current.forEach((id) => window.clearTimeout(id)), [])

  const later = (fn: () => void, ms: number) => timers.current.push(window.setTimeout(fn, ms))

  const moveMine = (id: string) => {
    const to = NEXT[mine[id]]
    setMine((prev) => ({ ...prev, [id]: to }))
    setLastTouch(Date.now())
    const title = CARDS.find((card) => card.id === id)!.title
    later(() => {
      theirsRef.current = { ...theirsRef.current, [id]: to }
      setTheirs(theirsRef.current)
      setFlash((prev) => ({ ...prev, theirs: id }))
      setNotice((prev) => ({ ...prev, theirs: { id: ++counter.current, text: `Andrea movió "${title}" a ${NAME[to]}` } }))
    }, reduced ? 0 : LAG)
  }

  useEffect(() => {
    if (!inView || reduced) return
    const id = window.setInterval(() => {
      if (Date.now() - lastTouch < 6000) return
      const card = CARDS[Math.floor(Math.random() * CARDS.length)]
      const to = NEXT[theirsRef.current[card.id]]
      theirsRef.current = { ...theirsRef.current, [card.id]: to }
      setTheirs(theirsRef.current)
      later(() => {
        setMine((current) => ({ ...current, [card.id]: to }))
        setFlash((current) => ({ ...current, mine: card.id }))
        setNotice((current) => ({ ...current, mine: { id: ++counter.current, text: `Lucía movió "${card.title}" a ${NAME[to]}` } }))
      }, LAG)
    }, 3200)
    return () => window.clearInterval(id)
  }, [inView, reduced, lastTouch])

  return (
    <div ref={root}>
      <div className="grid gap-4 md:grid-cols-[1fr_auto_1fr] md:items-center">
        <Screen label="Tu pantalla" owner="Andrea Ruiz" positions={mine} flash={flash.mine} notice={notice.mine} onMove={moveMine} />
        <div className="flex items-center justify-center gap-2 text-2xs font-medium text-brand-ink md:flex-col" aria-hidden>
          <Wifi className="size-4 motion-safe:animate-pulse" />
          <span>en vivo</span>
        </div>
        <Screen label="Pantalla de Lucía, en otra oficina" owner="Lucía Paredes" positions={theirs} flash={flash.theirs} notice={notice.theirs} />
      </div>
      <p className="mt-4 text-center text-xs text-muted">Toca una tarjeta de tu pantalla para moverla. Lucía la ve al instante, sin recargar.</p>
    </div>
  )
}
