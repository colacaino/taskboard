import { useEffect, useState } from "react"
import toast from "react-hot-toast"
import { adminAPI, type AdminCapacity } from "../../services/adminAPI"
import { publishRegistrationOpen } from "../../services/publicConfig"
import { getApiErrorMessage } from "../../utils/httpError"
import { Button, ConfirmDialog, Skeleton } from "../ui"
import { formatBytes } from "./adminFormat"
import { Meter } from "./Meter"

export const PlatformTab = ({ capacity, registrationOpen, onRegistrationChange }: { capacity: AdminCapacity | null; registrationOpen: boolean | null; onRegistrationChange: (open: boolean) => void }) => {
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [actions, setActions] = useState<Awaited<ReturnType<typeof adminAPI.listActions>> | null>(null)

  useEffect(() => {
    adminAPI.listActions().then(setActions).catch(() => setActions([]))
  }, [])

  const setRegistration = async (open: boolean) => {
    try {
      const result = await adminAPI.updateSettings({ registrationOpen: open })
      onRegistrationChange(result.registrationOpen)
      publishRegistrationOpen(result.registrationOpen)
      toast.success(result.registrationOpen ? "Registro abierto" : "Registro cerrado")
    } catch (err: unknown) {
      toast.error(getApiErrorMessage(err, "No se pudo cambiar el registro. Inténtalo de nuevo."))
      throw err
    }
  }

  return (
    <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <section aria-labelledby="capacidad" className="rounded-lg border border-line bg-surface p-5">
        <h2 id="capacidad" className="text-base">
          Capacidad
        </h2>
        <p className="mt-1 text-sm text-muted">Cuánto queda de los servicios gratis antes de que algo deje de funcionar.</p>
        {capacity ? (
          <div className="mt-5 flex flex-col gap-5">
            <Meter
              label="Base de datos"
              used={capacity.database.usedBytes}
              limit={capacity.database.limitBytes}
              format={formatBytes}
              hint={capacity.database.usedBytes === null ? "El servicio no entregó el dato." : "Al llegar al tope, se deja de poder guardar."}
            />
            <Meter
              label="Archivos y fotos"
              used={capacity.files.usedBytes}
              limit={capacity.files.limitBytes}
              format={formatBytes}
              hint={capacity.files.limitBytes ? undefined : "Suma de todo lo subido. El tope se fija cuando elijas el servicio de archivos."}
            />
            <Meter
              label="Correos de hoy"
              used={capacity.emails.sentToday}
              limit={capacity.emails.dailyLimit}
              hint="Se reinicia cada día. Solo cuenta los que salieron de verdad."
            />
          </div>
        ) : (
          <div className="mt-5 flex flex-col gap-4">
            <Skeleton className="h-12" />
            <Skeleton className="h-12" />
            <Skeleton className="h-12" />
          </div>
        )}
      </section>

      <div className="flex flex-col gap-6">
        <section aria-labelledby="registro" className="order-3 rounded-lg border border-line bg-surface p-5">
          <h2 id="registro" className="text-base">
            Registro de acciones
          </h2>
          <p className="mt-1 text-sm text-muted">Lo que se cambió desde este panel. No guarda lo que se escribió.</p>
          {actions === null ? (
            <Skeleton className="mt-4 h-24" />
          ) : actions.length === 0 ? (
            <p className="mt-4 text-xs text-muted">Todavía no hay acciones registradas.</p>
          ) : (
            <ol className="mt-4 flex max-h-72 flex-col gap-2.5 overflow-y-auto">
              {actions.map((item) => (
                <li key={item.id} className="flex justify-between gap-4 text-sm">
                  <span className="min-w-0">
                    {item.action}
                    <span className="block text-2xs text-faint">{item.adminName}</span>
                  </span>
                  <span className="shrink-0 text-2xs text-faint">{new Date(item.createdAt).toLocaleString("es", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section aria-labelledby="acceso" className="rounded-lg border border-line bg-surface p-5">
          <h2 id="acceso" className="text-base">
            Acceso
          </h2>
          {registrationOpen === null ? (
            <Skeleton className="mt-3 h-16" />
          ) : registrationOpen ? (
            <>
              <p className="mt-1 text-sm text-muted">Cualquiera puede crear una cuenta, y la portada muestra los planes y precios.</p>
              <Button variant="secondary" className="mt-4" onClick={() => void setRegistration(false).catch(() => undefined)}>
                Cerrar registro
              </Button>
            </>
          ) : (
            <>
              <p className="mt-1 text-sm text-muted">Solo entra quien tiene una invitación. La portada y la app no muestran planes ni precios.</p>
              <Button variant="secondary" className="mt-4" onClick={() => setConfirmOpen(true)}>
                Abrir registro
              </Button>
            </>
          )}
        </section>

        <section aria-labelledby="uso" className="rounded-lg border border-line bg-surface p-5">
          <h2 id="uso" className="text-base">
            Uso
          </h2>
          {capacity ? (
            <dl className="mt-4 grid grid-cols-3 gap-x-4 gap-y-4">
              {[
                { label: "Cuentas", value: capacity.usage.users },
                { label: "Entraron en 7 días", value: capacity.usage.active7d },
                { label: "Tareas", value: capacity.records.tasks },
                { label: "Tableros de equipo", value: capacity.usage.sharedBoards },
                { label: "Tableros personales", value: capacity.usage.personalBoards },
                { label: "Mensajes de chat", value: capacity.records.chat },
                { label: "Registros de actividad", value: capacity.records.activity },
                { label: "Avisos", value: capacity.records.notifications },
              ].map((stat) => (
                <div key={stat.label}>
                  <dd className="text-lg font-semibold tabular-nums">{stat.value.toLocaleString("es")}</dd>
                  <dt className="text-2xs text-muted">{stat.label}</dt>
                </div>
              ))}
            </dl>
          ) : (
            <Skeleton className="mt-4 h-32" />
          )}
        </section>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => setRegistration(true)}
        title="¿Abrir el registro a todo el mundo?"
        confirmLabel="Abrir registro"
      >
        Cualquiera podrá crear una cuenta y usar los servicios gratis, y la portada volverá a mostrar los precios. Hazlo solo cuando el cobro esté listo.
      </ConfirmDialog>
    </div>
  )
}
