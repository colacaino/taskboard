import { useCallback, useEffect, useState } from "react"
import toast from "react-hot-toast"
import { Copy, Mail, MessageCircle, Send, UserCheck } from "lucide-react"
import { clientReviewAPI, type ClientLinkInfo } from "../../services/clientReviewAPI"
import type { Task } from "../../types/Task"
import { getApiErrorMessage } from "../../utils/httpError"
import { Button, Field, FormError, Input, Modal, Select, cn } from "../ui"

const day = (iso: string) => new Date(iso).toLocaleDateString("es", { day: "numeric", month: "short" })

export const ClientReviewSection = ({ task, canSend, onTaskUpdated }: { task: Task; canSend: boolean; onTaskUpdated: (task: Task) => void }) => {
  const review = task.clientReview
  const [open, setOpen] = useState(false)
  const [clientName, setClientName] = useState(review?.clientName ?? "")
  const [days, setDays] = useState("14")
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [links, setLinks] = useState<ClientLinkInfo[]>([])

  const loadLinks = useCallback(() => {
    if (!canSend) return
    clientReviewAPI.listLinks(task._id).then(setLinks, () => undefined)
  }, [canSend, task._id])

  useEffect(() => {
    loadLinks()
  }, [loadLinks, task.clientReview?.status])

  if (!review && !canSend) return null

  const create = async () => {
    setCreating(true)
    setError(null)
    try {
      const result = await clientReviewAPI.createLink(task._id, clientName.trim(), Number(days))
      setUrl(result.url)
      onTaskUpdated(result.task)
      loadLinks()
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, "No se pudo crear el enlace."))
    } finally {
      setCreating(false)
    }
  }

  const revoke = async (link: ClientLinkInfo) => {
    try {
      const result = await clientReviewAPI.revokeLink(task._id, link._id)
      onTaskUpdated(result.task)
      loadLinks()
      toast.success("Enlace anulado")
    } catch (err: unknown) {
      toast.error(getApiErrorMessage(err, "No se pudo anular el enlace"))
    }
  }

  const message = url ? `Hola ${clientName.trim()}, te comparto el avance de "${task.title}" para que lo revises y lo apruebes: ${url}` : ""
  const activeLinks = links.filter((link) => link.active)

  return (
    <section aria-label="Aprobación del cliente" className="mb-5 rounded-md border border-line px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-3">
        <UserCheck className="size-4 text-brand-ink" />
        <p className="min-w-0 flex-1 text-sm">
          <span className="text-muted">Cliente: </span>
          {!review && "sin enviar"}
          {review?.status === "pending" && (
            <span>
              esperando a <strong>{review.clientName}</strong> desde el {day(review.requestedAt)}
            </span>
          )}
          {review?.status === "approved" && (
            <span className="font-medium text-ok">
              {review.decidedBy} ({review.clientName}) aprobó{review.decidedAt ? ` el ${day(review.decidedAt)}` : ""}
            </span>
          )}
          {review?.status === "rejected" && (
            <span className="font-medium text-danger">
              {review.decidedBy} ({review.clientName}) pidió cambios{review.decidedAt ? ` el ${day(review.decidedAt)}` : ""}
            </span>
          )}
        </p>
        {canSend && (
          <Button size="sm" variant="secondary" icon={<Send />} onClick={() => setOpen(true)}>
            {review ? "Enviar de nuevo" : "Enviar al cliente"}
          </Button>
        )}
      </div>
      {review?.comment && <p className="mt-2 border-l-4 border-line-strong pl-3 text-sm">{review.comment}</p>}
      {canSend && activeLinks.length > 0 && (
        <ul className="mt-2 flex flex-col gap-1 text-2xs text-muted">
          {activeLinks.map((link) => (
            <li key={link._id} className="flex items-center gap-2">
              <span>
                Enlace para {link.clientName}: vence el {day(link.expiresAt)}
                {link.views ? `, abierto ${link.views === 1 ? "1 vez" : `${link.views} veces`}` : ", aún sin abrir"}
              </span>
              <button type="button" onClick={() => void revoke(link)} className="font-medium text-danger hover:underline">
                Anular
              </button>
            </li>
          ))}
        </ul>
      )}

      <Modal
        open={open}
        onClose={() => {
          setOpen(false)
          setUrl(null)
          setError(null)
        }}
        title="Enviar al cliente para aprobación"
        description="El cliente verá esta tarea y su evidencia, y podrá aprobar o pedir cambios sin crear cuenta. El enlace sirve para una sola respuesta."
        footer={
          url ? (
            <Button
              onClick={() => {
                setOpen(false)
                setUrl(null)
              }}
            >
              Listo
            </Button>
          ) : (
            <>
              <Button variant="secondary" onClick={() => setOpen(false)} disabled={creating}>
                Cancelar
              </Button>
              <Button icon={<Send />} onClick={() => void create()} loading={creating} disabled={clientName.trim().length < 2}>
                Crear enlace
              </Button>
            </>
          )
        }
      >
        {!url ? (
          <div className="flex flex-col gap-4">
            <Field label="Cliente" hint="La empresa o persona que debe aprobar.">
              {(props) => <Input {...props} value={clientName} onChange={(event) => setClientName(event.target.value)} placeholder="Inmobiliaria Pacífico" autoFocus />}
            </Field>
            <Field label="El enlace vence en">
              {(props) => (
                <Select {...props} value={days} onChange={(event) => setDays(event.target.value)}>
                  <option value="3">3 días</option>
                  <option value="7">7 días</option>
                  <option value="14">14 días</option>
                  <option value="30">30 días</option>
                </Select>
              )}
            </Field>
            {error && <FormError>{error}</FormError>}
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <p className="text-sm">Listo. Copia el enlace o envíalo directo; por seguridad no se vuelve a mostrar.</p>
            <div className="flex gap-2">
              <Input readOnly value={url} aria-label="Enlace para el cliente" onFocus={(event) => event.target.select()} className="flex-1" />
              <Button
                variant="secondary"
                icon={<Copy />}
                onClick={() => {
                  void navigator.clipboard?.writeText(url).then(() => toast.success("Enlace copiado"))
                }}
              >
                Copiar
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href={`https://wa.me/?text=${encodeURIComponent(message)}`}
                target="_blank"
                rel="noreferrer"
                className={cn("inline-flex h-9 items-center gap-2 rounded-md bg-[#1f8f4e] px-4 text-sm font-medium text-white hover:bg-[#1a7a42]")}
              >
                <MessageCircle className="size-4" /> Enviar por WhatsApp
              </a>
              <a
                href={`mailto:?subject=${encodeURIComponent(`Aprobación: ${task.title}`)}&body=${encodeURIComponent(message)}`}
                className="inline-flex h-9 items-center gap-2 rounded-md border border-line-strong px-4 text-sm font-medium hover:border-brand/50"
              >
                <Mail className="size-4" /> Enviar por correo
              </a>
            </div>
          </div>
        )}
      </Modal>
    </section>
  )
}
