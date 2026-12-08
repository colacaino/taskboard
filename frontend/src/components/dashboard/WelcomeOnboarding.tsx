import React from "react"
import { Button, Modal, ReviewTag } from "../ui"

interface WelcomeOnboardingProps {
  userName: string
  onClose: () => void
  onCreateBoard: () => void
}

const steps = [
  {
    title: "Crea un tablero y suma a tu equipo",
    body: "Elige a las personas de tu empresa al crearlo. Si alguien debe aprobar el trabajo, usa un tablero con supervisión.",
  },
  {
    title: "Asigna la primera tarea",
    body: "Cada tarea tiene un responsable que responde por la entrega. Puedes indicar qué evidencia esperas.",
  },
  {
    title: "Empieza y registra el trabajo",
    body: "Con «Empezar tarea» la tarea pasa a en progreso y se cuenta tu tiempo. Pausa cuando pares; cada persona tiene su propio registro.",
  },
  {
    title: "Envía a revisión",
    body: "El supervisor aprueba o devuelve con un motivo. El estado queda marcado en la tarjeta.",
  },
]

export const WelcomeOnboarding: React.FC<WelcomeOnboardingProps> = ({ userName, onClose, onCreateBoard }) => (
  <Modal
    open
    onClose={onClose}
    title={userName ? `Te damos la bienvenida, ${userName}` : "Te damos la bienvenida"}
    description="Así se completa la primera tarea, de principio a fin."
    footer={
      <>
        <Button variant="secondary" onClick={onClose}>
          Explorar por mi cuenta
        </Button>
        <Button onClick={onCreateBoard}>Crear mi primer tablero</Button>
      </>
    }
  >
    <ol className="flex flex-col gap-4">
      {steps.map((step, index) => (
        <li key={step.title} className="flex gap-3">
          <span className="flex size-6 shrink-0 items-center justify-center rounded-full border border-line-strong text-2xs font-semibold tabular-nums">
            {index + 1}
          </span>
          <div>
            <p className="text-sm font-medium">{step.title}</p>
            <p className="mt-0.5 text-xs text-muted">{step.body}</p>
            {index === 3 && (
              <div className="mt-2 flex gap-2">
                <ReviewTag status="pending" />
                <ReviewTag status="approved" />
                <ReviewTag status="rejected" />
              </div>
            )}
          </div>
        </li>
      ))}
    </ol>
  </Modal>
)
