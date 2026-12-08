import { useCallback, useMemo } from "react"
import { api } from "./api"
import { useAuth } from "./auth"
import { useBoardRoom } from "./socket"
import type { Board, BoardColumn, BoardMember, Task } from "./types"
import { refId } from "./types"
import { columnNeedsEvidence } from "./taskState"
import { useLoader } from "./useLoader"

export const moveBlocker = (task: Task, column: BoardColumn, tasks: Task[], columns: BoardColumn[], board?: Board) => {
  const done = new Set(columns.filter((item) => item.isDoneColumn).map((item) => item.key))
  const pending = (task.dependsOn ?? []).filter((id) => {
    const other = tasks.find((item) => item._id === id)
    return other && !done.has(other.status)
  })
  if (pending.length) return pending.length === 1 ? "Esta tarea espera a otra que aún no termina." : `Esta tarea espera a ${pending.length} tareas que aún no terminan.`
  if (columnNeedsEvidence(board, column) && !task.evidence.length) return `"${column.name}" pide evidencia. Toma una foto desde la tarea primero.`
  if (column.isDoneColumn && board?.requireApprovalToClose && task.reviewStatus !== "approved") return "En este tablero la tarea se cierra cuando está aprobada. Envíala a revisión primero."
  return null
}

export const useBoard = (id: string) => {
  const { user } = useAuth()
  const loader = useLoader(
    `tablero:${id}`,
    async () => {
      const [board, members, tasks] = await Promise.all([api.board(id), api.members(id), api.tasks(id)])
      return { board, members, tasks }
    },
    "No se pudo cargar el tablero.",
  )
  const { setData, reload } = loader

  const updateTasks = useCallback((update: (tasks: Task[]) => Task[]) => setData((prev) => (prev ? { ...prev, tasks: update(prev.tasks) } : prev)), [setData])
  const putTask = useCallback((task: Task) => updateTasks((tasks) => (tasks.some((item) => item._id === task._id) ? tasks.map((item) => (item._id === task._id ? task : item)) : [...tasks, task])), [updateTasks])

  const handlers = useMemo(
    () => ({
      "task:created": putTask,
      "task:updated": putTask,
      "task:deleted": ({ taskId }: { taskId: string }) => updateTasks((tasks) => tasks.filter((item) => item._id !== taskId)),
      "tasks:reordered": reload,
      "board:updated": reload,
      "board:columns:reordered": reload,
      "board:supervisors:updated": reload,
    }),
    [putTask, updateTasks, reload],
  )
  useBoardRoom(id, handlers)

  const data = loader.data
  const columns = useMemo(() => (data ? [...data.board.columns].sort((a, b) => a.order - b.order) : []), [data])
  const names = useMemo(() => Object.fromEntries((data?.members ?? []).map((member: BoardMember) => [member.id, member.name])), [data])
  const me = data?.members.find((member) => member.id === user?.id)
  const isOwner = Boolean(data && user && refId(data.board.owner) === user.id)

  return {
    ...loader,
    board: data?.board as Board | undefined,
    members: data?.members ?? [],
    tasks: data?.tasks ?? [],
    columns,
    names,
    readOnly: Boolean(me?.isObserver),
    userId: user?.id,
    canReview: Boolean(me?.isSupervisor) || isOwner,
    updateTasks,
    putTask,
  }
}
