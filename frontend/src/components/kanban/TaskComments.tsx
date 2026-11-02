import type React from "react"
import { useState } from "react"
import { Trash2 } from "lucide-react"
import toast from "react-hot-toast"
import { taskAPI } from "../../services/taskAPI"
import type { Task, TaskComment } from "../../types/Task"
import { getApiErrorMessage } from "../../utils/httpError"
import { Avatar, Button, IconButton, Textarea } from "../ui"

interface TaskCommentsProps {
  task: Task
  memberNames: Record<string, string>
  currentUserId?: string
  canModerate: boolean
  onTaskUpdated: (task: Task) => void
}

const authorId = (author: TaskComment["author"]) => (typeof author === "string" ? author : author?._id)

const when = (iso: string) => {
  const date = new Date(iso)
  const sameDay = date.toDateString() === new Date().toDateString()
  return date.toLocaleString("es", sameDay ? { hour: "2-digit", minute: "2-digit" } : { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
}

export const TaskComments = ({ task, memberNames, currentUserId, canModerate, onTaskUpdated }: TaskCommentsProps) => {
  const [text, setText] = useState("")
  const [sending, setSending] = useState(false)
  const comments = [...(task.comments || [])].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())

  const send = async (event?: React.FormEvent) => {
    event?.preventDefault()
    if (!text.trim()) return
    setSending(true)
    try {
      onTaskUpdated(await taskAPI.addComment(task._id, text.trim()))
      setText("")
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "No se pudo publicar el comentario"))
    } finally {
      setSending(false)
    }
  }

  const remove = async (commentId: string) => {
    try {
      onTaskUpdated(await taskAPI.deleteComment(task._id, commentId))
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "No se pudo borrar el comentario"))
    }
  }

  return (
    <section aria-label="Comentarios" className="mt-6 border-t border-line pt-5">
      <h3 className="text-sm font-semibold">
        Comentarios {comments.length > 0 && <span className="font-normal text-muted tabular-nums">{comments.length}</span>}
      </h3>

      {comments.length > 0 && (
        <ol className="mt-3 flex flex-col gap-4">
          {comments.map((comment) => {
            const id = authorId(comment.author)
            const name = (typeof comment.author === "object" && comment.author?.name) || (id && memberNames[id]) || "Ex miembro"
            const mine = id === currentUserId
            return (
              <li key={comment._id} className="group flex gap-2.5">
                <Avatar name={name} size="sm" className="mt-0.5" />
                <div className="min-w-0 flex-1">
                  <p className="flex items-baseline gap-2 text-xs">
                    <span className="font-medium">{mine ? "Tú" : name}</span>
                    <span className="text-2xs text-faint">{when(comment.createdAt)}</span>
                  </p>
                  <p className="mt-0.5 text-sm break-words whitespace-pre-wrap">{comment.text}</p>
                </div>
                {(mine || canModerate) && (
                  <IconButton label="Borrar comentario" size="sm" className="opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100" onClick={() => remove(comment._id)}>
                    <Trash2 />
                  </IconButton>
                )}
              </li>
            )
          })}
        </ol>
      )}

      <form onSubmit={send} className="mt-3 flex flex-col gap-2">
        <Textarea
          aria-label="Escribe un comentario"
          rows={2}
          placeholder="Escribe un comentario. Avisaremos a los responsables de la tarea."
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void send()
          }}
          maxLength={2000}
        />
        <div className="flex items-center justify-between">
          <span className="text-2xs text-faint">Ctrl + Enter para enviar</span>
          <Button type="submit" size="sm" variant="secondary" loading={sending} disabled={!text.trim()}>
            Comentar
          </Button>
        </div>
      </form>
    </section>
  )
}
