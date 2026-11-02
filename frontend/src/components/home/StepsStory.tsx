import { useEffect, useRef, useState } from "react"
import { CalendarDays, Check, FileCheck2, History, Image as ImageIcon } from "lucide-react"
import { Avatar, ReviewTag, cn } from "../ui"

const STEPS = [
  {
    title: "Defines la tarea",
    body: "Con responsable, fecha y checklist. Cada columna puede exigir algo antes de recibir tareas, y una tarea puede esperar a otra.",
  },
  {
    title: "Adjuntan la evidencia",
    body: "Un acta, fotos, un informe. Sin evidencia, la tarea no entra a la columna que la pide. Nadie tiene que acordarse de pedirla.",
  },
  {
    title: "Alguien da el visto bueno",
    body: "El supervisor aprueba o rechaza con un comentario. Si después alguien cambia la tarea, la aprobación se anula sola.",
  },
]

const CHECKLIST = ["Fotos de avance", "Checklist de seguridad", "Firma del jefe de obra"]

const TaskVisual = ({ step }: { step: number }) => (
  <div className="relative mx-auto w-full max-w-md">
    <div className="mb-3 flex items-center gap-2 text-xs font-semibold">
      <span className={cn("size-2 rounded-full transition-colors duration-500", step === 0 ? "bg-[#d4a017]" : step === 1 ? "bg-brand" : "bg-ok")} />
      <span key={step} className="animate-[pop-in_240ms_ease-out]">
        {step === 0 ? "En curso" : step === 1 ? "En revisión · pide evidencia" : "Aprobado"}
      </span>
    </div>

    <div className={cn("relative rounded-lg border-2 bg-surface p-5 shadow-pop transition-colors duration-500", step === 1 ? "border-highlight" : "border-transparent")}>
      {step === 1 && <ReviewTag status="pending" className="mb-3" />}
      {step === 2 && <ReviewTag key="ok" status="approved" size="lg" className="stamp-land mb-3" />}
      <p className="font-display text-lg leading-snug font-bold">Informe de visita a obra, semana 42</p>
      <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <Avatar name="Tomás Vidal" size="sm" /> Tomás Vidal
        </span>
        <span className="inline-flex items-center gap-1">
          <CalendarDays className="size-3.5" /> Viernes
        </span>
      </div>

      <ul className="mt-4 flex flex-col gap-2">
        {CHECKLIST.map((item, index) => (
          <li key={item} className="flex items-center gap-2.5 text-sm">
            <span
              key={`${step}-${index}`}
              className={cn(
                "flex size-4.5 items-center justify-center rounded-[5px] border-2",
                step === 0 ? "animate-[check-fill_400ms_ease-out_both] border-brand" : "border-ok bg-ok text-white",
              )}
              style={step === 0 ? { animationDelay: `${400 + index * 450}ms` } : undefined}
            >
              <Check className="size-3" strokeWidth={3} />
            </span>
            <span className={cn(step > 0 && "text-muted line-through decoration-ink/20")}>{item}</span>
          </li>
        ))}
      </ul>

      {step >= 1 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {[
            { icon: <FileCheck2 />, name: "acta_visita_s42.pdf" },
            { icon: <ImageIcon />, name: "fachada_norte.jpg" },
            { icon: <ImageIcon />, name: "losa_piso5.jpg" },
          ].map((file, index) => (
            <span
              key={file.name}
              className="inline-flex items-center gap-1.5 rounded-md bg-ok-soft px-2 py-1 text-xs font-medium text-ok [&_svg]:size-3.5"
              style={step === 1 ? { animation: `drop-in 520ms cubic-bezier(0.22, 1, 0.36, 1) ${index * 160}ms both` } : undefined}
            >
              {file.icon}
              {file.name}
            </span>
          ))}
        </div>
      )}
    </div>

    {step === 2 && (
      <p className="mt-3 flex animate-[pop-in_300ms_500ms_ease-out_both] items-center gap-2 rounded-md bg-surface px-3 py-2 text-xs text-muted shadow-edge">
        <History className="size-3.5 text-brand-ink" />
        <span>
          <span className="font-semibold text-ink">Andrea Ruiz</span> aprobó la tarea · queda en el historial
        </span>
      </p>
    )}
  </div>
)

export const StepsStory = () => {
  const [step, setStep] = useState(0)
  const refs = useRef<Array<HTMLLIElement | null>>([])

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setStep(Number((entry.target as HTMLElement).dataset.step))
        }
      },
      { rootMargin: window.innerWidth < 1024 ? "-52% 0px -33% 0px" : "-45% 0px -45% 0px" },
    )
    refs.current.forEach((el) => el && observer.observe(el))
    return () => observer.disconnect()
  }, [])

  return (
    <div className="mt-10 grid gap-6 lg:grid-cols-[1fr_1.1fr] lg:gap-16">
      <div className="sticky top-0 z-10 order-first -mx-5 bg-canvas/95 px-5 py-3 backdrop-blur-sm lg:top-24 lg:order-last lg:mx-0 lg:self-start lg:bg-transparent lg:px-0 lg:py-10 lg:backdrop-blur-none">
        <div className="[zoom:0.72] sm:[zoom:1]">
          <TaskVisual step={step} />
        </div>
      </div>

      <ol className="flex flex-col">
        {STEPS.map((item, index) => (
          <li
            key={item.title}
            ref={(el) => {
              refs.current[index] = el
            }}
            data-step={index}
            className="flex min-h-[46vh] gap-5 py-6 lg:min-h-[62vh] lg:items-center"
          >
            <span
              className={cn(
                "flex size-10 shrink-0 items-center justify-center rounded-full font-display text-base font-bold tabular-nums transition-all duration-500",
                step === index ? "scale-110 bg-brand text-white dark:text-[#120c2e]" : step > index ? "bg-ok text-white" : "bg-sunken text-muted",
              )}
            >
              {step > index ? <Check className="size-5" /> : index + 1}
            </span>
            <div className={cn("transition-opacity duration-500", step === index ? "opacity-100" : "opacity-45")}>
              <h3 className="font-display text-2xl font-bold sm:text-3xl">{item.title}</h3>
              <p className="mt-2 max-w-md text-base text-muted">{item.body}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  )
}
