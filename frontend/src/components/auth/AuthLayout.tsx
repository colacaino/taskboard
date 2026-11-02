import type React from "react"
import { Link } from "react-router-dom"
import { CalendarDays, CheckSquare, FileCheck2 } from "lucide-react"
import { Avatar, Logo, ReviewTag } from "../ui"

const ReviewSample = () => (
  <div aria-hidden className="relative mx-auto w-full max-w-sm">
    <div className="absolute inset-x-6 -top-3 h-full rounded-md bg-white/10" />
    <div className="relative flex flex-col gap-2 rounded-md bg-surface px-4 pt-3.5 pb-3 text-ink shadow-pop">
      <div className="flex items-center gap-3">
        <ReviewTag status="approved" size="lg" className="stamp-land [animation-delay:400ms]" />
        <span className="text-2xs text-muted">por Andrea, supervisora</span>
      </div>
      <p className="text-base font-medium">Informe de visita a obra, semana 42</p>
      <p className="text-xs text-muted">Fotos de avance y checklist de seguridad firmados.</p>
      <div className="mt-1 flex items-center gap-3 text-2xs text-muted">
        <span className="inline-flex items-center gap-1">
          <CalendarDays className="size-3.5" /> 18 oct
        </span>
        <span className="inline-flex items-center gap-1 text-ok">
          <CheckSquare className="size-3.5" /> 6/6
        </span>
        <span className="inline-flex items-center gap-1">
          <FileCheck2 className="size-3.5" /> 3
        </span>
        <span className="ml-auto">
          <Avatar name="Tomás Vidal" size="sm" />
        </span>
      </div>
    </div>
  </div>
)

export const AuthLayout = ({ children }: { children: React.ReactNode }) => (
  <div className="grid min-h-dvh bg-canvas text-ink lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
    <div className="flex flex-col px-5 py-6 sm:px-10">
      <Link to="/" className="self-start" aria-label="TaskBoard, ir al inicio">
        <Logo />
      </Link>
      <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">{children}</main>
      <p className="flex gap-4 text-2xs text-faint">
        <span>© {new Date().getFullYear()} TaskBoard</span>
        <Link to="/terminos" className="hover:text-ink">
          Términos
        </Link>
        <Link to="/privacidad" className="hover:text-ink">
          Privacidad
        </Link>
      </p>
    </div>

    <aside className="hidden flex-col justify-center gap-12 bg-deep px-12 text-on-deep lg:flex">
      <ReviewSample />
      <div className="mx-auto max-w-sm">
        <p className="font-display text-xl leading-tight font-bold tracking-[-0.02em]">Saber que algo está hecho, no solo que alguien lo movió a "Listo".</p>
        <p className="mt-3 text-sm text-on-deep-muted">
          En TaskBoard cada entrega lleva su evidencia y la aprobación de quien supervisa. Todo queda en el historial del tablero.
        </p>
      </div>
    </aside>
  </div>
)
