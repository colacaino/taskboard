import { useLayoutEffect, useRef, useState } from "react"
import type React from "react"
import { BringToFront, Copy, ExternalLink, ListPlus, SendToBack, Trash2 } from "lucide-react"
import type { WhiteboardItem } from "../../types/Board"
import { cn } from "../ui"
import { FILLS, FONT_SIZES, STICKIES, STROKES, WIDTHS } from "./palette"
import { FontSizePicker, Swatches, WidthPicker } from "./Toolbar"

export type StylePatch = Partial<Pick<WhiteboardItem, "stroke" | "fill" | "strokeWidth" | "fontSize">>

interface Props {
  items: WhiteboardItem[]
  left: number
  top: number
  minLeft: number
  maxRight: number
  onStyle: (patch: StylePatch) => void
  onFront: () => void
  onBack: () => void
  onDuplicate: () => void
  onDelete: () => void
  onOpenTask?: () => void
  onToTask?: () => void
}

type Panel = "stroke" | "fill" | "sticky" | "width" | "font" | null

const BarButton = ({ label, onClick, children, active }: { label: string; onClick: () => void; children: React.ReactNode; active?: boolean }) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    aria-expanded={active}
    onClick={onClick}
    className={cn("inline-flex h-8 min-w-8 items-center justify-center gap-1.5 rounded-md px-1.5 text-xs [&_svg]:size-4", active ? "bg-brand-soft text-brand-ink" : "text-ink hover:bg-sunken")}
  >
    {children}
  </button>
)

const Dot = ({ color, square }: { color?: string; square?: boolean }) => (
  <span
    className={cn("size-4 ring-1 ring-black/20 ring-inset", square ? "rounded-xs" : "rounded-full")}
    style={color === "transparent" ? { background: "linear-gradient(135deg, #fff 45%, #d93a26 45%, #d93a26 55%, #fff 55%)" } : { backgroundColor: color }}
  />
)

const shared = <K extends keyof WhiteboardItem>(items: WhiteboardItem[], key: K) => {
  const values = new Set(items.map((item) => item[key]))
  return values.size === 1 ? (items[0][key] as WhiteboardItem[K]) : undefined
}

export const ContextBar = ({ items, left, top, minLeft, maxRight, onStyle, onFront, onBack, onDuplicate, onDelete, onOpenTask, onToTask }: Props) => {
  const [panel, setPanel] = useState<Panel>(null)
  const bar = useRef<HTMLDivElement | null>(null)
  const [barWidth, setBarWidth] = useState(0)
  useLayoutEffect(() => setBarWidth(bar.current?.offsetWidth ?? 0), [items])
  const half = barWidth / 2
  const x = Math.max(minLeft + half, Math.min(left, maxRight - half))
  const toggle = (next: Panel) => setPanel((current) => (current === next ? null : next))

  const strokeItems = items.filter((item) => ["path", "line", "arrow", "rect", "ellipse", "diamond", "text"].includes(item.type))
  const fillItems = items.filter((item) => ["rect", "ellipse", "diamond"].includes(item.type))
  const stickyItems = items.filter((item) => item.type === "sticky")
  const widthItems = items.filter((item) => ["path", "line", "arrow", "rect", "ellipse", "diamond"].includes(item.type))
  const fontItems = items.filter((item) => ["text", "sticky", "rect", "ellipse", "diamond"].includes(item.type))

  const stroke = shared(strokeItems, "stroke")
  const fill = shared(fillItems, "fill")
  const sticky = shared(stickyItems, "fill")
  const width = shared(widthItems, "strokeWidth")
  const font = shared(fontItems, "fontSize")
  const fontLabel = FONT_SIZES.find((option) => option.value === font)?.short ?? "Aa"

  return (
    <div
      role="toolbar"
      aria-label="Opciones de la selección"
      className="absolute z-20 -translate-x-1/2"
      style={{ left: x, top, visibility: barWidth ? "visible" : "hidden" }}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div ref={bar} className="flex items-center gap-0.5 rounded-lg border border-line bg-surface p-1 whitespace-nowrap shadow-pop">
        {stickyItems.length > 0 && (
          <BarButton label="Color de la nota" onClick={() => toggle("sticky")} active={panel === "sticky"}>
            <Dot color={sticky} square />
          </BarButton>
        )}
        {strokeItems.length > 0 && (
          <BarButton label={fillItems.length ? "Color del borde" : "Color"} onClick={() => toggle("stroke")} active={panel === "stroke"}>
            <Dot color={stroke} />
          </BarButton>
        )}
        {fillItems.length > 0 && (
          <BarButton label="Relleno" onClick={() => toggle("fill")} active={panel === "fill"}>
            <Dot color={fill} square />
          </BarButton>
        )}
        {widthItems.length > 0 && (
          <BarButton label="Grosor" onClick={() => toggle("width")} active={panel === "width"}>
            <span className="h-0.5 w-4 rounded-full bg-current" style={{ height: Math.min(6, Math.max(2, (width ?? 4) / 2)) }} />
          </BarButton>
        )}
        {fontItems.length > 0 && (
          <BarButton label="Tamaño de letra" onClick={() => toggle("font")} active={panel === "font"}>
            <span className="font-semibold">{fontLabel}</span>
          </BarButton>
        )}
        {(stickyItems.length > 0 || strokeItems.length > 0 || fontItems.length > 0) && <span className="mx-0.5 h-5 w-px bg-line" />}
        {onToTask && (
          <BarButton label="Convertir la nota en tarea" onClick={onToTask}>
            <ListPlus />
            <span className="hidden sm:inline">Crear tarea</span>
          </BarButton>
        )}
        {onOpenTask && (
          <BarButton label="Abrir tarea" onClick={onOpenTask}>
            <ExternalLink />
            <span className="hidden sm:inline">Abrir</span>
          </BarButton>
        )}
        <BarButton label="Traer al frente" onClick={onFront}>
          <BringToFront />
        </BarButton>
        <BarButton label="Enviar al fondo" onClick={onBack}>
          <SendToBack />
        </BarButton>
        <BarButton label="Duplicar (Ctrl+D)" onClick={onDuplicate}>
          <Copy />
        </BarButton>
        <BarButton label="Eliminar (Supr)" onClick={onDelete}>
          <Trash2 className="text-danger" />
        </BarButton>
      </div>

      {panel && (
        <div className="absolute top-full left-1/2 mt-1.5 -translate-x-1/2 rounded-lg border border-line bg-surface p-3 shadow-pop">
          {panel === "stroke" && <Swatches label="Color" options={STROKES} value={stroke ?? ""} onChange={(value) => onStyle({ stroke: value })} />}
          {panel === "fill" && <Swatches label="Relleno" options={FILLS} value={fill ?? ""} onChange={(value) => onStyle({ fill: value })} round={false} />}
          {panel === "sticky" && <Swatches label="Color de la nota" options={STICKIES} value={sticky ?? ""} onChange={(value) => onStyle({ fill: value })} round={false} />}
          {panel === "width" && <WidthPicker value={width ?? WIDTHS[1].value} color={stroke ?? "#1b1733"} onChange={(value) => onStyle({ strokeWidth: value })} />}
          {panel === "font" && <FontSizePicker value={font ?? 20} onChange={(value) => onStyle({ fontSize: value })} />}
        </div>
      )}
    </div>
  )
}
