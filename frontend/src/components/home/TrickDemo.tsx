import type React from "react"
import { useState } from "react"
import { FileCheck2, Paperclip, RotateCcw, ShieldAlert } from "lucide-react"
import { Avatar, ReviewTag, buttonClasses, cn } from "../ui"

type Board = "common" | "taskboard"
type State = { done: boolean; bounced: number; attached: boolean }

const START: State = { done: false, bounced: 0, attached: false }

const MiniBoard = ({ kind, state, onMove, onAttach }: { kind: Board; state: State; onMove: () => void; onAttach: () => void }) => {
  const guarded = kind === "taskboard"
  const card = (
    <div
      key={`${state.done}-${state.bounced}`}
      className={cn(
        "rounded-md bg-surface p-2.5 shadow-edge",
        state.done ? "animate-[pop-in_280ms_ease-out]" : state.bounced > 0 && "animate-[shake_420ms_ease-in-out]",
      )}
    >
      {state.done && guarded && <ReviewTag status="pending" className="mb-2" />}
      <p className="text-[13px] leading-snug font-semibold">Entrega de planos al cliente</p>
      <div className="mt-2 flex items-center gap-2 text-2xs text-muted">
        {state.attached ? (
          <span className="inline-flex animate-[pop-in_240ms_ease-out] items-center gap-1 rounded-sm bg-ok-soft px-1.5 py-0.5 font-medium text-ok">
            <FileCheck2 className="size-3" /> planos_v3.pdf
          </span>
        ) : (
          <span>Sin archivos</span>
        )}
        <span className="ml-auto">
          <Avatar name="Martín Soto" size="sm" />
        </span>
      </div>
    </div>
  )
  return (
    <div className={cn("flex flex-col rounded-xl p-4", guarded ? "bg-surface shadow-pop ring-2 ring-brand/30" : "border border-dashed border-line-strong")}>
      <p className={cn("text-xs font-semibold", guarded ? "text-brand-ink" : "text-muted")}>{guarded ? "TaskBoard" : "Un tablero común"}</p>
      <div className="mt-3 grid flex-1 grid-cols-2 gap-2">
        <div className="col-tint flex min-h-32 flex-col gap-2 rounded-lg p-2" style={{ "--col": "#fef3c7" } as React.CSSProperties}>
          <p className="text-[11px] font-bold">En curso</p>
          {!state.done && card}
        </div>
        <div className="col-tint flex min-h-32 flex-col gap-2 rounded-lg p-2" style={{ "--col": "#dcfce7" } as React.CSSProperties}>
          <p className="flex items-center gap-1 text-[11px] font-bold">
            Listo
            {guarded && <FileCheck2 className="size-3 text-brand-ink" aria-label="Pide evidencia" />}
          </p>
          {state.done && card}
        </div>
      </div>

      <div className="mt-3 min-h-[3.25rem]">
        {!state.done && (
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={onMove} className={buttonClasses(guarded ? "primary" : "secondary", "sm")}>
              Mover a Listo
            </button>
            {guarded && state.bounced > 0 && !state.attached && (
              <button type="button" onClick={onAttach} className={buttonClasses("secondary", "sm")}>
                <Paperclip /> Adjuntar planos
              </button>
            )}
          </div>
        )}
        {guarded && state.bounced > 0 && !state.attached && !state.done && (
          <p className="mt-2 flex items-center gap-1.5 text-2xs font-medium text-danger">
            <ShieldAlert className="size-3.5" /> Listo pide evidencia. Adjunta el archivo primero.
          </p>
        )}
        {state.done && (
          <p className={cn("text-xs", guarded ? "text-ok" : "text-danger")}>
            {guarded ? "Entró con su respaldo y espera el visto bueno del supervisor." : "Pasó a Listo sin archivo ni revisión. Nadie se enteró."}
          </p>
        )}
      </div>
    </div>
  )
}

export const TrickDemo = () => {
  const [common, setCommon] = useState<State>(START)
  const [guarded, setGuarded] = useState<State>(START)
  const touched = common !== START || guarded !== START

  return (
    <div>
      <div className="grid gap-4 md:grid-cols-2">
        <MiniBoard kind="common" state={common} onMove={() => setCommon({ ...common, done: true })} onAttach={() => undefined} />
        <MiniBoard
          kind="taskboard"
          state={guarded}
          onMove={() => setGuarded(guarded.attached ? { ...guarded, done: true } : { ...guarded, bounced: guarded.bounced + 1 })}
          onAttach={() => setGuarded({ ...guarded, attached: true })}
        />
      </div>
      {touched && (
        <button
          type="button"
          onClick={() => {
            setCommon(START)
            setGuarded(START)
          }}
          className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-brand-ink hover:underline"
        >
          <RotateCcw className="size-3.5" /> Probar de nuevo
        </button>
      )}
    </div>
  )
}
