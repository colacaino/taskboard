import * as Popover from "@radix-ui/react-popover"
import type React from "react"
import { createContext, useCallback, useContext, useEffect, useState } from "react"
import { useNavigate } from "react-router-dom"
import { Bell } from "lucide-react"
import toast from "react-hot-toast"
import { taskAPI } from "../../services/taskAPI"
import { notificationAPI } from "../../services/notificationAPI"
import { useSocket } from "../../contexts/SocketContext"
import type { AppNotification } from "../../types/Auth"
import { Button, Spinner, cn } from "../ui"

const timeAgo = (iso: string) => {
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000)
  if (mins < 1) return "ahora"
  if (mins < 60) return `hace ${mins} min`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `hace ${hrs} h`
  const days = Math.floor(hrs / 24)
  return days === 1 ? "ayer" : `hace ${days} días`
}

interface NotificationsValue {
  notifications: AppNotification[]
  loading: boolean
  markOne: (notification: AppNotification) => void
  markAll: () => void
}

const NotificationsContext = createContext<NotificationsValue | null>(null)

export const NotificationsProvider = ({ children }: { children: React.ReactNode }) => {
  const socket = useSocket()
  const [notifications, setNotifications] = useState<AppNotification[]>([])
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    try {
      setNotifications(await notificationAPI.list())
    } catch {
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (!socket) return
    const onNew = (notification: AppNotification) => setNotifications((prev) => [notification, ...prev].slice(0, 100))
    socket.on("notification:new", onNew)
    return () => {
      socket.off("notification:new", onNew)
    }
  }, [socket])

  const markOne = async (notification: AppNotification) => {
    if (notification.isRead) return
    setNotifications((prev) => prev.map((item) => (item._id === notification._id ? { ...item, isRead: true } : item)))
    try {
      await notificationAPI.markAsRead(notification._id)
    } catch {
      void load()
    }
  }

  const markAll = async () => {
    setNotifications((prev) => prev.map((item) => ({ ...item, isRead: true })))
    try {
      await notificationAPI.markAllAsRead()
    } catch {
      void load()
    }
  }

  return <NotificationsContext.Provider value={{ notifications, loading, markOne, markAll }}>{children}</NotificationsContext.Provider>
}

export const NotificationBell = ({ className, inverse }: { className?: string; inverse?: boolean }) => {
  const context = useContext(NotificationsContext)
  if (!context) throw new Error("NotificationBell debe usarse dentro de NotificationsProvider")
  const { notifications, loading, markOne, markAll } = context
  const unread = notifications.filter((item) => !item.isRead).length
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)

  const openNotification = async (notification: AppNotification) => {
    markOne(notification)
    if (!notification.entityId) return
    if (notification.entityType === "board") {
      setOpen(false)
      navigate(`/board/${notification.entityId}`)
      return
    }
    if (notification.entityType !== "task") return
    try {
      const task = await taskAPI.get(notification.entityId)
      setOpen(false)
      navigate(`/board/${task.board}?tarea=${task._id}`)
    } catch {
      toast.error("Esa tarea ya no existe o dejaste de tener acceso al tablero")
    }
  }

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        aria-label={unread > 0 ? `Notificaciones, ${unread} sin leer` : "Notificaciones"}
        className={cn(
          "relative inline-flex size-9 items-center justify-center rounded-md transition-colors",
          inverse ? "text-on-deep-muted hover:bg-white/[0.08] hover:text-on-deep" : "text-muted hover:bg-brand-soft hover:text-brand-ink",
          className,
        )}
      >
        <Bell className="size-4" />
        {unread > 0 && (
          <span className="absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-highlight px-1 text-[10px] font-semibold text-on-highlight tabular-nums">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          side="bottom"
          sideOffset={8}
          collisionPadding={12}
          className="z-50 w-[min(22rem,calc(100vw-1.5rem))] rounded-lg bg-surface text-ink shadow-pop data-[state=open]:animate-[pop-in_120ms_ease-out]"
        >
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <h2 className="text-base">Notificaciones</h2>
            {unread > 0 && (
              <Button variant="ghost" size="sm" onClick={markAll} className="-mr-2">
                Marcar todas como leídas
              </Button>
            )}
          </div>
          <ul className="max-h-[26rem] overflow-y-auto py-1">
            {loading && (
              <li className="flex justify-center py-8 text-muted">
                <Spinner label="Cargando notificaciones" />
              </li>
            )}
            {!loading && notifications.length === 0 && (
              <li className="px-4 py-8 text-center text-xs text-muted">Aquí verás comentarios, aprobaciones y avisos del equipo.</li>
            )}
            {notifications.slice(0, 30).map((notification) => (
              <li key={notification._id}>
                <button
                  onClick={() => void openNotification(notification)}
                  className="flex w-full gap-3 px-4 py-2.5 text-left transition-colors hover:bg-brand-soft/60"
                >
                  <span
                    aria-hidden
                    className={cn("mt-1.5 size-2 shrink-0 rounded-full", notification.isRead ? "bg-transparent" : "bg-brand")}
                  />
                  <span className="min-w-0 flex-1">
                    <span className={cn("block text-sm", notification.isRead ? "text-muted" : "font-medium")}>{notification.title}</span>
                    <span className="mt-0.5 block text-xs text-muted">{notification.message}</span>
                    <span className="mt-1 block text-2xs text-faint">
                      {timeAgo(notification.createdAt)}
                      {notification.entityId && notification.entityType !== "comment" && <span className="text-brand-ink"> · {notification.entityType === "board" ? "Abrir tablero" : "Abrir tarea"}</span>}
                    </span>
                  </span>
                  {!notification.isRead && <span className="sr-only">Sin leer</span>}
                </button>
              </li>
            ))}
          </ul>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
