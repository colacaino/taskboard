import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom"
import { BarChart3, Calendar, Columns3, FileDown, List, PanelRight, PenLine, Plus, Search, Settings2, Share2, Sparkles, Zap } from "lucide-react"
import toast from "react-hot-toast"
import { useAuth } from "../../contexts/AuthContext"
import { useSocket } from "../../contexts/SocketContext"
import { boardAPI } from "../../services/boardAPI"
import { taskAPI } from "../../services/taskAPI"
import { reportAPI, reportErrorMessage } from "../../services/reportAPI"
import { useAiEnabled, type TaskProposal } from "../../services/aiAPI"
import { TaskForm } from "../TaskForm"
import { KanbanBoard } from "../KanbanBoard"
import { BoardListView } from "./BoardListView"
import { BoardCalendarView } from "./BoardCalendarView"
import { BoardInsightsView } from "./BoardInsightsView"
import { Whiteboard } from "../whiteboard/Whiteboard"
import { BoardAutomationsPanel } from "./BoardAutomationsPanel"
import { BoardSidePanel, type ChatMessage, type SidePanelTab } from "./BoardSidePanel"
import { BoardTeamModal } from "./BoardTeamModal"
import { BoardReportModal } from "./BoardReportModal"
import { BoardSummaryModal } from "./BoardSummaryModal"
import { EvidenceCheckPanel } from "./EvidenceCheckPanel"
import { ClientReviewSection } from "./ClientReviewSection"
import { ShareBoardModal } from "./ShareBoardModal"
import { BoardSettingsModal } from "./BoardSettingsModal"
import { TaskComments } from "./TaskComments"
import { TaskDependencies } from "./TaskDependencies"
import { TaskWorkPanel } from "./TaskWorkPanel"
import { BoardWorkContext } from "./boardContext"
import { notifyWorkChanged } from "../../services/activeWork"
import { columnNeedsEvidence, hasWorked, isTaskDone, sessionOf } from "../../utils/taskState"
import { useDocumentTitle } from "../../utils/useDocumentTitle"
import type { Board, BoardActivity, BoardMember } from "../../types/Board"
import type { Task, CreateTaskData, UpdateTaskData } from "../../types/Task"
import { getApiErrorMessage, getApiErrorStatus } from "../../utils/httpError"
import { AvatarStack, Badge, Button, EmptyState, IconButton, Input, Modal, PageLoader, Segmented, Select, cn } from "../ui"

type ViewMode = "kanban" | "list" | "calendar" | "whiteboard" | "insights"
type PriorityFilter = "all" | "low" | "medium" | "high"
type StateFilter = "all" | "overdue" | "with-evidence" | "without-evidence" | "pending-review" | "blocked" | "not-started"

const idOf = (value: unknown): string =>
  typeof value === "string" ? value : String((value as { _id?: string })?._id ?? "")

const TYPE_LABEL: Record<Board["boardType"], string> = {
  personal: "Personal",
  team: "Equipo",
  supervised: "Supervisado",
  classroom: "Supervisado",
}

const VIEW_PARAM: Record<ViewMode, string> = { kanban: "tablero", list: "lista", calendar: "calendario", whiteboard: "pizarra", insights: "indicadores" }

const wideScreen = () => typeof window !== "undefined" && window.matchMedia("(min-width: 1280px)").matches

export const KanbanPage: React.FC = () => {
  const { boardId } = useParams<{ boardId: string }>()
  const navigate = useNavigate()
  const { state: authState } = useAuth()
  const socket = useSocket()

  const [board, setBoard] = useState<Board | null>(null)
  const [tasks, setTasks] = useState<Task[]>([])
  const [members, setMembers] = useState<BoardMember[]>([])
  const [loading, setLoading] = useState(true)
  const [tasksLoading, setTasksLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [editingTask, setEditingTask] = useState<Task | null>(null)
  const [createInColumn, setCreateInColumn] = useState<string | null>(null)
  const [savingTask, setSavingTask] = useState(false)

  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([])
  const [chatLoading, setChatLoading] = useState(false)
  const [activities, setActivities] = useState<BoardActivity[]>([])
  const [activityLoading, setActivityLoading] = useState(false)

  const [searchQuery, setSearchQuery] = useState("")
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>("all")
  const [stateFilter, setStateFilter] = useState<StateFilter>("all")
  const [assigneeFilter, setAssigneeFilter] = useState("all")

  const [searchParams, setSearchParams] = useSearchParams()
  const viewMode = (Object.keys(VIEW_PARAM) as ViewMode[]).find((mode) => VIEW_PARAM[mode] === searchParams.get("vista")) ?? "kanban"
  const setViewMode = (mode: ViewMode) =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (mode === "kanban") next.delete("vista")
        else next.set("vista", VIEW_PARAM[mode])
        return next
      },
      { replace: true },
    )
  const [panelOpen, setPanelOpen] = useState(wideScreen)
  const [panelTab, setPanelTab] = useState<SidePanelTab>("chat")
  const [showTeam, setShowTeam] = useState(false)
  const [showShare, setShowShare] = useState(false)
  const [showReport, setShowReport] = useState(false)
  const [showSummary, setShowSummary] = useState(false)
  const aiEnabled = useAiEnabled()
  const [showAutomations, setShowAutomations] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)

  const userId = authState.user?.id
  const ownerId = board ? idOf(board.owner) : undefined
  const isOwner = Boolean(board && ownerId === userId)
  const isSupervisor = Boolean(board?.supervisors?.some((entry) => idOf(entry) === userId))
  const isSupervisedBoard = board?.boardType === "supervised" || board?.boardType === "classroom"

  const canManageColumns = Boolean(board && (isOwner || isSupervisor || board.columnManagers?.some((entry) => idOf(entry) === userId)))
  const canUploadBoardFiles = Boolean(board && (!isSupervisedBoard || isSupervisor || isOwner))
  const canEditMemberPermissions = isOwner
  const canReview = isOwner || isSupervisor
  const canEditBoard = isOwner || isSupervisor
  const canModerateComments = isOwner || Boolean(board?.columnManagers?.some((entry) => idOf(entry) === userId))
  const isObserverOnly = Boolean(
    board &&
      !isOwner &&
      !isSupervisor &&
      board.observers?.some((entry) => idOf(entry) === userId) &&
      !board.members?.some((entry) => idOf(entry) === userId),
  )
  const canEditTasks = !isObserverOnly

  useDocumentTitle(board?.name)

  const memberNames = useMemo(() => Object.fromEntries(members.map((member) => [member.id, member.name])), [members])

  const filteredTasks = useMemo(() => {
    const normalizedSearch = searchQuery.trim().toLowerCase()
    const now = new Date()
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())

    return tasks.filter((task) => {
      if (priorityFilter !== "all" && task.priority !== priorityFilter) return false
      if (stateFilter === "overdue" && (!task.dueDate || new Date(task.dueDate) >= today)) return false
      if (stateFilter === "with-evidence" && !task.evidence?.length) return false
      if (stateFilter === "without-evidence" && task.evidence?.length) return false
      if (stateFilter === "pending-review" && task.reviewStatus !== "pending") return false
      if (stateFilter === "blocked" && !task.blocked) return false
      if (stateFilter === "not-started" && (hasWorked(task) || !board || isTaskDone(board, task))) return false
      const assignees = task.assignees || []
      if (assigneeFilter === "me" && !assignees.includes(userId ?? "")) return false
      if (assigneeFilter === "none" && assignees.length > 0) return false
      if (!["all", "me", "none"].includes(assigneeFilter) && !assignees.includes(assigneeFilter)) return false
      if (!normalizedSearch) return true
      return `${task.title} ${task.description} ${(task.tags || []).join(" ")}`.toLowerCase().includes(normalizedSearch)
    })
  }, [priorityFilter, searchQuery, stateFilter, assigneeFilter, userId, tasks, board])

  const openLoad = useMemo(() => {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const load: Record<string, { open: number; overdue: number }> = {}
    if (!board) return load
    for (const task of tasks) {
      if (isTaskDone(board, task)) continue
      for (const id of task.assignees || []) {
        load[id] ??= { open: 0, overdue: 0 }
        load[id].open += 1
        if (task.dueDate && new Date(task.dueDate.split("T")[0] + "T00:00:00") < today) load[id].overdue += 1
      }
    }
    return load
  }, [tasks, board])

  const blockedCounts = useMemo(() => {
    const doneKeys = new Set((board?.columns ?? []).filter((column) => column.isDoneColumn).map((column) => column.key))
    const statusById = new Map(tasks.map((task) => [task._id, task.status]))
    const counts: Record<string, number> = {}
    for (const task of tasks) {
      const pending = (task.dependsOn ?? []).filter((id) => statusById.has(id) && !doneKeys.has(statusById.get(id) as string)).length
      if (pending) counts[task._id] = pending
    }
    return counts
  }, [tasks, board?.columns])

  const hasFilters = Boolean(searchQuery || priorityFilter !== "all" || stateFilter !== "all" || assigneeFilter !== "all")

  const fetchBoard = useCallback(async () => {
    if (!boardId) return
    try {
      const boardData = await boardAPI.getById(boardId)
      setBoard({ ...boardData, columns: [...(boardData.columns || [])].sort((a, b) => a.order - b.order) })
      try {
        setMembers(await boardAPI.getMembers(boardId))
      } catch (memberError: unknown) {
        console.error("No se pudieron cargar miembros", memberError)
      }
    } catch (error: unknown) {
      setError(getApiErrorMessage(error, "No se pudo cargar el tablero"))
      const status = getApiErrorStatus(error)
      if (status === 403 || status === 404) setTimeout(() => navigate("/dashboard"), 2500)
    }
  }, [boardId, navigate])

  const fetchTasks = useCallback(async () => {
    if (!boardId) return
    setTasksLoading(true)
    try {
      const tasksData = await taskAPI.getBoardTasks(boardId)
      setTasks(tasksData.filter((task) => task && task._id))
    } catch (error: unknown) {
      setError(getApiErrorMessage(error, "No se pudieron cargar las tareas"))
    } finally {
      setTasksLoading(false)
    }
  }, [boardId])

  const fetchChat = useCallback(async () => {
    if (!boardId) return
    setChatLoading(true)
    try {
      setChatMessages(await boardAPI.getChat(boardId))
    } catch (error: unknown) {
      console.error("Error chat", error)
    } finally {
      setChatLoading(false)
    }
  }, [boardId])

  const fetchActivity = useCallback(async () => {
    if (!boardId) return
    setActivityLoading(true)
    try {
      setActivities(await boardAPI.getActivity(boardId))
    } catch (error: unknown) {
      console.error("Error activity", error)
    } finally {
      setActivityLoading(false)
    }
  }, [boardId])

  useEffect(() => {
    const loadData = async () => {
      setLoading(true)
      await Promise.all([fetchBoard(), fetchTasks(), fetchChat(), fetchActivity()])
      setLoading(false)
    }
    void loadData()
  }, [fetchActivity, fetchBoard, fetchChat, fetchTasks])

  useEffect(() => {
    if (!socket || !boardId) return

    const join = () => socket.emit("board:join", boardId)
    let connectedBefore = socket.connected
    const onConnect = () => {
      join()
      if (connectedBefore) {
        void fetchBoard()
        void fetchTasks()
      }
      connectedBefore = true
    }
    const refreshBoardAndTasks = () => {
      void fetchBoard()
      void fetchTasks()
    }
    const refreshBoard = () => void fetchBoard()
    const refreshTasks = () => void fetchTasks()

    const onTaskCreated = (task: Task) => setTasks((prev) => (prev.some((item) => item._id === task._id) ? prev : [task, ...prev]))
    const onTaskUpdated = (task: Task) =>
      setTasks((prev) => {
        const index = prev.findIndex((item) => item._id === task._id)
        if (index < 0) return [task, ...prev]
        const next = [...prev]
        next[index] = task
        return next
      })
    const onTaskDeleted = ({ taskId }: { taskId: string }) => setTasks((prev) => prev.filter((item) => item._id !== taskId))
    const onChatMessage = (message: ChatMessage) =>
      setChatMessages((prev) => (prev.some((item) => item._id === message._id) ? prev : [...prev, message]))
    const onBoardFileUploaded = (file: Board["files"][number]) =>
      setBoard((prev) => (!prev || prev.files.some((item) => item._id === file._id) ? prev : { ...prev, files: [file, ...prev.files] }))
    const onBoardActivity = (activity: BoardActivity) =>
      setActivities((prev) => (prev.some((item) => item._id === activity._id) ? prev : [activity, ...prev].slice(0, 200)))

    const handlers: Array<[string, (...args: never[]) => void]> = [
      ["connect", onConnect],
      ["task:created", onTaskCreated],
      ["task:updated", onTaskUpdated],
      ["task:deleted", onTaskDeleted],
      ["tasks:reordered", refreshTasks],
      ["chat:message", onChatMessage],
      ["board:file:uploaded", onBoardFileUploaded],
      ["board:activity", onBoardActivity],
      ["board:updated", refreshBoard],
      ["board:column:created", refreshBoardAndTasks],
      ["board:column:updated", refreshBoardAndTasks],
      ["board:columns:reordered", refreshBoardAndTasks],
      ["board:columns:updated", refreshBoardAndTasks],
      ["board:managers:updated", refreshBoard],
      ["board:supervisors:updated", refreshBoard],
    ]

    for (const [event, handler] of handlers) socket.on(event, handler as (...args: unknown[]) => void)
    if (socket.connected) join()

    return () => {
      socket.emit("board:leave", boardId)
      for (const [event, handler] of handlers) socket.off(event, handler as (...args: unknown[]) => void)
    }
  }, [socket, boardId, fetchBoard, fetchTasks])

  const replaceTask = (updated: Task) => {
    setTasks((prev) => prev.map((task) => (task._id === updated._id ? updated : task)))
    setEditingTask((current) => (current?._id === updated._id ? updated : current))
  }

  const [downloadingReport, setDownloadingReport] = useState(false)
  const downloadTaskReport = async (taskId: string) => {
    setDownloadingReport(true)
    try {
      await reportAPI.task(taskId)
      toast.success("Informe descargado")
    } catch (error: unknown) {
      toast.error(await reportErrorMessage(error, "No se pudo generar el informe"))
    } finally {
      setDownloadingReport(false)
    }
  }

  const closeTaskModal = () => {
    setEditingTask(null)
    setCreateInColumn(null)
  }

  const handleCreateTask = async (taskData: CreateTaskData): Promise<boolean> => {
    if (!boardId) return false
    try {
      const newTask = await taskAPI.create(boardId, taskData)
      setTasks((prev) => (prev.some((item) => item._id === newTask._id) ? prev : [newTask, ...prev]))
      closeTaskModal()
      toast.success("Tarea creada")
      return true
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "No se pudo crear la tarea"))
      return false
    }
  }

  const createTaskFromWhiteboard = async (title: string): Promise<Task | null> => {
    if (!boardId || !board) return null
    const firstColumn = [...board.columns].sort((a, b) => a.order - b.order)[0]
    try {
      const newTask = await taskAPI.create(boardId, { title, description: "", priority: "medium", status: firstColumn?.key })
      setTasks((prev) => (prev.some((item) => item._id === newTask._id) ? prev : [newTask, ...prev]))
      toast.success(`Tarea creada en "${firstColumn?.name ?? "el tablero"}"`)
      return newTask
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "No se pudo crear la tarea"))
      return null
    }
  }

  const createTasksFromProposals = async (drafts: TaskProposal[]): Promise<Task[]> => {
    if (!boardId || !board) return []
    const firstColumn = [...board.columns].sort((a, b) => a.order - b.order)[0]
    const created: Task[] = []
    for (const draft of drafts) {
      created.push(
        await taskAPI.create(boardId, {
          title: draft.title,
          description: draft.description,
          priority: "medium",
          status: firstColumn?.key,
          checklist: draft.checklist.map((label) => ({ label, done: false })),
        }),
      )
    }
    for (const [index, draft] of drafts.entries()) {
      for (const dependency of draft.dependsOn) {
        if (dependency === index || !created[dependency]) continue
        const updated = await taskAPI.addDependency(created[index]._id, created[dependency]._id).catch(() => null)
        if (updated) created[index] = updated
      }
    }
    setTasks((prev) => [...created.filter((task) => !prev.some((item) => item._id === task._id)), ...prev.map((item) => created.find((task) => task._id === item._id) ?? item)])
    return created
  }

  const handleUpdateTask = async (taskData: CreateTaskData): Promise<boolean> => {
    if (!editingTask) return false
    try {
      replaceTask(await taskAPI.update(editingTask._id, taskData as UpdateTaskData))
      closeTaskModal()
      toast.success("Cambios guardados")
      return true
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "No se pudieron guardar los cambios"))
      return false
    }
  }

  const handleTakeTask = async (taskId: string): Promise<void> => {
    try {
      replaceTask(await taskAPI.take(taskId))
      toast.success("Ahora respondes por esta tarea")
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "No se pudo tomar la tarea"))
      void fetchTasks()
    }
  }

  const handleMoveTask = async (taskId: string, newStatus: string): Promise<boolean> => {
    const task = tasks.find((t) => t._id === taskId)
    if (!task || task.status === newStatus) return false

    const targetColumn = board?.columns.find((col) => col.key === newStatus)
    if (board && columnNeedsEvidence(board, targetColumn) && !task.evidence?.length) {
      toast.error(`Para mover a "${targetColumn?.name}", sube primero una evidencia a la tarea`)
      return false
    }

    const previousTasks = tasks
    setTasks((prev) => prev.map((t) => (t._id === taskId ? { ...t, status: newStatus } : t)))
    try {
      replaceTask(await taskAPI.update(taskId, { status: newStatus }))
      return true
    } catch (error: unknown) {
      setTasks(previousTasks)
      toast.error(getApiErrorMessage(error, "No se pudo mover la tarea"))
      return false
    }
  }

  const handleDeleteTask = async (taskId: string): Promise<boolean> => {
    try {
      await taskAPI.delete(taskId)
      setTasks((prev) => prev.filter((task) => task._id !== taskId))
      toast.success("Tarea eliminada")
      return true
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "No se pudo eliminar la tarea"))
      return false
    }
  }

  const handleUploadEvidence = async (taskId: string, file: File, description?: string): Promise<boolean> => {
    try {
      replaceTask(await taskAPI.uploadEvidence(taskId, file, description))
      toast.success("Evidencia subida")
      return true
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "No se pudo subir la evidencia"))
      return false
    }
  }

  const handleToggleTimer = async (taskId: string): Promise<void> => {
    const task = tasks.find((item) => item._id === taskId)
    if (!task) return
    try {
      if (sessionOf(task, userId)) {
        replaceTask(await taskAPI.pause(taskId))
        notifyWorkChanged()
        toast.success("Tiempo registrado")
        return
      }
      const result = await taskAPI.start(taskId)
      replaceTask(result.task)
      notifyWorkChanged()
      if (result.paused.length) void fetchTasks()
      toast.success(result.paused.length ? `En marcha. Pausamos "${result.paused[0].title}".` : hasWorked(task) ? "Trabajo retomado" : "Tarea empezada")
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "No se pudo registrar el trabajo"))
    }
  }

  const handleSendMessage = async (text: string): Promise<boolean> => {
    if (!boardId) return false
    try {
      const message = await boardAPI.postChat(boardId, text)
      setChatMessages((prev) => (prev.some((item) => item._id === message._id) ? prev : [...prev, message]))
      return true
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "No se pudo enviar el mensaje"))
      return false
    }
  }

  const handleUploadBoardFile = async (file: File, description: string): Promise<boolean> => {
    if (!board) return false
    try {
      const uploaded = await boardAPI.uploadFile(board._id, file, description)
      setBoard((prev) => (!prev || prev.files.some((item) => item._id === uploaded._id) ? prev : { ...prev, files: [uploaded, ...(prev.files || [])] }))
      toast.success("Archivo subido")
      return true
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "No se pudo subir el archivo"))
      return false
    }
  }

  const handleCreateColumn = async (name: string, isDoneColumn: boolean): Promise<boolean> => {
    if (!boardId || !board) return false
    try {
      const created = await boardAPI.addColumn(boardId, { name, isDoneColumn })
      setBoard((prev) => (prev ? { ...prev, columns: [...prev.columns, created].sort((a, b) => a.order - b.order) } : prev))
      toast.success(`Columna "${name}" creada`)
      return true
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "No se pudo crear la columna"))
      return false
    }
  }

  const handleMoveColumn = useCallback(
    async (fromIndex: number, direction: "left" | "right") => {
      if (!board || !boardId) return
      const columns = [...board.columns]
      const toIndex = direction === "right" ? fromIndex + 1 : fromIndex - 1
      if (toIndex < 0 || toIndex >= columns.length) return
      const [moved] = columns.splice(fromIndex, 1)
      columns.splice(toIndex, 0, moved)
      setBoard({ ...board, columns })
      try {
        await boardAPI.reorderColumns(boardId, columns.map((c) => c.key))
      } catch {
        toast.error("No se pudo reordenar las columnas")
        void fetchBoard()
      }
    },
    [board, boardId, fetchBoard],
  )

  const handleToggleManager = async (memberId: string, allow: boolean) => {
    if (!boardId) return
    try {
      await boardAPI.updateColumnManagers(boardId, memberId, allow)
      setMembers((prev) => prev.map((m) => (m.id === memberId ? { ...m, canManageColumns: allow } : m)))
      void fetchBoard()
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "No se pudieron actualizar los permisos"))
    }
  }

  const handleToggleObserver = async (memberId: string, observer: boolean) => {
    if (!boardId) return
    try {
      const result = await boardAPI.updateObserver(boardId, memberId, observer)
      if (result.orphanedTasks) toast(`${result.orphanedTasks === 1 ? "Quedó 1 tarea" : `Quedaron ${result.orphanedTasks} tareas`} sin responsable. Filtra por "Sin responsable" para reasignarlas.`, { duration: 7000 })
      setMembers((prev) =>
        prev.map((m) => (m.id === memberId ? { ...m, isObserver: observer, isSupervisor: observer ? false : m.isSupervisor, canManageColumns: observer ? false : m.canManageColumns } : m)),
      )
      if (observer) void fetchTasks()
      toast.success(observer ? "Ahora solo mira el tablero" : "Ahora participa en el tablero")
      void fetchBoard()
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "No se pudo cambiar la participación"))
    }
  }

  const handleToggleSupervisor = async (memberId: string, allow: boolean) => {
    if (!boardId) return
    try {
      await boardAPI.updateSupervisors(boardId, memberId, allow)
      setMembers((prev) => prev.map((m) => (m.id === memberId ? { ...m, isSupervisor: allow, canManageColumns: allow || m.canManageColumns } : m)))
      void fetchBoard()
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "No se pudo actualizar la supervisión"))
    }
  }

  const handleColumnDeleted = (_columnKey: string, updatedColumns?: Board["columns"]) => {
    if (updatedColumns) setBoard((prev) => (prev ? { ...prev, columns: updatedColumns } : prev))
    void fetchTasks()
  }

  const openCreate = useCallback((columnKey?: string) => {
    setEditingTask(null)
    setCreateInColumn(columnKey ?? "")
  }, [])

  const handleRemoveMember = async (memberId: string) => {
    if (!boardId) return
    try {
      const result = await boardAPI.removeMember(boardId, memberId)
      setMembers((prev) => prev.filter((member) => member.id !== memberId))
      void fetchTasks()
      if (result.orphanedTasks) {
        setAssigneeFilter("none")
        toast.success(`Persona quitada. ${result.orphanedTasks === 1 ? "Quedó 1 tarea" : `Quedaron ${result.orphanedTasks} tareas`} sin responsable; te las mostramos para reasignarlas.`, { duration: 7000 })
      } else {
        toast.success("Persona quitada del tablero")
      }
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "No se pudo quitar a la persona"))
      throw error
    }
  }

  const handleLeaveBoard = async () => {
    if (!boardId) return
    try {
      await boardAPI.leave(boardId)
      toast.success("Saliste del tablero")
      navigate("/dashboard")
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "No se pudo salir del tablero"))
      throw error
    }
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement
      if (event.metaKey || event.ctrlKey || event.altKey || target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return
      if (document.querySelector("[role=dialog]")) return
      if ((event.key === "n" || event.key === "N") && canEditTasks) {
        event.preventDefault()
        openCreate()
      } else if (event.key === "/") {
        event.preventDefault()
        searchRef.current?.focus()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [openCreate, canEditTasks])

  const openPanel = (tab: SidePanelTab) => {
    setPanelTab(tab)
    setPanelOpen(true)
  }

  const openTaskId = searchParams.get("tarea")
  useEffect(() => {
    if (!openTaskId || loading) return
    const task = tasks.find((item) => item._id === openTaskId)
    if (task) setEditingTask(task)
    else if (!tasksLoading) toast.error("Esa tarea ya no existe o fue movida a otro tablero")
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.delete("tarea")
        return next
      },
      { replace: true },
    )
  }, [openTaskId, loading, tasks, tasksLoading, setSearchParams])

  if (loading) return <PageLoader label="Cargando tablero" />

  if (error && !board) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16">
        <EmptyState title="No se pudo abrir el tablero" action={<Button onClick={() => navigate("/dashboard")}>Volver a mis tableros</Button>}>
          {error}
        </EmptyState>
      </div>
    )
  }

  if (!board) return null

  const taskModalOpen = Boolean(editingTask) || createInColumn !== null
  const memberList = members.filter((member) => !member.isObserver).map((member) => ({ id: member.id, name: member.name }))

  return (
    <BoardWorkContext.Provider value={{ board, userId, onTake: handleTakeTask }}>
    <div className="flex h-[calc(100dvh-3.5rem)] min-h-0 flex-col lg:h-dvh">
      <header className="border-b border-line bg-surface px-4 pt-4 pb-3 sm:px-6">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <nav aria-label="Ruta" className="text-xs text-muted">
              <Link to="/dashboard" className="hover:text-brand-ink hover:underline">
                Tableros
              </Link>
              <span aria-hidden className="mx-1.5 text-faint">
                /
              </span>
            </nav>
            <div className="mt-0.5 flex items-center gap-2.5">
              <h1 className="truncate text-xl">{board.name}</h1>
              <Badge tone="brand">{TYPE_LABEL[board.boardType]}</Badge>
            </div>
            {board.description && <p className="mt-0.5 max-w-2xl truncate text-xs text-muted">{board.description}</p>}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Segmented
              label="Vista"
              value={viewMode}
              onChange={setViewMode}
              items={[
                { value: "kanban", label: "Tablero", icon: <Columns3 /> },
                { value: "list", label: "Lista", icon: <List /> },
                { value: "calendar", label: "Calendario", icon: <Calendar /> },
                { value: "whiteboard", label: "Pizarra", icon: <PenLine /> },
                { value: "insights", label: "Indicadores", icon: <BarChart3 /> },
              ]}
            />
            {members.length > 0 && (
              <button
                onClick={() => setShowTeam(true)}
                className="inline-flex h-9 items-center gap-2 rounded-md px-2 text-xs text-muted hover:bg-brand-soft hover:text-brand-ink"
                aria-label={`Equipo, ${members.length} ${members.length === 1 ? "persona" : "personas"}`}
              >
                <AvatarStack names={members.map((member) => member.name)} max={3} />
                <span className="hidden sm:inline">Equipo</span>
              </button>
            )}
            {canEditBoard && (
              <IconButton label="Configuración del tablero" onClick={() => setShowSettings(true)}>
                <Settings2 />
              </IconButton>
            )}
            {canManageColumns && (
              <IconButton label="Automatizaciones" onClick={() => setShowAutomations(true)}>
                <Zap />
              </IconButton>
            )}
            {aiEnabled && (
              <Button variant="secondary" size="sm" icon={<Sparkles />} onClick={() => setShowSummary(true)} className="hidden md:inline-flex">
                Resumen
              </Button>
            )}
            {aiEnabled && (
              <IconButton label="Resumen del tablero" onClick={() => setShowSummary(true)} className="md:hidden">
                <Sparkles />
              </IconButton>
            )}
            <IconButton label="Informe de evidencias en PDF" onClick={() => setShowReport(true)}>
              <FileDown />
            </IconButton>
            {board.boardType !== "personal" && (
              <IconButton label="Invitar al tablero" onClick={() => setShowShare(true)}>
                <Share2 />
              </IconButton>
            )}
            <IconButton
              label={panelOpen ? "Ocultar chat y archivos" : "Mostrar chat y archivos"}
              aria-pressed={panelOpen}
              onClick={() => setPanelOpen((open) => !open)}
              className={cn(panelOpen && "bg-brand-soft text-brand-ink")}
            >
              <PanelRight />
            </IconButton>
            {canEditTasks ? (
              <Button icon={<Plus />} onClick={() => openCreate()} title="Atajo: N">
                Nueva tarea
              </Button>
            ) : (
              <Badge tone="neutral">Solo mira</Badge>
            )}
          </div>
        </div>

        <div className={cn("mt-3 flex flex-wrap items-center gap-2", (viewMode === "whiteboard" || viewMode === "insights") && "hidden")}>
          <div className="relative w-full sm:w-64">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-faint" />
            <Input
              ref={searchRef}
              aria-label="Buscar tareas"
              placeholder="Buscar por título o etiqueta  ( / )"
              className="h-8 pl-8 text-xs"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
            />
          </div>
          <Select aria-label="Filtrar por prioridad" className="h-8 w-auto text-xs" value={priorityFilter} onChange={(event) => setPriorityFilter(event.target.value as PriorityFilter)}>
            <option value="all">Cualquier prioridad</option>
            <option value="high">Prioridad alta</option>
            <option value="medium">Prioridad media</option>
            <option value="low">Prioridad baja</option>
          </Select>
          <Select aria-label="Filtrar por responsable" className="h-8 w-auto text-xs" value={assigneeFilter} onChange={(event) => setAssigneeFilter(event.target.value)}>
            <option value="all">Cualquier responsable</option>
            <option value="me">Asignadas a mí</option>
            <option value="none">Sin responsable</option>
            {memberList
              .filter((member) => member.id !== userId)
              .map((member) => (
                <option key={member.id} value={member.id}>
                  {member.name}
                </option>
              ))}
          </Select>
          <Select aria-label="Filtrar por estado" className="h-8 w-auto text-xs" value={stateFilter} onChange={(event) => setStateFilter(event.target.value as StateFilter)}>
            <option value="all">Cualquier estado</option>
            <option value="not-started">Sin empezar</option>
            <option value="blocked">Bloqueadas</option>
            <option value="pending-review">En revisión</option>
            <option value="overdue">Vencidas</option>
            <option value="with-evidence">Con evidencia</option>
            <option value="without-evidence">Sin evidencia</option>
          </Select>
          {hasFilters && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setSearchQuery("")
                setPriorityFilter("all")
                setStateFilter("all")
                setAssigneeFilter("all")
              }}
            >
              Quitar filtros
            </Button>
          )}
          <span className="ml-auto hidden text-xs text-muted tabular-nums sm:inline">
            {hasFilters ? `${filteredTasks.length} de ${tasks.length} tareas` : `${tasks.length} tareas`}
          </span>
        </div>
      </header>

      <div className="relative flex min-h-0 flex-1">
        <div className="min-w-0 flex-1 overflow-hidden">
          {viewMode === "kanban" && (
            <div className="h-full overflow-hidden px-4 pt-4 sm:px-6">
              <KanbanBoard
                columns={board.columns}
                tasks={filteredTasks}
                boardId={board._id}
                onMoveTask={handleMoveTask}
                onEditTask={setEditingTask}
                onDeleteTask={handleDeleteTask}
                onUploadEvidence={handleUploadEvidence}
                onToggleTimer={handleToggleTimer}
                onMoveColumn={handleMoveColumn}
                canManageColumns={canManageColumns}
                onColumnDeleted={handleColumnDeleted}
                onCreateTask={openCreate}
                onCreateColumn={handleCreateColumn}
                memberNames={memberNames}
                loading={tasksLoading}
                blockedCounts={blockedCounts}
                readOnly={!canEditTasks}
              />
            </div>
          )}
          {viewMode === "list" && (
            <div className="h-full overflow-auto">
              <BoardListView tasks={filteredTasks} columns={board.columns} onEditTask={setEditingTask} members={memberList} />
            </div>
          )}
          {viewMode === "calendar" && (
            <div className="h-full overflow-auto">
              <BoardCalendarView tasks={filteredTasks} onEditTask={setEditingTask} />
            </div>
          )}
          {viewMode === "insights" && (
            <div className="h-full overflow-auto">
              <BoardInsightsView
                boardId={board._id}
                version={tasks}
                onOpenTask={(taskId) => {
                  const task = tasks.find((item) => item._id === taskId)
                  if (task) setEditingTask(task)
                }}
              />
            </div>
          )}
          {viewMode === "whiteboard" && (
            <Whiteboard
              boardId={board._id}
              boardName={board.name}
              memberNames={memberNames}
              tasks={tasks}
              columns={board.columns}
              onOpenTask={setEditingTask}
              onCreateTask={canEditTasks ? createTaskFromWhiteboard : undefined}
              onCreateTasks={canEditTasks && aiEnabled ? createTasksFromProposals : undefined}
            />
          )}
        </div>

        {panelOpen && (
          <>
            <div className="fixed inset-0 z-30 bg-overlay xl:hidden" onClick={() => setPanelOpen(false)} aria-hidden />
            <aside className="fixed inset-y-0 right-0 z-40 w-[min(22rem,100vw)] border-l border-line shadow-pop xl:relative xl:z-auto xl:w-80 xl:shadow-none">
              <BoardSidePanel
                board={board}
                tab={panelTab}
                onTabChange={openPanel}
                onClose={() => setPanelOpen(false)}
                currentUserId={userId}
                chatMessages={chatMessages}
                chatLoading={chatLoading}
                onSendMessage={handleSendMessage}
                activities={activities}
                activityLoading={activityLoading}
                canUploadFiles={canUploadBoardFiles}
                onUploadFile={handleUploadBoardFile}
              />
            </aside>
          </>
        )}
      </div>

      <Modal
        open={taskModalOpen}
        onClose={closeTaskModal}
        title={editingTask ? (canEditTasks ? "Editar tarea" : "Ver tarea") : "Nueva tarea"}
        size="lg"
        footer={
          canEditTasks ? (
            <>
              {editingTask && (
                <Button variant="ghost" icon={<FileDown />} onClick={() => void downloadTaskReport(editingTask._id)} loading={downloadingReport} className="mr-auto">
                  Informe PDF
                </Button>
              )}
              <Button variant="secondary" onClick={closeTaskModal} disabled={savingTask}>
                Cancelar
              </Button>
              <Button type="submit" form="task-form" loading={savingTask}>
                {editingTask ? "Guardar cambios" : "Crear tarea"}
              </Button>
            </>
          ) : (
            <>
              {editingTask && (
                <Button variant="ghost" icon={<FileDown />} onClick={() => void downloadTaskReport(editingTask._id)} loading={downloadingReport} className="mr-auto">
                  Informe PDF
                </Button>
              )}
              <Button variant="secondary" onClick={closeTaskModal}>
                Cerrar
              </Button>
            </>
          )
        }
      >
        {!canEditTasks && (
          <p className="mb-4 rounded-md bg-sunken px-3 py-2 text-xs text-muted">Solo miras este tablero: puedes ver la tarea y comentar, pero no cambiarla.</p>
        )}
        {editingTask && (
          <TaskWorkPanel
            task={editingTask}
            board={board}
            members={members.map((member) => ({ id: member.id, name: member.name }))}
            userId={userId}
            canEdit={canEditTasks}
            canReview={canReview}
            waitingOn={blockedCounts[editingTask._id] ?? 0}
            onTaskUpdated={replaceTask}
          />
        )}
        {editingTask && (editingTask.evidence?.length > 0 || editingTask.reviewStatus === "pending") && (
          <EvidenceCheckPanel taskId={editingTask._id} version={editingTask.updatedAt} />
        )}
        {editingTask && <ClientReviewSection task={editingTask} canSend={canReview} onTaskUpdated={replaceTask} />}
        <TaskForm
          formId="task-form"
          task={editingTask}
          columns={board.columns}
          members={memberList}
          load={openLoad}
          initialStatus={createInColumn || undefined}
          onSubmit={editingTask ? handleUpdateTask : handleCreateTask}
          onSubmittingChange={setSavingTask}
          readOnly={!canEditTasks}
        />
        {editingTask && (
          <TaskDependencies task={editingTask} tasks={tasks} columns={board.columns} canEdit={canEditTasks} onTaskUpdated={replaceTask} />
        )}
        {editingTask && (
          <TaskComments
            task={editingTask}
            memberNames={memberNames}
            currentUserId={userId}
            canModerate={canModerateComments}
            onTaskUpdated={replaceTask}
          />
        )}
      </Modal>

      <BoardTeamModal
        open={showTeam}
        onClose={() => setShowTeam(false)}
        members={members}
        ownerId={ownerId}
        currentUserId={userId}
        canEdit={canEditMemberPermissions}
        onToggleSupervisor={handleToggleSupervisor}
        onToggleManager={handleToggleManager}
        onToggleObserver={handleToggleObserver}
        onRemove={handleRemoveMember}
        onLeave={handleLeaveBoard}
      />

      <BoardSettingsModal
        open={showSettings}
        onClose={() => setShowSettings(false)}
        board={board}
        onSaved={(updated) =>
          setBoard((prev) => (prev ? { ...prev, name: updated.name, description: updated.description, requireApprovalToClose: updated.requireApprovalToClose } : prev))
        }
      />

      <Modal open={showAutomations} onClose={() => setShowAutomations(false)} title="Automatizaciones" description="Reglas que se ejecutan solas cuando pasa algo en el tablero." size="lg">
        <BoardAutomationsPanel boardId={board._id} isOwner={isOwner} columns={board.columns.map((c) => ({ key: c.key, name: c.name }))} />
      </Modal>

      <ShareBoardModal
        open={showShare}
        boardId={board._id}
        boardName={board.name}
        canAdd={canEditBoard && Boolean(board.workspaceId)}
        onAdded={() => void fetchBoard()}
        onClose={() => setShowShare(false)}
      />
      <BoardReportModal open={showReport} boardId={board._id} onClose={() => setShowReport(false)} />
      {aiEnabled && (
        <BoardSummaryModal
          open={showSummary}
          onClose={() => setShowSummary(false)}
          boardId={board._id}
          tasks={tasks}
          onOpenTask={(task) => {
            setShowSummary(false)
            setEditingTask(task)
          }}
        />
      )}
    </div>
    </BoardWorkContext.Provider>
  )
}
