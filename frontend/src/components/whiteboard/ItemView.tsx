import { memo, useEffect, useLayoutEffect, useRef } from "react"
import type React from "react"
import type { WhiteboardItem } from "../../types/Board"
import { getFileUrl } from "../../services/authAPI"
import { arrowHead, diamondPoints, smoothPath, type Point } from "./geometry"
import { inkOn } from "./palette"

export interface TaskCardInfo {
  title: string
  column: string
  columnColor?: string
  assignees: string[]
  review?: "pending" | "approved" | "rejected"
  done: boolean
}

interface Props {
  item: WhiteboardItem
  ends?: [Point, Point]
  task?: TaskCardInfo | null
  editing?: boolean
  zoom: number
  onText?: (id: string, text: string, height?: number) => void
  onTextDone?: () => void
}

const FONT = '"Schibsted Grotesk", system-ui, sans-serif'

const InlineEditor = ({ item, align, color, onText, onTextDone }: { item: WhiteboardItem; align: "center" | "left"; color: string } & Pick<Props, "onText" | "onTextDone">) => {
  const ref = useRef<HTMLTextAreaElement | null>(null)
  const grow = () => {
    const el = ref.current
    if (!el) return
    el.style.height = "auto"
    el.style.height = `${el.scrollHeight}px`
  }
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
    grow()
  }, [])
  return (
    <textarea
      ref={ref}
      aria-label="Texto del elemento"
      defaultValue={item.text ?? ""}
      rows={1}
      spellCheck
      onChange={(event) => {
        grow()
        onText?.(item.id, event.target.value, item.type === "text" ? event.target.scrollHeight + 8 : undefined)
      }}
      onKeyDown={(event) => {
        event.stopPropagation()
        if (event.key === "Escape" || (event.key === "Enter" && (event.ctrlKey || event.metaKey))) {
          event.preventDefault()
          onTextDone?.()
        }
      }}
      onBlur={() => onTextDone?.()}
      onPointerDown={(event) => event.stopPropagation()}
      className="w-full resize-none overflow-hidden border-0 bg-transparent p-0 outline-none"
      style={{ font: "inherit", color, textAlign: align, lineHeight: 1.25 }}
    />
  )
}

const BoxText = ({ item, editing, color, align, autoFit, onText, onTextDone }: Pick<Props, "item" | "editing" | "onText" | "onTextDone"> & { color: string; align: "center" | "left"; autoFit?: boolean }) => {
  const box = useRef<HTMLDivElement | null>(null)
  const base = item.fontSize ?? 20
  useLayoutEffect(() => {
    const el = box.current
    if (!el || !autoFit) return
    let size = base
    el.style.fontSize = `${size}px`
    while (size > 10 && (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1)) {
      size -= 1
      el.style.fontSize = `${size}px`
    }
  }, [autoFit, base, item.text, item.w, item.h, editing])
  const pad = item.type === "text" ? 2 : Math.min(16, item.w * 0.08)
  return (
    <foreignObject x={item.x} y={item.y} width={Math.max(item.w, 1)} height={Math.max(item.h, 1)} style={{ overflow: "visible" }}>
      <div
        ref={box}
        className="flex size-full overflow-hidden"
        style={{
          fontFamily: FONT,
          fontSize: base,
          fontWeight: item.type === "sticky" ? 500 : 400,
          color,
          padding: pad,
          lineHeight: 1.25,
          alignItems: align === "center" ? "center" : "flex-start",
          justifyContent: align === "center" ? "center" : "flex-start",
          textAlign: align,
          whiteSpace: "pre-wrap",
          overflowWrap: "anywhere",
          ...(item.type === "diamond" ? { padding: `${item.h * 0.22}px ${item.w * 0.22}px` } : item.type === "ellipse" ? { padding: `${item.h * 0.14}px ${item.w * 0.14}px` } : {}),
        }}
      >
        {editing ? (
          <InlineEditor item={item} align={align} color={color} onText={onText} onTextDone={onTextDone} />
        ) : (
          <span className="w-full">{item.text}</span>
        )}
      </div>
    </foreignObject>
  )
}

const REVIEW: Record<NonNullable<TaskCardInfo["review"]>, { label: string; color: string }> = {
  pending: { label: "En revisión", color: "#a86a00" },
  approved: { label: "Aprobada", color: "#0f8a5b" },
  rejected: { label: "Rechazada", color: "#d93a26" },
}

const TaskCard = ({ item, task }: { item: WhiteboardItem; task?: TaskCardInfo | null }) => (
  <foreignObject x={item.x} y={item.y} width={item.w} height={item.h}>
    <div
      className="flex size-full flex-col gap-1.5 overflow-hidden rounded-[10px] border bg-white p-3 text-left"
      style={{ fontFamily: FONT, borderColor: "#dcd7ee", boxShadow: "0 1px 0 rgb(31 20 82 / 0.06), 0 6px 16px -8px rgb(31 20 82 / 0.35)", borderLeft: `6px solid ${task?.columnColor || "#4a2bd6"}` }}
    >
      {task ? (
        <>
          <div className="flex items-center gap-1.5 text-[11px] font-medium" style={{ color: "#5d5874" }}>
            <span className="truncate rounded-sm px-1.5 py-0.5" style={{ background: "#f1eefc", color: "#3b22b0" }}>
              {task.column}
            </span>
            {task.review && (
              <span className="shrink-0 font-semibold" style={{ color: REVIEW[task.review].color }}>
                {REVIEW[task.review].label}
              </span>
            )}
          </div>
          <p className="line-clamp-2 text-[15px] leading-snug font-semibold" style={{ color: "#1b1733", textDecoration: task.done ? "line-through" : undefined }}>
            {task.title}
          </p>
          {task.assignees.length > 0 && (
            <p className="mt-auto truncate text-[11px]" style={{ color: "#5d5874" }}>
              {task.assignees.join(", ")}
            </p>
          )}
        </>
      ) : (
        <p className="m-auto text-center text-[13px]" style={{ color: "#8d89a0" }}>
          Esta tarea ya no existe en el tablero
        </p>
      )}
    </div>
  </foreignObject>
)

const ItemViewBase = ({ item, ends, task, editing, zoom, onText, onTextDone }: Props) => {
  const hitWidth = Math.max((item.strokeWidth ?? 2) + 6, 14 / zoom)
  const common = { "data-id": item.id } as React.SVGProps<SVGGElement>

  switch (item.type) {
    case "path": {
      const d = smoothPath(item.points ?? [], item.x, item.y)
      return (
        <g {...common}>
          <path d={d} fill="none" stroke="transparent" strokeWidth={hitWidth} strokeLinecap="round" strokeLinejoin="round" />
          <path d={d} fill="none" stroke={item.stroke} strokeWidth={item.strokeWidth} strokeLinecap="round" strokeLinejoin="round" opacity={(item.strokeWidth ?? 0) >= 16 ? 0.55 : 1} />
        </g>
      )
    }
    case "line":
    case "arrow": {
      const [a, b] = ends ?? [
        { x: item.x, y: item.y },
        { x: item.x + item.w, y: item.y + item.h },
      ]
      const sw = item.strokeWidth ?? 3
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1
      const cut = item.type === "arrow" ? Math.min(len, 6 + sw * 1.6) : 0
      const end = { x: b.x - ((b.x - a.x) / len) * cut, y: b.y - ((b.y - a.y) / len) * cut }
      return (
        <g {...common}>
          <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="transparent" strokeWidth={hitWidth} strokeLinecap="round" />
          <line x1={a.x} y1={a.y} x2={end.x} y2={end.y} stroke={item.stroke} strokeWidth={sw} strokeLinecap="round" />
          {item.type === "arrow" && <polygon points={arrowHead(a, b, sw)} fill={item.stroke} stroke={item.stroke} strokeWidth={1} strokeLinejoin="round" />}
        </g>
      )
    }
    case "rect":
    case "ellipse":
    case "diamond": {
      const shape = {
        fill: item.fill ?? "transparent",
        stroke: item.stroke,
        strokeWidth: item.strokeWidth,
        pointerEvents: "all" as const,
        strokeLinejoin: "round" as const,
      }
      return (
        <g {...common}>
          {item.type === "rect" && <rect x={item.x} y={item.y} width={item.w} height={item.h} rx={Math.min(8, item.w / 6, item.h / 6)} {...shape} />}
          {item.type === "ellipse" && <ellipse cx={item.x + item.w / 2} cy={item.y + item.h / 2} rx={item.w / 2} ry={item.h / 2} {...shape} />}
          {item.type === "diamond" && <polygon points={diamondPoints(item)} {...shape} />}
          {(item.text || editing) && <BoxText item={item} editing={editing} color={inkOn(item.fill)} align="center" autoFit onText={onText} onTextDone={onTextDone} />}
        </g>
      )
    }
    case "sticky":
      return (
        <g {...common}>
          <rect x={item.x} y={item.y} width={item.w} height={item.h} rx={3} fill={item.fill} filter="url(#wb-sticky-shadow)" />
          <BoxText item={item} editing={editing} color="#1b1733" align="center" autoFit onText={onText} onTextDone={onTextDone} />
        </g>
      )
    case "text":
      return (
        <g {...common}>
          <rect x={item.x} y={item.y} width={item.w} height={item.h} fill="transparent" pointerEvents="all" />
          <BoxText item={item} editing={editing} color={item.stroke ?? "#1b1733"} align="left" onText={onText} onTextDone={onTextDone} />
        </g>
      )
    case "image":
      return (
        <g {...common}>
          <rect x={item.x} y={item.y} width={item.w} height={item.h} fill="#f1eff7" />
          <image href={item.src ? getFileUrl(item.src) : undefined} x={item.x} y={item.y} width={item.w} height={item.h} preserveAspectRatio="none" />
        </g>
      )
    case "task":
      return (
        <g {...common}>
          <TaskCard item={item} task={task} />
        </g>
      )
    default:
      return null
  }
}

const sameEnds = (a?: [Point, Point], b?: [Point, Point]) =>
  a === b || (!!a && !!b && a[0].x === b[0].x && a[0].y === b[0].y && a[1].x === b[1].x && a[1].y === b[1].y)

export const ItemView = memo(
  ItemViewBase,
  (prev, next) =>
    prev.item === next.item &&
    sameEnds(prev.ends, next.ends) &&
    prev.task === next.task &&
    prev.editing === next.editing &&
    prev.zoom === next.zoom &&
    prev.onText === next.onText &&
    prev.onTextDone === next.onTextDone,
)
