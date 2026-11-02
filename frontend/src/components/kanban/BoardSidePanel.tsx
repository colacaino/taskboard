import React, { useEffect, useRef, useState } from "react"
import { Download, FileCheck2, FileText, Send, Upload, X } from "lucide-react"
import type { Board, BoardActivity } from "../../types/Board"
import { getFileUrl } from "../../services/authAPI"
import { Avatar, Button, Field, IconButton, Input, Modal, Spinner, Tabs, Textarea, cn } from "../ui"

export interface ChatMessage {
  _id: string
  message: string
  createdAt: string
  user: { _id: string; name: string; email: string; role?: string }
}

export type SidePanelTab = "chat" | "files" | "activity"

interface BoardSidePanelProps {
  board: Board
  tab: SidePanelTab
  onTabChange: (tab: SidePanelTab) => void
  onClose: () => void
  currentUserId?: string
  chatMessages: ChatMessage[]
  chatLoading: boolean
  onSendMessage: (text: string) => Promise<boolean>
  activities: BoardActivity[]
  activityLoading: boolean
  canUploadFiles: boolean
  onUploadFile: (file: File, description: string) => Promise<boolean>
}

const formatSize = (bytes?: number) => {
  const kb = (bytes || 0) / 1024
  return kb > 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(kb))} KB`
}

const dayKey = (iso: string) => new Date(iso).toDateString()

const dayLabel = (iso: string) => {
  const date = new Date(iso)
  const today = new Date()
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1)
  if (date.toDateString() === today.toDateString()) return "Hoy"
  if (date.toDateString() === yesterday.toDateString()) return "Ayer"
  return date.toLocaleDateString("es", { weekday: "long", day: "numeric", month: "long" })
}

const time = (iso: string) => new Date(iso).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" })

const ChatTab = ({ messages, loading, currentUserId, onSend }: { messages: ChatMessage[]; loading: boolean; currentUserId?: string; onSend: (text: string) => Promise<boolean> }) => {
  const [text, setText] = useState("")
  const [sending, setSending] = useState(false)
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" })
  }, [messages.length])

  const send = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!text.trim()) return
    setSending(true)
    if (await onSend(text.trim())) setText("")
    setSending(false)
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex-1 overflow-y-auto px-4 py-3">
        {loading && messages.length === 0 ? (
          <div className="flex justify-center py-8 text-muted">
            <Spinner label="Cargando chat" />
          </div>
        ) : messages.length === 0 ? (
          <p className="py-10 text-center text-xs text-muted">Aún no hay mensajes. Lo que escribas aquí lo verá todo el tablero.</p>
        ) : (
          <ol className="flex flex-col gap-3">
            {messages.map((message, index) => {
              const previous = messages[index - 1]
              const newDay = !previous || dayKey(previous.createdAt) !== dayKey(message.createdAt)
              const grouped = !newDay && previous?.user?._id === message.user?._id
              const mine = message.user?._id === currentUserId
              return (
                <li key={message._id}>
                  {newDay && <p className="mb-2 text-center text-2xs text-faint first-letter:uppercase">{dayLabel(message.createdAt)}</p>}
                  <div className={cn("flex gap-2.5", grouped && "-mt-2")}>
                    {grouped ? <span className="w-8 shrink-0" /> : <Avatar name={message.user?.name} />}
                    <div className="min-w-0 flex-1">
                      {!grouped && (
                        <p className="flex items-baseline gap-2 text-xs">
                          <span className="font-medium">{mine ? "Tú" : message.user?.name}</span>
                          <span className="text-2xs text-faint">{time(message.createdAt)}</span>
                        </p>
                      )}
                      <p className="text-sm break-words whitespace-pre-wrap">{message.message}</p>
                    </div>
                  </div>
                </li>
              )
            })}
          </ol>
        )}
        <div ref={endRef} />
      </div>
      <form onSubmit={send} className="flex gap-2 border-t border-line p-3">
        <Input aria-label="Mensaje" placeholder="Escribe un mensaje" value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} />
        <IconButton label="Enviar mensaje" type="submit" disabled={sending || !text.trim()} className="bg-brand text-white hover:bg-brand-hover hover:text-white dark:text-[#120c2e]">
          {sending ? <Spinner /> : <Send />}
        </IconButton>
      </form>
    </div>
  )
}

const FilesTab = ({ files, canUpload, onUpload }: { files: Board["files"]; canUpload: boolean; onUpload: (file: File, description: string) => Promise<boolean> }) => {
  const inputRef = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<File | null>(null)
  const [description, setDescription] = useState("")
  const [uploading, setUploading] = useState(false)
  const [selected, setSelected] = useState<Board["files"][number] | null>(null)

  const upload = async () => {
    if (!pending) return
    setUploading(true)
    const ok = await onUpload(pending, description.trim())
    setUploading(false)
    if (ok) {
      setPending(null)
      setDescription("")
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {canUpload && (
        <div className="border-b border-line p-3">
          <Button variant="secondary" icon={<Upload />} className="w-full" onClick={() => inputRef.current?.click()}>
            Subir archivo
          </Button>
          <p className="mt-1.5 text-center text-2xs text-faint">PDF, imágenes o Word, hasta 5 MB</p>
          <input
            ref={inputRef}
            type="file"
            className="hidden"
            accept=".pdf,.png,.jpg,.jpeg,.doc,.docx"
            onChange={(event) => {
              const file = event.target.files?.[0]
              if (file) setPending(file)
              event.target.value = ""
            }}
          />
        </div>
      )}
      <ul className="flex-1 overflow-y-auto p-1.5">
        {files.length === 0 && (
          <li className="px-4 py-10 text-center text-xs text-muted">
            {canUpload ? "Comparte aquí documentos de referencia para todo el equipo." : "Todavía no hay archivos en este tablero."}
          </li>
        )}
        {files.map((file) => (
          <li key={file._id}>
            <button onClick={() => setSelected(file)} className="flex w-full items-start gap-3 rounded-md px-2.5 py-2 text-left hover:bg-sunken">
              {file.kind === "task-evidence" ? <FileCheck2 className="mt-0.5 size-4 shrink-0 text-ok" /> : <FileText className="mt-0.5 size-4 shrink-0 text-muted" />}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm" title={file.name}>
                  {file.name}
                </span>
                <span className="block text-2xs text-muted">
                  {formatSize(file.size)}, {new Date(file.createdAt).toLocaleDateString("es", { day: "numeric", month: "short" })}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>

      <Modal
        open={Boolean(pending)}
        onClose={() => !uploading && setPending(null)}
        title="Subir archivo al tablero"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setPending(null)} disabled={uploading}>
              Cancelar
            </Button>
            <Button onClick={upload} loading={uploading}>
              Subir archivo
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-3 rounded-md border border-line bg-sunken px-3 py-2">
            <FileText className="size-4 text-muted" />
            <span className="min-w-0 flex-1 truncate text-sm">{pending?.name}</span>
            <span className="text-2xs text-muted">{formatSize(pending?.size)}</span>
          </div>
          <Field label="Descripción" hint="Opcional">
            {(props) => <Textarea {...props} rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />}
          </Field>
        </div>
      </Modal>

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.name ?? ""}
        description={selected ? `${selected.kind === "task-evidence" ? "Evidencia" : "Archivo del tablero"}, ${formatSize(selected.size)}, ${new Date(selected.createdAt).toLocaleString("es")}` : undefined}
        size="sm"
        footer={
          selected && (
            <a
              href={getFileUrl(selected.url)}
              download={selected.name}
              className="inline-flex h-9 items-center gap-2 rounded-md bg-brand px-3.5 text-sm font-medium text-white hover:bg-brand-hover dark:text-[#120c2e]"
            >
              <Download className="size-4" />
              Descargar
            </a>
          )
        }
      >
        <p className="text-sm text-muted">{selected?.description || "Sin descripción."}</p>
      </Modal>
    </div>
  )
}

const ActivityTab = ({ activities, loading }: { activities: BoardActivity[]; loading: boolean }) => (
  <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
    {loading && activities.length === 0 ? (
      <div className="flex justify-center py-8 text-muted">
        <Spinner label="Cargando actividad" />
      </div>
    ) : activities.length === 0 ? (
      <p className="py-10 text-center text-xs text-muted">Aquí quedará registrado cada cambio del tablero.</p>
    ) : (
      <ol className="relative flex flex-col gap-3.5 border-l border-line pl-4">
        {activities.map((activity) => (
          <li key={activity._id} className="relative">
            <span aria-hidden className="absolute top-1.5 -left-[1.3rem] size-2 rounded-full border-2 border-surface bg-line-strong" />
            <p className="text-sm">
              <span className="font-medium">{typeof activity.user === "string" ? "Alguien" : activity.user?.name}</span>{" "}
              <span className="text-muted">{activity.message.charAt(0).toLowerCase() + activity.message.slice(1)}</span>
            </p>
            <p className="text-2xs text-faint">
              {new Date(activity.createdAt).toLocaleString("es", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
            </p>
          </li>
        ))}
      </ol>
    )}
  </div>
)

export const BoardSidePanel = (props: BoardSidePanelProps) => (
  <div className="flex h-full min-h-0 flex-col bg-surface">
    <div className="flex items-center border-b border-line pr-2">
      <Tabs
        className="flex-1 border-b-0 px-2"
        label="Panel del tablero"
        value={props.tab}
        onChange={props.onTabChange}
        items={[
          { value: "chat", label: "Chat" },
          { value: "files", label: "Archivos", count: props.board.files?.length || undefined },
          { value: "activity", label: "Actividad" },
        ]}
      />
      <IconButton label="Cerrar panel" size="sm" onClick={props.onClose}>
        <X />
      </IconButton>
    </div>
    {props.tab === "chat" && (
      <ChatTab messages={props.chatMessages} loading={props.chatLoading} currentUserId={props.currentUserId} onSend={props.onSendMessage} />
    )}
    {props.tab === "files" && <FilesTab files={props.board.files || []} canUpload={props.canUploadFiles} onUpload={props.onUploadFile} />}
    {props.tab === "activity" && <ActivityTab activities={props.activities} loading={props.activityLoading} />}
  </div>
)
