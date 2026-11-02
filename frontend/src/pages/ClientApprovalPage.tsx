import { useEffect, useState } from "react"
import { useParams } from "react-router-dom"
import { CalendarDays, Check, CheckSquare, FileText, MapPin, MessageSquareWarning, Square } from "lucide-react"
import { clientReviewAPI, type PublicClientReview } from "../services/clientReviewAPI"
import { getFileUrl } from "../services/authAPI"
import { getApiErrorMessage } from "../utils/httpError"
import { useDocumentTitle } from "../utils/useDocumentTitle"
import { Button, Field, FormError, Input, Logo, PageLoader, ReviewTag, Textarea, cn } from "../components/ui"

const when = (iso: string) => new Date(iso).toLocaleString("es-CL", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })
const isImage = (file: { mimeType?: string; url: string }) => /^image\//.test(file.mimeType ?? "") || /\.(jpe?g|png|webp)$/i.test(file.url)

export const ClientApprovalPage = () => {
  const { token = "" } = useParams()
  const [data, setData] = useState<PublicClientReview | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [name, setName] = useState("")
  const [comment, setComment] = useState("")
  const [sending, setSending] = useState<"approved" | "rejected" | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<NonNullable<PublicClientReview["task"]["clientReview"]> | null>(null)
  useDocumentTitle(data ? `Aprobar: ${data.task.title}` : "Aprobación del cliente")

  useEffect(() => {
    let alive = true
    clientReviewAPI.view(token).then(
      (response) => alive && setData(response),
      (err: unknown) => alive && setLoadError(getApiErrorMessage(err, "No se pudo abrir este enlace.")),
    )
    return () => {
      alive = false
    }
  }, [token])

  const decide = async (decision: "approved" | "rejected") => {
    if (name.trim().length < 2) {
      setError("Escribe tu nombre para firmar la respuesta.")
      return
    }
    if (decision === "rejected" && comment.trim().length < 3) {
      setError("Cuéntale al equipo qué hay que cambiar.")
      return
    }
    setSending(decision)
    setError(null)
    try {
      setResult(await clientReviewAPI.decide(token, { decision, name: name.trim(), comment: comment.trim() }))
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, "No se pudo enviar tu respuesta. Inténtalo de nuevo."))
    } finally {
      setSending(null)
    }
  }

  if (!data && !loadError) return <PageLoader />

  const answer = result ?? (data?.answered ? data.task.clientReview : null)

  return (
    <div className="min-h-dvh bg-canvas text-ink">
      <header className="bg-deep text-on-deep">
        <div className="mx-auto max-w-3xl px-5 pt-6 pb-10">
          <Logo inverse />
          {data && (
            <>
              <p className="mt-8 text-sm text-on-deep-muted">
                {data.requestedBy} te pidió revisar este trabajo{data.board.workspace ? ` de ${data.board.workspace}` : ""}.
              </p>
              <h1 className="mt-2 text-[clamp(1.75rem,5vw,2.5rem)] leading-tight">{data.task.title}</h1>
              <p className="mt-2 text-sm text-on-deep-muted">
                Proyecto {data.board.name} · para {data.clientName}
              </p>
            </>
          )}
        </div>
      </header>

      <main className="mx-auto -mt-5 max-w-3xl px-5 pb-16">
        {loadError && (
          <div className="rounded-lg bg-surface p-6 shadow-pop">
            <p className="font-display text-lg font-bold">Este enlace no está disponible</p>
            <p className="mt-2 text-sm text-muted">{loadError}</p>
          </div>
        )}

        {data && (
          <>
            {answer && answer.status !== "pending" && (
              <section className="mb-5 rounded-lg bg-surface p-6 shadow-pop" aria-live="polite">
                {answer.status === "approved" ? (
                  <ReviewTag status="approved" size="lg" className={cn(result && "stamp-land")} />
                ) : (
                  <span data-status="rejected" className={cn("stamp stamp-lg inline-flex items-center gap-2", result && "stamp-land")}>
                    <MessageSquareWarning className="size-5" /> Cambios pedidos
                  </span>
                )}
                <p className="mt-4 text-base">
                  {answer.status === "approved" ? "Gracias. El equipo ya sabe que apruebas este trabajo." : "Gracias. El equipo recibió lo que hay que cambiar."}
                </p>
                <p className="mt-1 text-sm text-muted">
                  Respondido por {answer.decidedBy}
                  {answer.decidedAt ? ` el ${when(answer.decidedAt)}` : ""}
                </p>
                {answer.comment && <blockquote className="mt-3 border-l-4 border-line-strong pl-3 text-sm">{answer.comment}</blockquote>}
              </section>
            )}

            <section className="rounded-lg bg-surface p-5 shadow-pop sm:p-6">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-full bg-brand-soft px-2.5 py-1 font-medium text-brand-ink">{data.task.column}</span>
                {data.task.supervisorReview === "approved" && <ReviewTag status="approved" />}
                {data.task.dueDate && (
                  <span className="inline-flex items-center gap-1 text-muted">
                    <CalendarDays className="size-3.5" /> Fecha comprometida: {new Date(data.task.dueDate).toLocaleDateString("es-CL", { day: "numeric", month: "long" })}
                  </span>
                )}
              </div>
              {data.task.description && <p className="mt-4 text-base whitespace-pre-line">{data.task.description}</p>}

              {data.task.checklist.length > 0 && (
                <div className="mt-5">
                  <h2 className="text-sm font-semibold">Lo que incluye</h2>
                  <ul className="mt-2 flex flex-col gap-1.5">
                    {data.task.checklist.map((item) => (
                      <li key={item.label} className="flex items-center gap-2 text-sm">
                        {item.done ? <CheckSquare className="size-4 text-ok" /> : <Square className="size-4 text-faint" />}
                        <span className={cn(!item.done && "text-muted")}>{item.label}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="mt-6">
                <h2 className="text-sm font-semibold">Evidencia ({data.task.evidence.length})</h2>
                {data.task.evidence.length === 0 && <p className="mt-2 text-sm text-muted">Esta tarea aún no tiene fotos ni archivos.</p>}
                <ul className="mt-3 grid gap-4 sm:grid-cols-2">
                  {data.task.evidence.map((file) => (
                    <li key={file.url} className="overflow-hidden rounded-md border border-line">
                      {isImage(file) ? (
                        <a href={getFileUrl(file.url)} target="_blank" rel="noreferrer" aria-label={`Ver ${file.name} en grande`}>
                          <img src={getFileUrl(file.url)} alt={file.description || file.name} className="aspect-[4/3] w-full bg-sunken object-cover" loading="lazy" />
                        </a>
                      ) : (
                        <a href={getFileUrl(file.url)} target="_blank" rel="noreferrer" className="flex aspect-[4/3] flex-col items-center justify-center gap-2 bg-sunken text-sm text-brand-ink hover:underline">
                          <FileText className="size-8" /> Abrir {file.name}
                        </a>
                      )}
                      <div className="flex flex-col gap-1 p-3 text-xs text-muted">
                        {file.description && <p className="text-sm text-ink">{file.description}</p>}
                        <p>
                          {file.capture?.source === "camera" ? "Foto tomada en terreno" : "Subida"} por {file.uploadedBy}, el {when(file.capture?.takenAt ?? file.createdAt)}
                        </p>
                        {file.capture?.latitude !== undefined && file.capture.longitude !== undefined && (
                          <a
                            href={`https://www.google.com/maps/search/?api=1&query=${file.capture.latitude},${file.capture.longitude}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-brand-ink hover:underline"
                          >
                            <MapPin className="size-3.5" /> Ver dónde se tomó
                          </a>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </section>

            {!answer || answer.status === "pending" ? (
              <section className="mt-5 rounded-lg bg-surface p-5 shadow-pop sm:p-6" aria-labelledby="decision-title">
                <h2 id="decision-title" className="font-display text-xl font-bold">
                  ¿Apruebas este trabajo?
                </h2>
                <p className="mt-1 text-sm text-muted">Tu respuesta queda registrada con tu nombre y la fecha. Solo puedes responder una vez con este enlace.</p>
                <div className="mt-5 flex flex-col gap-4">
                  <Field label="Tu nombre">{(props) => <Input {...props} value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" placeholder="Nombre y apellido" />}</Field>
                  <Field label="Comentario" hint="Obligatorio si pides cambios.">
                    {(props) => <Textarea {...props} rows={3} value={comment} onChange={(event) => setComment(event.target.value)} placeholder="Ej.: falta repasar la pintura del baño" />}
                  </Field>
                  {error && <FormError>{error}</FormError>}
                  <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                    <Button variant="secondary" size="lg" onClick={() => void decide("rejected")} loading={sending === "rejected"} disabled={Boolean(sending)}>
                      Pedir cambios
                    </Button>
                    <Button size="lg" icon={<Check />} onClick={() => void decide("approved")} loading={sending === "approved"} disabled={Boolean(sending)}>
                      Aprobar
                    </Button>
                  </div>
                </div>
              </section>
            ) : null}

            <p className="mt-6 text-center text-xs text-faint">
              Este enlace vence el {when(data.expiresAt)}
              <br />
              Hecho con TaskBoard: tareas con evidencia y aprobación.
            </p>
          </>
        )}
      </main>
    </div>
  )
}
