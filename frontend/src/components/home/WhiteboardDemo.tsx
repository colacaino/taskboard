import { useRef, useState } from "react"
import type React from "react"
import { anchorOn, arrowHead, center } from "../whiteboard/geometry"
import type { WhiteboardItem } from "../../types/Board"

const W = 640
const H = 400
const NOTE = { w: 150, h: 150 }
const FONT = '"Schibsted Grotesk", system-ui, sans-serif'

const box = (type: WhiteboardItem["type"], x: number, y: number, w: number, h: number): WhiteboardItem => ({ id: type, type, x, y, w, h })
const CARD = box("task", 372, 64, 236, 104)
const SHAPE = box("rect", 404, 262, 172, 84)

const Arrow = ({ from, to, color }: { from: WhiteboardItem; to: WhiteboardItem; color: string }) => {
  const a = anchorOn(from, center(to))
  const b = anchorOn(to, center(from))
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1
  const cut = 10
  return (
    <g>
      <line x1={a.x} y1={a.y} x2={b.x - ((b.x - a.x) / len) * cut} y2={b.y - ((b.y - a.y) / len) * cut} stroke={color} strokeWidth={3} strokeLinecap="round" />
      <polygon points={arrowHead(a, b, 3)} fill={color} stroke={color} strokeLinejoin="round" />
    </g>
  )
}

const Text = ({ x, y, w, h, children, style }: { x: number; y: number; w: number; h: number; children: React.ReactNode; style?: React.CSSProperties }) => (
  <foreignObject x={x} y={y} width={w} height={h}>
    <div className="flex size-full items-center justify-center p-3 text-center leading-tight" style={{ fontFamily: FONT, color: "#1b1733", ...style }}>
      {children}
    </div>
  </foreignObject>
)

export const WhiteboardDemo = () => {
  const svg = useRef<SVGSVGElement | null>(null)
  const [note, setNote] = useState({ x: 48, y: 52 })
  const [moved, setMoved] = useState(false)
  const drag = useRef<{ dx: number; dy: number } | null>(null)

  const toSvg = (event: React.PointerEvent) => {
    const matrix = svg.current?.getScreenCTM()
    if (!matrix) return { x: 0, y: 0 }
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse())
    return { x: point.x, y: point.y }
  }
  const place = (x: number, y: number) => {
    setNote({ x: Math.min(Math.max(x, 8), W - NOTE.w - 8), y: Math.min(Math.max(y, 8), H - NOTE.h - 8) })
    setMoved(true)
  }

  const sticky = box("sticky", note.x, note.y, NOTE.w, NOTE.h)

  return (
    <figure className="m-0">
      <div className="overflow-hidden rounded-xl bg-[#fbfaff] shadow-pop ring-1 ring-white/10">
        <svg
          ref={svg}
          viewBox={`0 0 ${W} ${H}`}
          className="block h-auto w-full touch-none select-none"
          role="img"
          aria-label="Pizarra de ejemplo: una nota unida con una flecha a la tarjeta de una tarea del tablero, que a su vez apunta a un rectángulo. Otra persona edita en vivo."
        >
          <defs>
            <pattern id="demo-dots" width="24" height="24" patternUnits="userSpaceOnUse">
              <circle cx="12" cy="12" r="1.2" fill="#d6d1e6" />
            </pattern>
            <filter id="demo-shadow" x="-10%" y="-10%" width="120%" height="130%">
              <feDropShadow dx="0" dy="3" stdDeviation="4" floodColor="#1f1452" floodOpacity="0.18" />
            </filter>
          </defs>
          <rect width={W} height={H} fill="url(#demo-dots)" />

          <rect x={52} y={238} width={150} height={120} rx={3} fill="#c5e4ff" filter="url(#demo-shadow)" />
          <Text x={52} y={238} w={150} h={120} style={{ fontSize: 15, fontWeight: 500 }}>
            ¿Stand de 3 × 3 o de 3 × 6?
          </Text>
          <path d="M66 330 Q 100 340 130 332 T 190 334" fill="none" stroke="#ffb627" strokeWidth={4} strokeLinecap="round" />

          <Arrow from={sticky} to={CARD} color="#1b1733" />
          <Arrow from={CARD} to={SHAPE} color="#4a2bd6" />

          <foreignObject x={CARD.x} y={CARD.y} width={CARD.w} height={CARD.h}>
            <div
              className="flex size-full flex-col gap-1.5 rounded-[10px] border bg-white p-3"
              style={{ fontFamily: FONT, borderColor: "#dcd7ee", borderLeft: "6px solid #ffb627", boxShadow: "0 6px 16px -8px rgb(31 20 82 / 0.35)" }}
            >
              <div className="flex items-center gap-1.5 text-[11px] font-medium">
                <span className="rounded-sm px-1.5 py-0.5" style={{ background: "#f1eefc", color: "#3b22b0" }}>
                  En revisión
                </span>
                <span className="font-semibold" style={{ color: "#a86a00" }}>
                  Espera visto bueno
                </span>
              </div>
              <p className="text-[15px] leading-snug font-semibold" style={{ color: "#1b1733" }}>
                Diseñar el stand de la feria
              </p>
              <p className="mt-auto text-[11px]" style={{ color: "#5d5874" }}>
                Lucía Paredes
              </p>
            </div>
          </foreignObject>

          <rect x={SHAPE.x} y={SHAPE.y} width={SHAPE.w} height={SHAPE.h} rx={8} fill="#e7e1ff" stroke="#4a2bd6" strokeWidth={3} />
          <Text x={SHAPE.x} y={SHAPE.y} w={SHAPE.w} h={SHAPE.h} style={{ fontSize: 15 }}>
            Imprimir con 2 semanas de margen
          </Text>
          <rect x={SHAPE.x - 5} y={SHAPE.y - 5} width={SHAPE.w + 10} height={SHAPE.h + 10} rx={6} fill="none" stroke="#0b8a7a" strokeWidth={2} />
          <rect x={SHAPE.x - 5} y={SHAPE.y - 27} width={132} height={20} rx={3} fill="#0b8a7a" />
          <text x={SHAPE.x + 2} y={SHAPE.y - 13} fill="#fff" fontSize={11} fontWeight={600} style={{ fontFamily: FONT }}>
            Tomás está escribiendo
          </text>

          <g
            tabIndex={0}
            role="button"
            aria-label="Nota que se puede mover: arrástrala o usa las flechas del teclado"
            className="cursor-grab outline-none focus-visible:[&>rect:first-child]:stroke-[#4a2bd6] active:cursor-grabbing"
            onPointerDown={(event) => {
              const p = toSvg(event)
              drag.current = { dx: p.x - note.x, dy: p.y - note.y }
              event.currentTarget.setPointerCapture(event.pointerId)
            }}
            onPointerMove={(event) => {
              if (!drag.current) return
              const p = toSvg(event)
              place(p.x - drag.current.dx, p.y - drag.current.dy)
            }}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
            onKeyDown={(event) => {
              const step = event.shiftKey ? 40 : 12
              const delta: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }
              const move = delta[event.key]
              if (!move) return
              event.preventDefault()
              place(note.x + move[0], note.y + move[1])
            }}
          >
            <rect x={note.x} y={note.y} width={NOTE.w} height={NOTE.h} rx={3} fill="#fff1a8" stroke="transparent" strokeWidth={3} filter="url(#demo-shadow)" />
            <Text x={note.x} y={note.y} w={NOTE.w} h={NOTE.h} style={{ fontSize: 17, fontWeight: 500 }}>
              Llevar muestras de cerámica a la feria
            </Text>
          </g>

          <g className="motion-safe:animate-[demo-cursor_7s_ease-in-out_infinite]">
            <path d="M300 214l7 17 2.4-6.8 7.6-2.6z" fill="#d6336c" stroke="#fff" strokeWidth={1.4} strokeLinejoin="round" />
            <rect x={318} y={226} width={46} height={19} rx={3} fill="#d6336c" />
            <text x={325} y={239} fill="#fff" fontSize={11} fontWeight={600} style={{ fontFamily: FONT }}>
              Paula
            </text>
          </g>
        </svg>
      </div>
      <figcaption className="mt-3 text-xs text-on-deep-muted">{moved ? "Así se comportan las flechas en tu pizarra: siempre unidas a lo que conectan." : "Pruébalo: arrastra la nota amarilla y mira cómo la flecha la sigue."}</figcaption>
    </figure>
  )
}
