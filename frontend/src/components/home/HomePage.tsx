import type React from "react"
import { Link } from "react-router-dom"
import {
  ArrowRight,
  BarChart3,
  Building2,
  CalendarDays,
  Check,
  ChevronDown,
  Eye,
  FileCheck2,
  ImagePlus,
  LayoutGrid,
  Link2,
  ListPlus,
  MessageSquare,
  Moon,
  MousePointer2,
  MoveUpRight,
  PenLine,
  ShieldCheck,
  Timer,
  Users,
  X,
  Zap,
} from "lucide-react"
import { PLANS } from "../../constants/plans"
import { useRegistrationOpen } from "../../services/publicConfig"
import { useDocumentTitle } from "../../utils/useDocumentTitle"
import { Logo, cn } from "../ui"
import { HeroBoard } from "./HeroBoard"
import { LiveSync } from "./LiveSync"
import { scrollToSection } from "./motion"
import { Reveal } from "./Reveal"
import { StepsStory } from "./StepsStory"
import { TrickDemo } from "./TrickDemo"
import { WhiteboardDemo } from "./WhiteboardDemo"

const contrast = [
  ["Cualquiera arrastra la tarjeta a Listo.", "La columna final pide evidencia y no deja pasar sin ella."],
  ["Terminado significa que alguien lo dijo.", "Terminado significa que el supervisor lo aprobó."],
  ["Si se edita después, nadie se entera.", "Editar una tarea aprobada anula la aprobación."],
  ["El historial está en los mensajes del chat.", "Cada aprobación y cada archivo quedan en el historial del tablero."],
]

const whiteboardPoints = [
  { icon: <MousePointer2 />, title: "Todos a la vez", body: "Ves el cursor de cada persona con su nombre, qué tiene seleccionado y quién está escribiendo." },
  { icon: <MoveUpRight />, title: "Notas, formas y flechas", body: "Las flechas quedan pegadas a lo que unen: mueves una forma y la flecha la sigue." },
  { icon: <ImagePlus />, title: "Imágenes al tiro", body: "Arrástralas desde tu computador o pégalas con Ctrl+V: fotos de terreno, capturas, planos." },
  { icon: <ListPlus />, title: "De la idea a la tarea", body: "Una nota se convierte en tarea del tablero, y las tarjetas de tareas muestran su estado en vivo." },
]

const featureGroups = [
  {
    icon: <ShieldCheck />,
    title: "Revisión y evidencia",
    items: [
      ["Columnas que exigen evidencia", "Sin acta, foto o informe, la tarea no entra."],
      ["Aprobar o rechazar", "El supervisor decide y deja el motivo por escrito."],
      ["Aprobaciones que no se pueden burlar", "Si alguien edita una tarea aprobada, la aprobación se anula sola."],
      ["Historial del tablero", "Cada movimiento, archivo y decisión queda registrado."],
    ],
  },
  {
    icon: <LayoutGrid />,
    title: "Organizar el trabajo",
    items: [
      ["Cuatro vistas", "Tablero, lista, calendario y pizarra, con los mismos datos."],
      ["Plantillas", "Kanban, Scrum o ventas, con columnas listas para usar."],
      ["Dependencias", "Una tarea espera a otra y no avanza hasta que esa termine."],
      ["Tiempo", "Estimación y cronómetro por tarea; avisa si te pasas."],
      ["Checklist, etiquetas y fechas", "Y una página con tus tareas de todos los tableros."],
    ],
  },
  {
    icon: <Users />,
    title: "Trabajar en equipo",
    items: [
      ["Todo en vivo", "Los cambios, el chat y la pizarra se ven sin recargar."],
      ["Chat, archivos y comentarios", "La conversación queda junto al trabajo, no en otra app."],
      ["Roles claros", "Dueño, supervisor, gestor de columnas, miembro y quien solo mira."],
      ["Notificaciones", "Te avisa cuando comentan o aprueban tus tareas."],
    ],
  },
  {
    icon: <Building2 />,
    title: "Ordenar la cuenta",
    items: [
      ["Workspaces", "Uno por cliente o por área, con invitaciones por correo."],
      ["Automatizaciones", "Por ejemplo, pedir revisión cuando una tarea llega a una columna."],
      ["Métricas y exportación a CSV", "Avance, tareas terminadas y actividad de cada workspace."],
      ["Modo oscuro", "Y tableros personales sin límite."],
    ],
  },
]

const audiences = [
  { title: "Operaciones y terreno", body: "Visitas, inspecciones y entregas que necesitan respaldo antes de facturar o cerrar.", tint: "tint-1" },
  { title: "Agencias y consultoras", body: "Un workspace por cliente, entregables aprobados por quien corresponde y un historial para mostrar.", tint: "tint-0" },
  { title: "Docentes y talleres", body: "Tableros supervisados donde cada estudiante sube su avance y el docente lo valida.", tint: "tint-2" },
]

const HEADLINE = ["Nada se da", "por terminado", "sin el visto bueno."]

const MARQUEE = [
  { icon: <FileCheck2 />, text: "Evidencia obligatoria" },
  { icon: <ShieldCheck />, text: "Aprobación del supervisor" },
  { icon: <PenLine />, text: "Pizarra en vivo" },
  { icon: <Link2 />, text: "Dependencias entre tareas" },
  { icon: <Timer />, text: "Cronómetro por tarea" },
  { icon: <MessageSquare />, text: "Chat por tablero" },
  { icon: <Zap />, text: "Automatizaciones" },
  { icon: <LayoutGrid />, text: "Plantillas Kanban y Scrum" },
  { icon: <CalendarDays />, text: "Vista de calendario" },
  { icon: <BarChart3 />, text: "Métricas y CSV" },
  { icon: <Eye />, text: "Observadores que solo miran" },
  { icon: <Moon />, text: "Modo oscuro" },
]

const FeatureMarquee = () => (
  <div className="relative overflow-hidden border-t border-white/10 py-4 [mask-image:linear-gradient(90deg,transparent,#000_8%,#000_92%,transparent)]">
    <div className="flex w-max animate-[marquee_48s_linear_infinite] gap-8 pr-8 hover:[animation-play-state:paused] motion-reduce:animate-none">
      {[0, 1].map((copy) => (
        <ul key={copy} aria-hidden={copy === 1} className="flex shrink-0 items-center gap-8">
          {MARQUEE.map((item) => (
            <li key={item.text} className="flex items-center gap-2 text-sm whitespace-nowrap text-on-deep-muted [&_svg]:size-4 [&_svg]:text-highlight">
              {item.icon}
              {item.text}
            </li>
          ))}
        </ul>
      ))}
    </div>
  </div>
)

const navLinks = [
  { href: "#como-funciona", label: "Cómo funciona" },
  { href: "#pizarra", label: "Pizarra" },
  { href: "#en-vivo", label: "En vivo" },
  { href: "#funciones", label: "Funciones" },
  { href: "#precios", label: "Precios" },
]

export const HomePage: React.FC = () => {
  useDocumentTitle(null)
  const registrationOpen = useRegistrationOpen()
  const isPublic = registrationOpen === true
  const ctaTarget = isPublic ? "/auth?mode=register" : "/auth"
  const ctaLabel = isPublic ? "Crear cuenta gratis" : "Iniciar sesión"
  return (
    <div
      className="min-h-dvh bg-canvas text-ink"
      onClick={(event) => {
        const link = (event.target as Element).closest("a[href^='#']")
        if (!link || event.metaKey || event.ctrlKey || event.shiftKey) return
        event.preventDefault()
        scrollToSection(link.getAttribute("href")!.slice(1))
      }}
    >
      <div className="relative isolate flex min-h-[100svh] flex-col overflow-hidden bg-deep text-on-deep [&_:focus-visible]:outline-highlight">
        <div
          aria-hidden
          className="absolute inset-0 -z-10 opacity-[0.35] [background-image:radial-gradient(rgb(255_255_255/0.22)_1px,transparent_1px)] [background-size:26px_26px] [mask-image:radial-gradient(ellipse_75%_70%_at_70%_45%,#000_30%,transparent_75%)]"
        />
        <div aria-hidden className="absolute -top-40 right-[-10%] -z-10 size-[42rem] rounded-full bg-brand/40 blur-[120px] motion-safe:animate-[nudge_14s_ease-in-out_infinite]" />

        <header className="relative mx-auto flex h-16 w-full max-w-7xl shrink-0 items-center justify-between px-5">
          <Logo inverse />
          <nav className="flex items-center gap-1 sm:gap-2">
            {navLinks.filter((link) => isPublic || link.href !== "#precios").map((link) => (
              <a key={link.href} href={link.href} className="hidden rounded-md px-3 py-2 text-sm text-on-deep-muted hover:text-on-deep lg:block">
                {link.label}
              </a>
            ))}
            <Link to="/auth" className="inline-flex h-9 items-center rounded-md px-2 text-sm font-medium whitespace-nowrap text-on-deep hover:bg-white/[0.08] sm:px-3">
              Iniciar sesión
            </Link>
            {isPublic && (
              <Link
                to="/auth?mode=register"
                className="inline-flex h-9 items-center rounded-md bg-highlight px-3 text-sm font-semibold whitespace-nowrap text-on-highlight transition-colors hover:bg-[#ffc54f] sm:px-4"
              >
                Crear cuenta
              </Link>
            )}
          </nav>
        </header>

        <section className="relative mx-auto grid w-full max-w-7xl flex-1 content-center items-center gap-10 px-5 py-10 lg:grid-cols-[1.05fr_1fr] lg:gap-12 lg:py-6">
          <div>
            <h1 className="text-[clamp(2.7rem,5.4vw,5.1rem)] leading-[0.95] tracking-[-0.04em]">
              {HEADLINE.map((line, index) => (
                <span key={line} className="block overflow-hidden pb-[0.08em]">
                  <span className="block animate-[hero-line_900ms_cubic-bezier(0.22,1,0.36,1)_both]" style={{ animationDelay: `${100 + index * 110}ms` }}>
                    {line}{" "}
                  </span>
                </span>
              ))}
            </h1>
            <p className="mt-6 max-w-md animate-[fade-up_700ms_ease-out_480ms_both] text-base text-on-deep-muted sm:text-lg">
              El Kanban para equipos que necesitan revisar lo que se hace. Cada tarea puede exigir evidencia y la aprobación de un supervisor antes de
              cerrarse. Y todo pasa en vivo.
            </p>
            <div className="mt-8 flex animate-[fade-up_700ms_ease-out_620ms_both] flex-wrap items-center gap-3">
              <Link
                to={ctaTarget}
                className="inline-flex h-12 items-center gap-2 rounded-md bg-highlight px-6 text-base font-semibold text-on-highlight transition-[background-color,transform] hover:-translate-y-0.5 hover:bg-[#ffc54f]"
              >
                {ctaLabel}
                <ArrowRight className="size-4" />
              </Link>
              <a href="#como-funciona" className="inline-flex h-12 items-center rounded-md px-4 text-base font-medium text-on-deep ring-1 ring-white/20 transition-colors hover:bg-white/[0.08]">
                Ver cómo funciona
              </a>
            </div>
            <p className="mt-4 animate-[fade-up_700ms_ease-out_720ms_both] text-xs text-on-deep-muted">Sin tarjeta. Gratis hasta 5 personas.</p>
          </div>

          <div className="animate-[board-in_1100ms_cubic-bezier(0.22,1,0.36,1)_380ms_both]">
            <HeroBoard />
          </div>
        </section>

        <FeatureMarquee />
        <a
          href="#como-funciona"
          aria-label="Bajar a cómo funciona"
          className="absolute bottom-16 left-1/2 hidden -translate-x-1/2 text-on-deep-muted hover:text-on-deep [@media(min-height:760px)]:lg:block"
        >
          <ChevronDown className="size-6 motion-safe:animate-[scroll-cue_1.8s_ease-in-out_infinite]" />
        </a>
      </div>

      <main>
        <section id="como-funciona" className="mx-auto max-w-6xl scroll-mt-6 px-5 pt-24 pb-10">
          <h2 className="max-w-xl text-xl sm:text-2xl">Tres pasos, y cada uno queda registrado.</h2>
          <p className="mt-2 max-w-xl text-sm text-muted">Baja y mira cómo avanza una tarea de verdad.</p>
          <StepsStory />
        </section>

        <section className="border-y border-line bg-surface">
          <div className="mx-auto max-w-6xl px-5 py-20">
            <h2 className="max-w-2xl text-xl sm:text-2xl">En qué se diferencia de un Kanban cualquiera</h2>
            <p className="mt-2 max-w-xl text-sm text-muted">Intenta hacer trampa: mueve la tarea a Listo en cada tablero.</p>
            <div className="mt-8">
              <TrickDemo />
            </div>
            <div className="mt-12 overflow-hidden rounded-lg border border-line">
              <div className="hidden grid-cols-2 bg-sunken text-xs font-semibold text-muted sm:grid">
                <span className="px-5 py-3">Un tablero común</span>
                <span className="border-l border-line px-5 py-3 text-brand-ink">TaskBoard</span>
              </div>
              {contrast.map(([before, after]) => (
                <div key={before} className="grid border-t border-line first:border-t-0 sm:grid-cols-2 sm:first:border-t">
                  <p className="flex gap-3 px-5 pt-4 pb-1 text-sm text-muted sm:py-4">
                    <X aria-hidden className="mt-0.5 size-4 shrink-0 text-faint" />
                    <span>
                      <span className="sr-only">Un tablero común: </span>
                      {before}
                    </span>
                  </p>
                  <p className="flex gap-3 px-5 pt-1 pb-4 text-sm font-medium sm:border-l sm:border-line sm:py-4">
                    <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-ok" />
                    <span>
                      <span className="sr-only">TaskBoard: </span>
                      {after}
                    </span>
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="pizarra" className="scroll-mt-6 bg-deep text-on-deep">
          <div className="mx-auto grid max-w-6xl gap-12 px-5 py-20 lg:grid-cols-[1fr_1.35fr] lg:items-center lg:gap-14">
            <div>
              <h2 className="max-w-md text-xl sm:text-2xl">Una pizarra para pensar en equipo, unida al tablero.</h2>
              <p className="mt-3 max-w-md text-sm text-on-deep-muted">
                Para planificar la semana, dibujar un proceso o resolver un problema con todos mirando lo mismo. Lo que se decide ahí se convierte en
                tareas sin copiar nada a mano.
              </p>
              <ul className="mt-8 flex flex-col gap-5">
                {whiteboardPoints.map((point, index) => (
                  <Reveal as="li" key={point.title} delay={index * 90} className="flex gap-3.5">
                    <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md bg-white/[0.08] text-highlight [&_svg]:size-4">{point.icon}</span>
                    <span>
                      <span className="block font-display font-bold">{point.title}</span>
                      <span className="block max-w-sm text-sm text-on-deep-muted">{point.body}</span>
                    </span>
                  </Reveal>
                ))}
              </ul>
            </div>
            <WhiteboardDemo />
          </div>
        </section>

        <section id="en-vivo" className="mx-auto max-w-6xl scroll-mt-6 px-5 py-20">
          <h2 className="max-w-xl text-xl sm:text-2xl">Todo el equipo en la misma página, sin recargar.</h2>
          <p className="mt-2 max-w-xl text-sm text-muted">Tareas, chat, pizarra y notificaciones viajan al instante a la pantalla de cada persona, esté donde esté.</p>
          <div className="mt-10">
            <LiveSync />
          </div>
        </section>

        <section id="funciones" className="scroll-mt-6 border-y border-line bg-surface">
          <div className="mx-auto max-w-6xl px-5 py-20">
            <h2 className="max-w-xl text-xl sm:text-2xl">Todo lo que hace</h2>
            <p className="mt-2 max-w-xl text-sm text-muted">Pensado para equipos donde importa quién hizo qué, con qué respaldo y quién lo aprobó.</p>
            <div className="mt-12 grid gap-x-12 gap-y-12 md:grid-cols-2">
              {featureGroups.map((group, index) => (
                <Reveal key={group.title} delay={(index % 2) * 120} className="border-t-2 border-ink pt-5 dark:border-line-strong">
                  <h3 className="flex items-center gap-2.5 font-display text-lg font-bold">
                    <span className="text-brand-ink [&_svg]:size-5">{group.icon}</span>
                    {group.title}
                  </h3>
                  <dl className="mt-5 flex flex-col gap-3.5">
                    {group.items.map(([name, detail]) => (
                      <div key={name} className="grid gap-0.5 sm:grid-cols-[13rem_1fr] sm:gap-4">
                        <dt className="text-sm font-semibold">{name}</dt>
                        <dd className="text-sm text-muted">{detail}</dd>
                      </div>
                    ))}
                  </dl>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 py-20">
          <h2 className="text-xl sm:text-2xl">Para quién es</h2>
          <div className="mt-10 grid gap-4 sm:grid-cols-3">
            {audiences.map((audience, index) => (
              <Reveal key={audience.title} delay={index * 100} className="rounded-lg border border-line bg-surface p-5">
                <span aria-hidden className={cn("block h-1.5 w-10 rounded-full", audience.tint)} style={{ backgroundColor: "currentColor" }} />
                <h3 className="mt-4 font-display text-lg font-bold">{audience.title}</h3>
                <p className="mt-1.5 text-sm text-muted">{audience.body}</p>
              </Reveal>
            ))}
          </div>
        </section>

        {isPublic && <section id="precios" className="scroll-mt-6 border-t border-line bg-surface">
          <div className="mx-auto max-w-6xl px-5 py-20">
            <h2 className="text-xl sm:text-2xl">Precios</h2>
            <p className="mt-2 text-sm text-muted">En pesos chilenos, IVA incluido. Por workspace, no por persona. Prueba Pro 14 días gratis, sin tarjeta, y cancela cuando quieras.</p>
            <div className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {PLANS.map((plan) => (
                <div
                  key={plan.key}
                  className={cn(
                    "flex flex-col rounded-lg p-5 transition-transform duration-300 hover:-translate-y-1",
                    plan.highlighted ? "bg-deep text-on-deep shadow-pop" : "border border-line bg-canvas",
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-lg font-bold">{plan.name}</h3>
                    {plan.highlighted && <span className="rounded-sm bg-highlight px-1.5 py-0.5 text-2xs font-semibold text-on-highlight">Recomendado</span>}
                  </div>
                  <p className="mt-4">
                    <span className="font-display text-2xl font-bold tracking-[-0.03em]">{plan.price}</span>
                  </p>
                  <p className={cn("text-2xs", plan.highlighted ? "text-on-deep-muted" : "text-muted")}>{plan.period ?? " "}</p>
                  <p className={cn("mt-3 text-xs", plan.highlighted ? "text-on-deep-muted" : "text-muted")}>{plan.summary}</p>
                  <ul className="mt-5 flex flex-col gap-2 text-sm">
                    {plan.features.map((feature) => (
                      <li key={feature} className="flex gap-2">
                        <Check className={cn("mt-0.5 size-4 shrink-0", plan.highlighted ? "text-highlight" : "text-brand-ink")} />
                        {feature}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </section>}

        <section className="bg-brand text-white [&_:focus-visible]:outline-white dark:bg-deep-raised">
          <div className="mx-auto flex max-w-6xl flex-col items-start gap-6 px-5 py-16 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="max-w-lg text-xl sm:text-2xl">Arma un tablero supervisado y pruébalo hoy con tu equipo.</h2>
            <Link
              to={ctaTarget}
              className="inline-flex h-12 shrink-0 items-center gap-2 rounded-md bg-highlight px-6 text-base font-semibold text-on-highlight transition-[background-color,transform] hover:-translate-y-0.5 hover:bg-[#ffc54f]"
            >
              {ctaLabel}
              <ArrowRight className="size-4" />
            </Link>
          </div>
        </section>
      </main>

      <footer className="bg-deep text-on-deep-muted">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-8 text-xs">
          <Logo inverse className="text-[15px]" />
          <nav className="flex items-center gap-4">
            <Link to="/terminos" className="hover:text-on-deep">
              Términos
            </Link>
            <Link to="/privacidad" className="hover:text-on-deep">
              Privacidad
            </Link>
            <span>© {new Date().getFullYear()} TaskBoard</span>
          </nav>
        </div>
      </footer>
    </div>
  )
}
