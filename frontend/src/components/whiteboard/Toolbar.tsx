import type React from "react"
import {
  Circle,
  Diamond,
  Eraser,
  Hand,
  ImagePlus,
  Minus,
  MousePointer2,
  MoveUpRight,
  PenLine,
  Redo2,
  Sparkles,
  Square,
  SquareKanban,
  StickyNote,
  Type,
  Undo2,
} from "lucide-react"
import { cn } from "../ui"
import { FILLS, FONT_SIZES, STICKIES, STROKES, WIDTHS } from "./palette"

export type Tool = "select" | "hand" | "pen" | "eraser" | "sticky" | "text" | "rect" | "ellipse" | "diamond" | "line" | "arrow"

export interface ToolStyle {
  stroke: string
  pen: string
  fill: string
  strokeWidth: number
  penWidth: number
  sticky: string
  fontSize: number
}

const SHAPE_TOOLS: Tool[] = ["rect", "ellipse", "diamond"]
const LINE_TOOLS: Tool[] = ["arrow", "line"]

const SHAPE_ICONS: Record<string, React.ReactNode> = { rect: <Square />, ellipse: <Circle />, diamond: <Diamond /> }
const SHAPE_NAMES: Record<string, string> = { rect: "Rectángulo", ellipse: "Elipse", diamond: "Rombo" }

const ToolButton = ({ label, active, onClick, children, disabled }: { label: string; active?: boolean; onClick: () => void; children: React.ReactNode; disabled?: boolean }) => (
  <button
    type="button"
    aria-label={label}
    aria-pressed={active}
    title={label}
    disabled={disabled}
    onClick={onClick}
    className={cn(
      "inline-flex size-10 items-center justify-center rounded-md transition-colors disabled:opacity-35 [&_svg]:size-[19px]",
      active ? "bg-brand text-white dark:text-[#120c2e]" : "text-ink hover:bg-brand-soft hover:text-brand-ink",
    )}
  >
    {children}
  </button>
)

export const Swatches = ({ label, options, value, onChange, round = true }: { label: string; options: Array<{ value: string; name: string }>; value: string; onChange: (value: string) => void; round?: boolean }) => (
  <div role="radiogroup" aria-label={label} className="grid grid-cols-4 gap-1.5">
    {options.map((option) => (
      <button
        key={option.value}
        type="button"
        role="radio"
        aria-checked={value === option.value}
        aria-label={option.name}
        title={option.name}
        onClick={() => onChange(option.value)}
        className={cn(
          "size-7 transition-transform hover:scale-110",
          round ? "rounded-full" : "rounded-sm",
          value === option.value ? "ring-2 ring-brand ring-offset-2 ring-offset-surface" : "ring-1 ring-black/15 ring-inset",
        )}
        style={
          option.value === "transparent"
            ? { background: "linear-gradient(135deg, #fff 45%, #d93a26 45%, #d93a26 55%, #fff 55%)" }
            : { backgroundColor: option.value }
        }
      />
    ))}
  </div>
)

export const WidthPicker = ({ value, color, onChange }: { value: number; color: string; onChange: (value: number) => void }) => (
  <div role="radiogroup" aria-label="Grosor" className="flex items-center gap-1">
    {WIDTHS.map((option) => (
      <button
        key={option.value}
        type="button"
        role="radio"
        aria-checked={value === option.value}
        aria-label={option.name}
        title={option.name}
        onClick={() => onChange(option.value)}
        className={cn("inline-flex size-8 items-center justify-center rounded-md", value === option.value ? "bg-brand-soft" : "hover:bg-sunken")}
      >
        <span className="rounded-full" style={{ width: 3 + option.value * 0.9, height: 3 + option.value * 0.9, backgroundColor: color }} />
      </button>
    ))}
  </div>
)

export const FontSizePicker = ({ value, onChange }: { value: number; onChange: (value: number) => void }) => (
  <div role="radiogroup" aria-label="Tamaño de letra" className="flex items-center gap-1">
    {FONT_SIZES.map((option) => (
      <button
        key={option.value}
        type="button"
        role="radio"
        aria-checked={value === option.value}
        aria-label={option.name}
        title={option.name}
        onClick={() => onChange(option.value)}
        className={cn("inline-flex h-8 min-w-8 items-center justify-center rounded-md px-1.5 text-xs font-semibold", value === option.value ? "bg-brand-soft text-brand-ink" : "text-muted hover:bg-sunken")}
      >
        {option.short}
      </button>
    ))}
  </div>
)

const PanelLabel = ({ children }: { children: React.ReactNode }) => <p className="text-2xs font-medium text-muted">{children}</p>

interface ToolbarProps {
  tool: Tool
  onTool: (tool: Tool) => void
  style: ToolStyle
  onStyle: (patch: Partial<ToolStyle>) => void
  lastShape: Tool
  lastLine: Tool
  onImage: () => void
  onTask?: () => void
  onAi?: () => void
  canUndo: boolean
  canRedo: boolean
  onUndo: () => void
  onRedo: () => void
}

export const Toolbar = ({ tool, onTool, style, onStyle, lastShape, lastLine, onImage, onTask, onAi, canUndo, canRedo, onUndo, onRedo }: ToolbarProps) => {
  const isShape = SHAPE_TOOLS.includes(tool)
  const isLine = LINE_TOOLS.includes(tool)
  const options =
    tool === "pen" ? (
      <>
        <PanelLabel>Color del lápiz</PanelLabel>
        <Swatches label="Color del lápiz" options={STROKES} value={style.pen} onChange={(pen) => onStyle({ pen })} />
        <WidthPicker value={style.penWidth} color={style.pen} onChange={(penWidth) => onStyle({ penWidth })} />
      </>
    ) : tool === "sticky" ? (
      <>
        <PanelLabel>Color de la nota</PanelLabel>
        <Swatches label="Color de la nota" options={STICKIES} value={style.sticky} onChange={(sticky) => onStyle({ sticky })} round={false} />
      </>
    ) : tool === "text" ? (
      <>
        <PanelLabel>Texto</PanelLabel>
        <Swatches label="Color del texto" options={STROKES} value={style.stroke} onChange={(stroke) => onStyle({ stroke })} />
        <FontSizePicker value={style.fontSize} onChange={(fontSize) => onStyle({ fontSize })} />
      </>
    ) : isShape ? (
      <>
        <div role="radiogroup" aria-label="Forma" className="flex gap-1">
          {SHAPE_TOOLS.map((shape) => (
            <ToolButton key={shape} label={SHAPE_NAMES[shape]} active={tool === shape} onClick={() => onTool(shape)}>
              {SHAPE_ICONS[shape]}
            </ToolButton>
          ))}
        </div>
        <PanelLabel>Borde</PanelLabel>
        <Swatches label="Color del borde" options={STROKES} value={style.stroke} onChange={(stroke) => onStyle({ stroke })} />
        <PanelLabel>Relleno</PanelLabel>
        <Swatches label="Relleno" options={FILLS} value={style.fill} onChange={(fill) => onStyle({ fill })} />
      </>
    ) : isLine ? (
      <>
        <div role="radiogroup" aria-label="Tipo de línea" className="flex gap-1">
          <ToolButton label="Flecha" active={tool === "arrow"} onClick={() => onTool("arrow")}>
            <MoveUpRight />
          </ToolButton>
          <ToolButton label="Línea" active={tool === "line"} onClick={() => onTool("line")}>
            <Minus />
          </ToolButton>
        </div>
        <Swatches label="Color de la línea" options={STROKES} value={style.stroke} onChange={(stroke) => onStyle({ stroke })} />
        <WidthPicker value={style.strokeWidth} color={style.stroke} onChange={(strokeWidth) => onStyle({ strokeWidth })} />
        <p className="max-w-40 text-2xs text-muted">Empieza o termina sobre una forma para pegarla: la flecha la sigue al moverla.</p>
      </>
    ) : null

  return (
    <div className="pointer-events-none absolute top-3 left-3 z-10 flex items-start gap-2">
      <div role="toolbar" aria-label="Herramientas de la pizarra" aria-orientation="vertical" className="pointer-events-auto flex flex-col gap-0.5 rounded-lg border border-line bg-surface p-1 shadow-pop">
        <ToolButton label="Seleccionar (V)" active={tool === "select"} onClick={() => onTool("select")}>
          <MousePointer2 />
        </ToolButton>
        <ToolButton label="Mover la vista (H o espacio)" active={tool === "hand"} onClick={() => onTool("hand")}>
          <Hand />
        </ToolButton>
        <span className="mx-2 my-1 h-px bg-line" />
        <ToolButton label="Nota adhesiva (N)" active={tool === "sticky"} onClick={() => onTool("sticky")}>
          <StickyNote />
        </ToolButton>
        <ToolButton label="Texto (T)" active={tool === "text"} onClick={() => onTool("text")}>
          <Type />
        </ToolButton>
        <ToolButton label="Formas (R)" active={isShape} onClick={() => onTool(isShape ? tool : lastShape)}>
          {SHAPE_ICONS[isShape ? tool : lastShape]}
        </ToolButton>
        <ToolButton label="Flechas y líneas (A)" active={isLine} onClick={() => onTool(isLine ? tool : lastLine)}>
          {(isLine ? tool : lastLine) === "line" ? <Minus /> : <MoveUpRight />}
        </ToolButton>
        <ToolButton label="Lápiz (P)" active={tool === "pen"} onClick={() => onTool("pen")}>
          <PenLine />
        </ToolButton>
        <ToolButton label="Borrador de trazos (E)" active={tool === "eraser"} onClick={() => onTool("eraser")}>
          <Eraser />
        </ToolButton>
        <span className="mx-2 my-1 h-px bg-line" />
        <ToolButton label="Subir imagen (I)" onClick={onImage}>
          <ImagePlus />
        </ToolButton>
        {onTask && (
          <ToolButton label="Agregar tarea del tablero (K)" onClick={onTask}>
            <SquareKanban />
          </ToolButton>
        )}
        {onAi && (
          <ToolButton label="Proponer tareas desde la pizarra" onClick={onAi}>
            <Sparkles />
          </ToolButton>
        )}
        <span className="mx-2 my-1 h-px bg-line" />
        <ToolButton label="Deshacer (Ctrl+Z)" onClick={onUndo} disabled={!canUndo}>
          <Undo2 />
        </ToolButton>
        <ToolButton label="Rehacer (Ctrl+Shift+Z)" onClick={onRedo} disabled={!canRedo}>
          <Redo2 />
        </ToolButton>
      </div>
      {options && (
        <div role="group" aria-label="Opciones de la herramienta" className="pointer-events-auto flex flex-col gap-2.5 rounded-lg border border-line bg-surface p-3 shadow-pop animate-[pop-in_140ms_ease-out]">
          {options}
        </div>
      )}
    </div>
  )
}
