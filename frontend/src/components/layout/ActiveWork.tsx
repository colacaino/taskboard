import { useCallback, useEffect, useState } from "react"
import { Link } from "react-router-dom"
import { Pause } from "lucide-react"
import toast from "react-hot-toast"
import { taskAPI, type ActiveSession } from "../../services/taskAPI"
import { notifyWorkChanged, onWorkChanged } from "../../services/activeWork"
import { getApiErrorMessage } from "../../utils/httpError"
import { formatClock } from "../../utils/taskState"

const LONG_SESSION_HOURS = 8

export const ActiveWork = ({ onNavigate }: { onNavigate?: () => void }) => {
  const [session, setSession] = useState<ActiveSession | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [pausing, setPausing] = useState(false)

  const load = useCallback(() => {
    taskAPI
      .activeSession()
      .then(setSession)
      .catch(() => undefined)
  }, [])

  useEffect(() => {
    load()
    const interval = window.setInterval(load, 60_000)
    const offChange = onWorkChanged(load)
    window.addEventListener("focus", load)
    return () => {
      window.clearInterval(interval)
      offChange()
      window.removeEventListener("focus", load)
    }
  }, [load])

  useEffect(() => {
    if (!session) return
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [session])

  if (!session) return null

  const seconds = Math.max(0, Math.floor((now - new Date(session.startedAt).getTime()) / 1000))
  const forgotten = seconds > LONG_SESSION_HOURS * 3600

  const pause = async () => {
    setPausing(true)
    try {
      await taskAPI.pause(session.taskId)
      setSession(null)
      notifyWorkChanged()
      toast.success("Tiempo registrado")
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "No se pudo pausar el trabajo"))
    } finally {
      setPausing(false)
    }
  }

  return (
    <div role="status" className="rounded-md border border-highlight/60 bg-white/[0.06] px-3 py-2.5 text-on-deep">
      <p className="flex items-center justify-between gap-2 text-2xs text-on-deep-muted">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="size-1.5 animate-pulse rounded-full bg-highlight" />
          Trabajando ahora
        </span>
        <span className="font-medium text-highlight tabular-nums">{formatClock(seconds)}</span>
      </p>
      <Link
        to={`/board/${session.boardId}?tarea=${session.taskId}`}
        onClick={onNavigate}
        className="mt-1 block truncate text-sm font-medium hover:underline"
        title={`${session.title}, en ${session.boardName}`}
      >
        {session.title}
      </Link>
      <p className="truncate text-2xs text-on-deep-muted">{session.boardName}</p>
      {forgotten && <p className="mt-1 text-2xs text-highlight">Lleva más de {LONG_SESSION_HOURS} horas en marcha. Si se te olvidó pausar, hazlo y corrige el registro en la tarea.</p>}
      <button
        type="button"
        onClick={pause}
        disabled={pausing}
        className="mt-2 inline-flex h-7 items-center gap-1.5 rounded-md bg-highlight px-2.5 text-xs font-medium text-on-highlight disabled:opacity-60 [&_svg]:size-3.5"
      >
        <Pause />
        Pausar
      </button>
    </div>
  )
}
