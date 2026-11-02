import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import type React from "react"
import toast from "react-hot-toast"
import { Download, Eye, Keyboard, Maximize, Minus, Plus, Trash2 } from "lucide-react"
import { boardAPI } from "../../services/boardAPI"
import { getFileUrl } from "../../services/authAPI"
import { useSocket } from "../../contexts/SocketContext"
import { useAuth } from "../../contexts/AuthContext"
import type { BoardColumn, WhiteboardItem } from "../../types/Board"
import type { Task } from "../../types/Task"
import type { TaskProposal } from "../../services/aiAPI"
import { getApiErrorMessage } from "../../utils/httpError"
import { Avatar, Button, ConfirmDialog, FormError, IconButton, Input, Modal, Spinner, cn } from "../ui"
import { AiTasksModal } from "./AiTasksModal"
import { ContextBar, type StylePatch } from "./ContextBar"
import { exportWhiteboardPng } from "./exportPng"
import {
  CONNECTABLE,
  boxFromPoints,
  boxesTouch,
  hasText,
  isLine,
  isResizable,
  itemBox,
  lineEnds,
  lineFromEnds,
  newId,
  pathFromAbsolute,
  round,
  smoothPath,
  unionBox,
  type Box,
  type Point,
} from "./geometry"
import { ItemView, type TaskCardInfo } from "./ItemView"
import { STICKIES, STROKES, personColor } from "./palette"
import { Toolbar, type Tool, type ToolStyle } from "./Toolbar"

type Change = { id: string; patch: Partial<WhiteboardItem> }
type Op =
  | { kind: "add"; items: WhiteboardItem[] }
  | { kind: "delete"; ids: string[] }
  | { kind: "update"; changes: Change[] }
  | { kind: "batch"; ops: Op[] }
type HistoryEntry = { op: Op; inverse: Op }
type View = { x: number; y: number; zoom: number }

type Draft =
  | { kind: "path"; color: string; width: number; points: number[] }
  | { kind: "marquee"; box: Box }
  | { kind: "shape"; type: "rect" | "ellipse" | "diamond"; box: Box }
  | { kind: "line"; type: "line" | "arrow"; a: Point; b: Point; target?: string }
  | { kind: "attach"; target?: string }

type Gesture =
  | { kind: "pan"; sx: number; sy: number; view: View }
  | { kind: "pinch"; dist: number; mid: Point; view: View }
  | { kind: "marquee"; start: Point; base: string[] }
  | { kind: "move"; start: Point; originals: WhiteboardItem[]; before: WhiteboardItem[]; moved: boolean }
  | { kind: "resize"; original: WhiteboardItem; corner: string; start: Point }
  | { kind: "endpoint"; original: WhiteboardItem; which: "start" | "end"; fixed: Point }
  | { kind: "draw"; id: string; color: string; width: number; points: number[]; sent: number }
  | { kind: "erase"; erased: WhiteboardItem[] }
  | { kind: "create"; type: "rect" | "ellipse" | "diamond" | "line" | "arrow"; start: Point; startId?: string }

type Cursor = { name: string; x: number; y: number; seen: number }
type RemoteSelection = { name: string; ids: string[]; editing: boolean }

interface Props {
  boardId: string
  boardName: string
  memberNames: Record<string, string>
  tasks: Task[]
  columns: BoardColumn[]
  onOpenTask: (task: Task) => void
  onCreateTask?: (title: string) => Promise<Task | null>
  onCreateTasks?: (drafts: TaskProposal[]) => Promise<Task[]>
}

const MIN_ZOOM = 0.1
const MAX_ZOOM = 4
const HISTORY_LIMIT = 100
const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"]
const clampZoom = (zoom: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom))
const TOOL_KEYS: Record<string, Tool> = { v: "select", h: "hand", p: "pen", e: "eraser", n: "sticky", t: "text", r: "rect", o: "ellipse", d: "diamond", l: "line", a: "arrow" }

const SHORTCUTS: Array<[string, string]> = [
  ["V · H", "Seleccionar · mover la vista"],
  ["N · T", "Nota adhesiva · texto"],
  ["R · O · D", "Rectángulo · elipse · rombo"],
  ["A · L", "Flecha · línea"],
  ["P · E", "Lápiz · borrador"],
  ["I · K", "Imagen · tarea del tablero"],
  ["Doble clic", "Escribir en una nota o forma"],
  ["Espacio + arrastrar", "Mover la vista"],
  ["Ctrl + rueda", "Acercar o alejar"],
  ["Shift + 1", "Ver todo"],
  ["Ctrl+Z · Ctrl+Shift+Z", "Deshacer · rehacer"],
  ["Ctrl+C · Ctrl+V · Ctrl+D", "Copiar · pegar · duplicar"],
  ["Supr", "Eliminar la selección"],
  ["Flechas", "Mover la selección (Shift: de a 10)"],
]

const previousOf = (item: WhiteboardItem, patch: Partial<WhiteboardItem>): Partial<WhiteboardItem> =>
  Object.fromEntries(
    Object.keys(patch).map((key) => {
      const value = item[key as keyof WhiteboardItem]
      return [key, value === undefined && (key === "startId" || key === "endId") ? null : value]
    }),
  )

const geometryOf = (item: WhiteboardItem): Partial<WhiteboardItem> => {
  const out: Partial<WhiteboardItem> = { x: item.x, y: item.y, w: item.w, h: item.h }
  if (item.points) out.points = item.points
  if (isLine(item)) {
    out.startId = item.startId ?? null
    out.endId = item.endId ?? null
  }
  return out
}

export const Whiteboard = ({ boardId, boardName, memberNames, tasks, columns, onOpenTask, onCreateTask, onCreateTasks }: Props) => {
  const socket = useSocket()
  const { state: auth } = useAuth()
  const myId = auth.user?.id ?? ""

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [access, setAccess] = useState({ canDraw: false, canClear: false })
  const [maxItems, setMaxItems] = useState(2000)

  const [items, setItems] = useState<WhiteboardItem[]>([])
  const itemsRef = useRef<WhiteboardItem[]>([])
  const [view, setViewState] = useState<View>({ x: -120, y: -80, zoom: 1 })
  const viewRef = useRef(view)
  const [size, setSize] = useState({ width: 0, height: 0 })

  const [tool, setTool] = useState<Tool>("select")
  const [lastShape, setLastShape] = useState<Tool>("rect")
  const [lastLine, setLastLine] = useState<Tool>("arrow")
  const [style, setStyle] = useState<ToolStyle>({ stroke: STROKES[0].value, pen: STROKES[1].value, fill: "transparent", strokeWidth: 4, penWidth: 4, sticky: STICKIES[0].value, fontSize: 20 })
  const [selected, setSelectedState] = useState<string[]>([])
  const selectedRef = useRef<string[]>([])
  const [editingId, setEditingId] = useState<string | null>(null)
  const editingRef = useRef<{ id: string; text: string; h: number; pending: boolean } | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [busy, setBusy] = useState(false)

  const [livePaths, setLivePaths] = useState<Record<string, { color: string; width: number; points: number[] }>>({})
  const [cursors, setCursors] = useState<Record<string, Cursor>>({})
  const [remoteSel, setRemoteSel] = useState<Record<string, RemoteSelection>>({})
  const [present, setPresent] = useState<Record<string, string>>({})

  const [canUndo, setCanUndo] = useState(false)
  const [canRedo, setCanRedo] = useState(false)
  const undoStack = useRef<HistoryEntry[]>([])
  const redoStack = useRef<HistoryEntry[]>([])

  const [confirmClear, setConfirmClear] = useState(false)
  const [showHelp, setShowHelp] = useState(false)
  const [taskPicker, setTaskPicker] = useState(false)
  const [aiOpen, setAiOpen] = useState(false)
  const [taskQuery, setTaskQuery] = useState("")
  const [spaceHeld, setSpaceHeld] = useState(false)

  const containerRef = useRef<HTMLDivElement | null>(null)
  const fileRef = useRef<HTMLInputElement | null>(null)
  const gesture = useRef<Gesture | null>(null)
  const pointers = useRef(new Map<number, Point>())
  const lastPointer = useRef<Point | null>(null)
  const lastCursorSent = useRef(0)
  const lastPreview = useRef(0)
  const clipboard = useRef<{ items: WhiteboardItem[]; pastes: number } | null>(null)
  const fitted = useRef(false)

  const byId = useMemo(() => new Map(items.map((item) => [item.id, item])), [items])

  const taskInfo = useMemo(() => {
    const columnByKey = new Map(columns.map((column) => [column.key, column]))
    return new Map<string, TaskCardInfo>(
      tasks.map((task) => {
        const column = columnByKey.get(task.status)
        const review = task.reviewStatus === "pending" || task.reviewStatus === "approved" || task.reviewStatus === "rejected" ? task.reviewStatus : undefined
        return [
          task._id,
          {
            title: task.title,
            column: column?.name ?? task.status,
            columnColor: column?.color,
            assignees: (task.assignees || []).map((id) => memberNames[id]).filter(Boolean),
            review,
            done: Boolean(column?.isDoneColumn),
          },
        ]
      }),
    )
  }, [tasks, columns, memberNames])

  const setView = useCallback((next: View | ((prev: View) => View)) => {
    viewRef.current = typeof next === "function" ? next(viewRef.current) : next
    setViewState(viewRef.current)
  }, [])

  const setSelected = useCallback((ids: string[]) => {
    selectedRef.current = ids
    setSelectedState(ids)
  }, [])

  const commit = useCallback((fn: (prev: WhiteboardItem[]) => WhiteboardItem[]) => {
    itemsRef.current = fn(itemsRef.current)
    setItems(itemsRef.current)
  }, [])

  const applyAdd = useCallback(
    (list: WhiteboardItem[]) =>
      commit((prev) => {
        const ids = new Set(list.map((item) => item.id))
        return [...prev.filter((item) => !ids.has(item.id)), ...list]
      }),
    [commit],
  )
  const applyDelete = useCallback(
    (ids: string[]) => {
      const set = new Set(ids)
      commit((prev) => prev.filter((item) => !set.has(item.id)))
      if (selectedRef.current.some((id) => set.has(id))) setSelected(selectedRef.current.filter((id) => !set.has(id)))
    },
    [commit, setSelected],
  )
  const applyUpdate = useCallback(
    (changes: Change[]) => {
      const patches = new Map<string, Partial<WhiteboardItem>>()
      for (const { id, patch } of changes) patches.set(id, { ...patches.get(id), ...patch })
      commit((prev) => prev.map((item) => (patches.has(item.id) ? { ...item, ...patches.get(item.id) } : item)))
    },
    [commit],
  )

  const load = useCallback(async () => {
    try {
      const data = await boardAPI.getWhiteboard(boardId)
      itemsRef.current = data.items
      setItems(data.items)
      setAccess({ canDraw: data.canDraw, canClear: data.canClear })
      setMaxItems(data.maxItems)
      setLivePaths({})
      setError(null)
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, "No se pudo cargar la pizarra"))
    } finally {
      setLoading(false)
    }
  }, [boardId])

  useEffect(() => {
    void load()
  }, [load])

  const emit = useCallback(
    (event: string, payload: Record<string, unknown>) => {
      if (!socket) return
      socket.emit(event, { boardId, ...payload }, (result?: { ok: boolean; error?: string }) => {
        if (result && !result.ok) {
          toast.error(result.error ?? "No se pudo guardar el cambio en la pizarra")
          void load()
        }
      })
    },
    [socket, boardId, load],
  )

  const run = useCallback(
    (op: Op) => {
      if (op.kind === "batch") return op.ops.forEach(run)
      if (op.kind === "add") {
        applyAdd(op.items)
        emit("wb:add", { items: op.items })
      } else if (op.kind === "delete") {
        applyDelete(op.ids)
        emit("wb:delete", { ids: op.ids })
      } else if (op.changes.length) {
        applyUpdate(op.changes)
        emit("wb:update", { changes: op.changes })
      }
    },
    [applyAdd, applyDelete, applyUpdate, emit],
  )

  const inverseOf = useCallback((op: Op): Op => {
    const current = new Map(itemsRef.current.map((item) => [item.id, item]))
    if (op.kind === "add") return { kind: "delete", ids: op.items.map((item) => item.id) }
    if (op.kind === "delete") return { kind: "add", items: itemsRef.current.filter((item) => op.ids.includes(item.id)) }
    if (op.kind === "update")
      return { kind: "update", changes: op.changes.filter(({ id }) => current.has(id)).map(({ id, patch }) => ({ id, patch: previousOf(current.get(id)!, patch) })) }
    return { kind: "batch", ops: [] }
  }, [])

  const record = useCallback((op: Op, inverse: Op) => {
    undoStack.current = [...undoStack.current, { op, inverse }].slice(-HISTORY_LIMIT)
    redoStack.current = []
    setCanUndo(true)
    setCanRedo(false)
  }, [])

  const perform = useCallback(
    (op: Op, inverse?: Op) => {
      const undo =
        inverse ??
        (op.kind === "batch"
          ? (() => {
              const inverses: Op[] = []
              for (const step of op.ops) {
                inverses.unshift(inverseOf(step))
                run(step)
              }
              return { kind: "batch", ops: inverses } as Op
            })()
          : inverseOf(op))
      if (op.kind !== "batch" || inverse) run(op)
      record(op, undo)
    },
    [inverseOf, record, run],
  )

  const undo = useCallback(() => {
    const entry = undoStack.current.pop()
    if (!entry) return
    run(entry.inverse)
    redoStack.current.push(entry)
    setCanUndo(undoStack.current.length > 0)
    setCanRedo(true)
  }, [run])

  const redo = useCallback(() => {
    const entry = redoStack.current.pop()
    if (!entry) return
    run(entry.op)
    undoStack.current.push(entry)
    setCanUndo(true)
    setCanRedo(redoStack.current.length > 0)
  }, [run])

  const preview = useCallback(
    (changes: Change[], force = false) => {
      const now = Date.now()
      if (!socket || (!force && now - lastPreview.current < 40)) return
      lastPreview.current = now
      socket.volatile.emit("wb:preview", { boardId, changes })
    },
    [socket, boardId],
  )

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => setSize({ width: entry.contentRect.width, height: entry.contentRect.height }))
    observer.observe(el)
    return () => observer.disconnect()
  }, [loading, error])

  const fitTo = useCallback(
    (box: Box | null, maxZoom = 1) => {
      const { width, height } = containerRef.current?.getBoundingClientRect() ?? { width: 0, height: 0 }
      if (!width || !height) return
      if (!box) {
        setView({ x: -width / 2, y: -height / 2, zoom: 1 })
        return
      }
      const pad = 80
      const zoom = clampZoom(Math.min((width - pad * 2) / Math.max(box.w, 1), (height - pad * 2) / Math.max(box.h, 1), maxZoom))
      setView({ x: box.x + box.w / 2 - width / 2 / zoom, y: box.y + box.h / 2 - height / 2 / zoom, zoom })
    },
    [setView],
  )

  const fitAll = useCallback(() => {
    const list = itemsRef.current
    const map = new Map(list.map((item) => [item.id, item]))
    fitTo(unionBox(list.map((item) => itemBox(item, map))))
  }, [fitTo])

  useEffect(() => {
    if (loading || fitted.current || !size.width) return
    fitted.current = true
    fitAll()
  }, [loading, size.width, fitAll])

  const zoomAt = useCallback(
    (factor: number, screen?: Point) => {
      setView((prev) => {
        const zoom = clampZoom(prev.zoom * factor)
        const s = screen ?? { x: size.width / 2, y: size.height / 2 }
        const wx = prev.x + s.x / prev.zoom
        const wy = prev.y + s.y / prev.zoom
        return { x: wx - s.x / zoom, y: wy - s.y / zoom, zoom }
      })
    },
    [setView, size],
  )

  const toWorld = useCallback((clientX: number, clientY: number): Point => {
    const rect = containerRef.current!.getBoundingClientRect()
    const v = viewRef.current
    return { x: round((clientX - rect.left) / v.zoom + v.x), y: round((clientY - rect.top) / v.zoom + v.y) }
  }, [])

  const viewCenter = useCallback((): Point => {
    const v = viewRef.current
    return { x: v.x + size.width / 2 / v.zoom, y: v.y + size.height / 2 / v.zoom }
  }, [size])

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      const rect = el.getBoundingClientRect()
      if (event.ctrlKey || event.metaKey) {
        zoomAt(Math.exp(-event.deltaY * 0.01), { x: event.clientX - rect.left, y: event.clientY - rect.top })
      } else {
        const dx = event.shiftKey && !event.deltaX ? event.deltaY : event.deltaX
        const dy = event.shiftKey && !event.deltaX ? 0 : event.deltaY
        setView((prev) => ({ ...prev, x: prev.x + dx / prev.zoom, y: prev.y + dy / prev.zoom }))
      }
    }
    el.addEventListener("wheel", onWheel, { passive: false })
    return () => el.removeEventListener("wheel", onWheel)
  }, [zoomAt, setView, loading, error])

  useEffect(() => {
    if (!socket) return
    const onAdd = ({ items: added }: { items: WhiteboardItem[] }) => {
      applyAdd(added)
      setLivePaths((prev) => {
        if (!added.some((item) => prev[item.id])) return prev
        const next = { ...prev }
        for (const item of added) delete next[item.id]
        return next
      })
    }
    const onUpdate = ({ changes }: { changes: Change[] }) => applyUpdate(changes)
    const onDelete = ({ ids }: { ids: string[] }) => applyDelete(ids)
    const onReorder = ({ ids, place }: { ids: string[]; place: "front" | "back" }) => {
      const set = new Set(ids)
      commit((prev) => {
        const moving = prev.filter((item) => set.has(item.id))
        const rest = prev.filter((item) => !set.has(item.id))
        return place === "front" ? [...rest, ...moving] : [...moving, ...rest]
      })
    }
    const onClear = () => {
      itemsRef.current = []
      setItems([])
      setSelected([])
      setLivePaths({})
      undoStack.current = []
      redoStack.current = []
      setCanUndo(false)
      setCanRedo(false)
    }
    const onDraw = (chunk: { id: string; color: string; width: number; points: number[] }) =>
      setLivePaths((prev) => ({
        ...prev,
        [chunk.id]: prev[chunk.id] ? { ...prev[chunk.id], points: [...prev[chunk.id].points, ...chunk.points] } : { color: chunk.color, width: chunk.width, points: chunk.points },
      }))
    const onCursor = (cursor: { user: string; name: string; x: number; y: number }) =>
      setCursors((prev) => ({ ...prev, [cursor.user]: { name: cursor.name, x: cursor.x, y: cursor.y, seen: Date.now() } }))
    const onSelect = (selection: { user: string; name: string; ids: string[]; editing: boolean }) =>
      setRemoteSel((prev) => ({ ...prev, [selection.user]: { name: selection.name, ids: selection.ids, editing: selection.editing } }))
    const forget = (user: string) => {
      const drop = <T,>(prev: Record<string, T>) => {
        if (!(user in prev)) return prev
        const next = { ...prev }
        delete next[user]
        return next
      }
      setCursors(drop)
      setRemoteSel(drop)
      setPresent(drop)
    }
    const onPresence = ({ user, name, here }: { user: string; name: string; here: boolean }) => {
      if (here) setPresent((prev) => ({ ...prev, [user]: name }))
      else forget(user)
    }
    const reload = () => void load()

    const handlers: Array<[string, (...args: never[]) => void]> = [
      ["wb:add", onAdd],
      ["wb:update", onUpdate],
      ["wb:preview", onUpdate],
      ["wb:delete", onDelete],
      ["wb:reorder", onReorder],
      ["wb:clear", onClear],
      ["wb:draw", onDraw],
      ["wb:cursor", onCursor],
      ["wb:select", onSelect],
      ["wb:presence", onPresence],
      ["connect", reload],
      ["board:updated", reload],
      ["board:supervisors:updated", reload],
    ]
    for (const [event, handler] of handlers) socket.on(event, handler as (...args: unknown[]) => void)
    return () => {
      for (const [event, handler] of handlers) socket.off(event, handler as (...args: unknown[]) => void)
    }
  }, [socket, applyAdd, applyUpdate, applyDelete, commit, setSelected, load])

  useEffect(() => {
    if (!socket || loading) return
    let cancelled = false
    let attempts = 0
    const join = () => {
      socket.timeout(1500).emit("wb:join", { boardId }, (err: unknown, people?: Array<{ user: string; name: string }>) => {
        if (cancelled) return
        if (err || !people) {
          if (++attempts < 6) join()
          return
        }
        setPresent(Object.fromEntries(people.filter((person) => person.user !== myId).map((person) => [person.user, person.name])))
      })
    }
    const rejoin = () => {
      attempts = 0
      join()
    }
    join()
    socket.on("connect", rejoin)
    return () => {
      cancelled = true
      socket.off("connect", rejoin)
      socket.emit("wb:leave", { boardId })
    }
  }, [socket, boardId, loading, myId])

  useEffect(() => {
    socket?.emit("wb:select", { boardId, ids: selected, editing: Boolean(editingId) })
  }, [socket, boardId, selected, editingId])

  useEffect(() => {
    const id = window.setInterval(() => {
      setCursors((prev) => {
        const now = Date.now()
        const entries = Object.entries(prev).filter(([, cursor]) => now - cursor.seen < 8000)
        return entries.length === Object.keys(prev).length ? prev : Object.fromEntries(entries)
      })
    }, 2000)
    return () => window.clearInterval(id)
  }, [])

  const lockedBy = useMemo(() => {
    const map = new Map<string, string>()
    for (const [user, selection] of Object.entries(remoteSel)) {
      if (user !== myId && selection.editing) for (const id of selection.ids) map.set(id, selection.name)
    }
    return map
  }, [remoteSel, myId])

  const selectedItems = useMemo(() => {
    const set = new Set(selected)
    return items.filter((item) => set.has(item.id))
  }, [items, selected])

  const detachFrom = useCallback((ids: Set<string>): Change[] => {
    const map = new Map(itemsRef.current.map((item) => [item.id, item]))
    return itemsRef.current
      .filter((item) => isLine(item) && !ids.has(item.id) && ((item.startId && ids.has(item.startId)) || (item.endId && ids.has(item.endId))))
      .map((line) => {
        const [a, b] = lineEnds(line, map)
        return {
          id: line.id,
          patch: { ...lineFromEnds(a, b), startId: line.startId && !ids.has(line.startId) ? line.startId : null, endId: line.endId && !ids.has(line.endId) ? line.endId : null },
        }
      })
  }, [])

  const deleteItems = useCallback(
    (ids: string[]) => {
      if (!ids.length) return
      const set = new Set(ids)
      const detach = detachFrom(set)
      perform(detach.length ? { kind: "batch", ops: [{ kind: "update", changes: detach }, { kind: "delete", ids }] } : { kind: "delete", ids })
      setSelected([])
    },
    [detachFrom, perform, setSelected],
  )

  const cloneItems = useCallback((source: WhiteboardItem[], offset: number) => {
    const ids = new Map(source.map((item) => [item.id, newId()]))
    return source.map((item) => {
      const copy: WhiteboardItem = { ...item, id: ids.get(item.id)!, x: round(item.x + offset), y: round(item.y + offset), user: myId }
      if (isLine(item)) {
        copy.startId = item.startId ? (ids.get(item.startId) ?? null) : null
        copy.endId = item.endId ? (ids.get(item.endId) ?? null) : null
      }
      return copy
    })
  }, [myId])

  const addItems = useCallback(
    (list: WhiteboardItem[], select = true) => {
      if (!list.length) return
      if (itemsRef.current.length + list.length > maxItems) {
        toast.error("La pizarra está llena. Borra elementos que ya no uses para seguir agregando.")
        return
      }
      perform({ kind: "add", items: list })
      if (select) setSelected(list.map((item) => item.id))
    },
    [maxItems, perform, setSelected],
  )

  const duplicate = useCallback(() => addItems(cloneItems(selectedItems, 24)), [addItems, cloneItems, selectedItems])

  const copySelection = useCallback(() => {
    if (selectedItems.length) clipboard.current = { items: selectedItems.map((item) => ({ ...item })), pastes: 0 }
  }, [selectedItems])

  const pasteClipboard = useCallback(() => {
    const clip = clipboard.current
    if (!clip) return false
    clip.pastes += 1
    addItems(cloneItems(clip.items, 24 * clip.pastes))
    return true
  }, [addItems, cloneItems])

  const reorder = useCallback(
    (place: "front" | "back") => {
      const ids = selectedRef.current
      if (!ids.length) return
      const set = new Set(ids)
      commit((prev) => {
        const moving = prev.filter((item) => set.has(item.id))
        const rest = prev.filter((item) => !set.has(item.id))
        return place === "front" ? [...rest, ...moving] : [...moving, ...rest]
      })
      emit("wb:reorder", { ids, place })
    },
    [commit, emit],
  )

  const restyle = useCallback(
    (patch: StylePatch) => {
      const changes: Change[] = []
      for (const item of selectedItems) {
        const next: Partial<WhiteboardItem> = {}
        if (patch.stroke && ["path", "line", "arrow", "rect", "ellipse", "diamond", "text"].includes(item.type)) next.stroke = patch.stroke
        if (patch.fill && ["rect", "ellipse", "diamond", "sticky"].includes(item.type)) next.fill = patch.fill
        if (patch.strokeWidth && ["path", "line", "arrow", "rect", "ellipse", "diamond"].includes(item.type)) next.strokeWidth = patch.strokeWidth
        if (patch.fontSize && ["text", "sticky", "rect", "ellipse", "diamond"].includes(item.type)) next.fontSize = patch.fontSize
        if (Object.keys(next).length) changes.push({ id: item.id, patch: next })
      }
      if (changes.length) perform({ kind: "update", changes })
      setStyle((prev) => ({
        ...prev,
        ...(patch.stroke ? { stroke: patch.stroke } : {}),
        ...(patch.fill && !selectedItems.every((item) => item.type === "sticky") ? { fill: patch.fill } : {}),
        ...(patch.fill && selectedItems.every((item) => item.type === "sticky") ? { sticky: patch.fill } : {}),
        ...(patch.strokeWidth ? { strokeWidth: patch.strokeWidth } : {}),
        ...(patch.fontSize ? { fontSize: patch.fontSize } : {}),
      }))
    },
    [perform, selectedItems],
  )

  const startEditing = useCallback(
    (item: WhiteboardItem, pending = false) => {
      const owner = lockedBy.get(item.id)
      if (owner) {
        toast(`${owner} está escribiendo aquí`)
        return
      }
      editingRef.current = { id: item.id, text: item.text ?? "", h: item.h, pending }
      setSelected([item.id])
      setEditingId(item.id)
    },
    [lockedBy, setSelected],
  )

  const onText = useCallback(
    (id: string, text: string, height?: number) => {
      const patch: Partial<WhiteboardItem> = { text }
      if (height) patch.h = round(height)
      applyUpdate([{ id, patch }])
      if (!editingRef.current?.pending) preview([{ id, patch }])
    },
    [applyUpdate, preview],
  )

  const onTextDone = useCallback(() => {
    const session = editingRef.current
    if (!session) return
    editingRef.current = null
    setEditingId(null)
    const item = itemsRef.current.find((entry) => entry.id === session.id)
    if (!item) return
    if (session.pending) {
      if ((item.text ?? "").trim()) perform({ kind: "add", items: [item] })
      else applyDelete([item.id])
      return
    }
    if ((item.text ?? "") === session.text && item.h === session.h) return
    const patch: Partial<WhiteboardItem> = { text: item.text ?? "" }
    if (item.h !== session.h) patch.h = item.h
    perform({ kind: "update", changes: [{ id: item.id, patch }] }, { kind: "update", changes: [{ id: item.id, patch: { text: session.text, ...(item.h !== session.h ? { h: session.h } : {}) } }] })
  }, [applyDelete, perform])

  const uploadImages = useCallback(
    async (files: File[], at?: Point) => {
      const images = files.filter((file) => IMAGE_TYPES.includes(file.type))
      if (!images.length) {
        if (files.length) toast.error("Solo se pueden subir imágenes PNG, JPG, WEBP o GIF")
        return
      }
      const origin = at ?? viewCenter()
      for (const [index, file] of images.entries()) {
        if (file.size > 5 * 1024 * 1024) {
          toast.error(`"${file.name}" pesa más de 5 MB`)
          continue
        }
        const loadingToast = toast.loading("Subiendo imagen…")
        try {
          const { url, size: bytes } = await boardAPI.uploadWhiteboardImage(boardId, file)
          const natural = await new Promise<{ w: number; h: number }>((resolve) => {
            const img = new Image()
            img.onload = () => resolve({ w: img.naturalWidth || 400, h: img.naturalHeight || 300 })
            img.onerror = () => resolve({ w: 400, h: 300 })
            img.src = getFileUrl(url)
          })
          const limit = 520 / viewRef.current.zoom
          const scale = Math.min(1, limit / Math.max(natural.w, natural.h))
          const w = round(natural.w * scale)
          const h = round(natural.h * scale)
          addItems([{ id: newId(), type: "image", user: myId, x: round(origin.x - w / 2 + index * 32), y: round(origin.y - h / 2 + index * 32), w, h, src: url, size: bytes }])
          toast.success("Imagen agregada", { id: loadingToast })
        } catch (err: unknown) {
          toast.error(getApiErrorMessage(err, "No se pudo subir la imagen"), { id: loadingToast })
        }
      }
    },
    [addItems, boardId, myId, viewCenter],
  )

  const addTaskCard = (task: Task) => {
    const at = viewCenter()
    addItems([{ id: newId(), type: "task", user: myId, taskId: task._id, x: round(at.x - 130), y: round(at.y - 60), w: 260, h: 120 }])
    setTaskPicker(false)
    setTaskQuery("")
    setTool("select")
  }

  const stickyToTask = async (sticky: WhiteboardItem) => {
    if (!onCreateTask) return
    const title = (sticky.text ?? "").trim().split("\n")[0].slice(0, 200)
    if (!title) {
      toast.error("Escribe algo en la nota para usarlo como título de la tarea")
      return
    }
    const task = await onCreateTask(title)
    if (!task || !itemsRef.current.some((item) => item.id === sticky.id)) return
    const card: WhiteboardItem = { id: newId(), type: "task", user: myId, taskId: task._id, x: sticky.x, y: sticky.y, w: 260, h: 120 }
    const repoint: Change[] = itemsRef.current
      .filter((item) => isLine(item) && (item.startId === sticky.id || item.endId === sticky.id))
      .map((line) => ({ id: line.id, patch: { ...(line.startId === sticky.id ? { startId: card.id } : {}), ...(line.endId === sticky.id ? { endId: card.id } : {}) } }))
    perform({ kind: "batch", ops: [{ kind: "add", items: [card] }, ...(repoint.length ? [{ kind: "update" as const, changes: repoint }] : []), { kind: "delete", ids: [sticky.id] }] })
    setSelected([card.id])
  }

  const createFromProposals = async (drafts: TaskProposal[]) => {
    if (!onCreateTasks) return []
    const created = await onCreateTasks(drafts)
    const map = new Map(itemsRef.current.map((item) => [item.id, item]))
    const center = viewCenter()
    const taken: Box[] = itemsRef.current.map((item) => itemBox(item, map))
    const cards: WhiteboardItem[] = created.map((task, index) => {
      const sources = (drafts[index]?.sourceItemIds ?? []).map((id) => map.get(id)).filter((item): item is WhiteboardItem => Boolean(item))
      const anchor = unionBox(sources.map((item) => itemBox(item, map)))
      let box: Box = anchor ? { x: anchor.x + anchor.w + 48, y: anchor.y, w: 260, h: 120 } : { x: center.x - 130, y: center.y - 60 + index * 140, w: 260, h: 120 }
      for (let tries = 0; tries < 30 && taken.some((other) => boxesTouch(other, box)); tries++) box = { ...box, y: box.y + 70 }
      taken.push(box)
      return { id: newId(), type: "task", user: myId, taskId: task._id, x: round(box.x), y: round(box.y), w: box.w, h: box.h }
    })
    addItems(cards)
    return created
  }

  const download = async () => {
    const blob = await exportWhiteboardPng(itemsRef.current, taskInfo)
    if (!blob) return
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = `pizarra-${boardName.toLowerCase().replace(/[^a-z0-9áéíóúñ]+/gi, "-")}.png`
    link.click()
    URL.revokeObjectURL(url)
  }

  const clear = async () => {
    try {
      await boardAPI.clearWhiteboard(boardId)
      itemsRef.current = []
      setItems([])
      setSelected([])
      undoStack.current = []
      redoStack.current = []
      setCanUndo(false)
      setCanRedo(false)
      toast.success("Pizarra limpia")
    } catch (err: unknown) {
      toast.error(getApiErrorMessage(err, "No se pudo limpiar la pizarra"))
      throw err
    }
  }

  const chooseTool = useCallback((next: Tool) => {
    setTool(next)
    if (next === "rect" || next === "ellipse" || next === "diamond") setLastShape(next)
    if (next === "line" || next === "arrow") setLastLine(next)
    if (next !== "select") setSelected([])
  }, [setSelected])

  const connectableAt = (clientX: number, clientY: number, ignore?: string) => {
    for (const el of document.elementsFromPoint(clientX, clientY)) {
      const id = el.closest("[data-id]")?.getAttribute("data-id")
      if (!id || id === ignore) continue
      const item = itemsRef.current.find((entry) => entry.id === id)
      if (item && CONNECTABLE.includes(item.type)) return item.id
    }
    return undefined
  }

  const eraseAt = (clientX: number, clientY: number, g: Extract<Gesture, { kind: "erase" }>) => {
    const id = document.elementFromPoint(clientX, clientY)?.closest("[data-id]")?.getAttribute("data-id")
    const item = id ? itemsRef.current.find((entry) => entry.id === id) : undefined
    if (!item || item.type !== "path") return
    g.erased.push(item)
    run({ kind: "delete", ids: [item.id] })
  }

  const sendCursor = (point: Point) => {
    const now = Date.now()
    if (!socket || now - lastCursorSent.current < 50) return
    lastCursorSent.current = now
    socket.volatile.emit("wb:cursor", { boardId, x: point.x, y: point.y })
  }

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault()
    if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) document.activeElement.blur()
    if (editingRef.current) onTextDone()
    const el = containerRef.current!
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    el.setPointerCapture(event.pointerId)

    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()]
      const rect = el.getBoundingClientRect()
      gesture.current = { kind: "pinch", dist: Math.hypot(a.x - b.x, a.y - b.y), mid: { x: (a.x + b.x) / 2 - rect.left, y: (a.y + b.y) / 2 - rect.top }, view: viewRef.current }
      setDraft(null)
      return
    }
    if (pointers.current.size > 2) return

    const p = toWorld(event.clientX, event.clientY)
    const target = event.target as Element
    const handle = target.closest("[data-handle]")?.getAttribute("data-handle")
    const id = target.closest("[data-id]")?.getAttribute("data-id") ?? undefined
    const item = id ? itemsRef.current.find((entry) => entry.id === id) : undefined

    const pan = () => {
      gesture.current = { kind: "pan", sx: event.clientX, sy: event.clientY, view: viewRef.current }
      setBusy(true)
    }
    if (event.button === 1 || spaceHeld || tool === "hand") return pan()
    if (event.button > 0) return
    if (!access.canDraw) {
      if (item) setSelected([item.id])
      else {
        setSelected([])
        pan()
      }
      return
    }

    switch (tool) {
      case "select": {
        if (handle) {
          const [handleId, corner] = handle.split(":")
          const original = itemsRef.current.find((entry) => entry.id === handleId)
          if (!original) return
          if (corner === "start" || corner === "end") {
            const ends = lineEnds(original, new Map(itemsRef.current.map((entry) => [entry.id, entry])))
            gesture.current = { kind: "endpoint", original, which: corner, fixed: corner === "start" ? ends[1] : ends[0] }
          } else gesture.current = { kind: "resize", original, corner, start: p }
          setBusy(true)
          return
        }
        if (item) {
          let ids = selectedRef.current
          if (event.shiftKey) ids = ids.includes(item.id) ? ids.filter((entry) => entry !== item.id) : [...ids, item.id]
          else if (!ids.includes(item.id)) ids = [item.id]
          setSelected(ids)
          if (!ids.includes(item.id)) return
          const set = new Set(ids)
          const originals = itemsRef.current.filter((entry) => set.has(entry.id))
          gesture.current = { kind: "move", start: p, originals, before: originals, moved: false }
          return
        }
        gesture.current = { kind: "marquee", start: p, base: event.shiftKey ? selectedRef.current : [] }
        if (!event.shiftKey) setSelected([])
        return
      }
      case "pen":
        gesture.current = { kind: "draw", id: newId(), color: style.pen, width: style.penWidth, points: [p.x, p.y], sent: 0 }
        setDraft({ kind: "path", color: style.pen, width: style.penWidth, points: [p.x, p.y] })
        return
      case "eraser": {
        const g: Gesture = { kind: "erase", erased: [] }
        gesture.current = g
        eraseAt(event.clientX, event.clientY, g)
        return
      }
      case "sticky": {
        const sticky: WhiteboardItem = { id: newId(), type: "sticky", user: myId, x: round(p.x - 100), y: round(p.y - 100), w: 200, h: 200, fill: style.sticky, text: "", fontSize: 20 }
        addItems([sticky])
        setTool("select")
        startEditing(sticky)
        return
      }
      case "text": {
        const text: WhiteboardItem = { id: newId(), type: "text", user: myId, x: p.x, y: round(p.y - style.fontSize * 0.7), w: Math.max(240, style.fontSize * 12), h: round(style.fontSize * 1.25 + 8), stroke: style.stroke, text: "", fontSize: style.fontSize }
        applyAdd([text])
        setTool("select")
        startEditing(text, true)
        return
      }
      default:
        gesture.current = { kind: "create", type: tool, start: p, startId: tool === "line" || tool === "arrow" ? connectableAt(event.clientX, event.clientY) : undefined }
        setBusy(true)
    }
  }

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (pointers.current.has(event.pointerId)) pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    const p = toWorld(event.clientX, event.clientY)
    lastPointer.current = p
    sendCursor(p)
    const g = gesture.current
    if (!g) return

    switch (g.kind) {
      case "pan":
        setView({ ...g.view, x: g.view.x - (event.clientX - g.sx) / g.view.zoom, y: g.view.y - (event.clientY - g.sy) / g.view.zoom })
        return
      case "pinch": {
        if (pointers.current.size < 2) return
        const [a, b] = [...pointers.current.values()]
        const rect = containerRef.current!.getBoundingClientRect()
        const mid = { x: (a.x + b.x) / 2 - rect.left, y: (a.y + b.y) / 2 - rect.top }
        const zoom = clampZoom(g.view.zoom * (Math.hypot(a.x - b.x, a.y - b.y) / (g.dist || 1)))
        const wx = g.view.x + g.mid.x / g.view.zoom
        const wy = g.view.y + g.mid.y / g.view.zoom
        setView({ x: wx - mid.x / zoom, y: wy - mid.y / zoom, zoom })
        return
      }
      case "marquee": {
        const box = boxFromPoints(g.start, p)
        setDraft({ kind: "marquee", box })
        const map = new Map(itemsRef.current.map((item) => [item.id, item]))
        const hit = itemsRef.current.filter((item) => boxesTouch(box, itemBox(item, map))).map((item) => item.id)
        setSelected([...new Set([...g.base, ...hit])])
        return
      }
      case "move": {
        const dx = p.x - g.start.x
        const dy = p.y - g.start.y
        if (!g.moved) {
          if (Math.hypot(dx, dy) * viewRef.current.zoom < 3) return
          g.moved = true
          setBusy(true)
          const moving = new Set(g.originals.map((item) => item.id))
          const map = new Map(itemsRef.current.map((item) => [item.id, item]))
          g.originals = g.originals.map((item) => {
            if (!isLine(item) || ((!item.startId || moving.has(item.startId)) && (!item.endId || moving.has(item.endId)))) return item
            const [a, b] = lineEnds(item, map)
            return { ...item, ...lineFromEnds(a, b), startId: item.startId && moving.has(item.startId) ? item.startId : null, endId: item.endId && moving.has(item.endId) ? item.endId : null }
          })
        }
        const changes = g.originals.map((item) => ({
          id: item.id,
          patch: isLine(item) ? { ...geometryOf(item), x: round(item.x + dx), y: round(item.y + dy) } : { x: round(item.x + dx), y: round(item.y + dy) },
        }))
        applyUpdate(changes)
        preview(changes)
        return
      }
      case "resize": {
        const o = g.original
        const dx = p.x - g.start.x
        const dy = p.y - g.start.y
        let x = o.x
        let y = o.y
        let w = o.w
        let h = o.h
        if (g.corner.includes("w")) {
          x = o.x + dx
          w = o.w - dx
        }
        if (g.corner.includes("e")) w = o.w + dx
        if (g.corner.includes("n")) {
          y = o.y + dy
          h = o.h - dy
        }
        if (g.corner.includes("s")) h = o.h + dy
        if ((o.type === "image" || o.type === "task" || event.shiftKey) && o.w && o.h) {
          const ratio = o.w / o.h
          if (Math.abs(w / o.w) > Math.abs(h / o.h)) h = w / ratio
          else w = h * ratio
          if (g.corner.includes("w")) x = o.x + o.w - w
          if (g.corner.includes("n")) y = o.y + o.h - h
        }
        const min = 12
        if (w < min) {
          if (g.corner.includes("w")) x -= min - w
          w = min
        }
        if (h < min && o.type !== "text") {
          if (g.corner.includes("n")) y -= min - h
          h = min
        }
        const patch: Partial<WhiteboardItem> = o.type === "text" ? { x: round(x), w: round(w) } : { x: round(x), y: round(y), w: round(w), h: round(h) }
        if (o.type === "path" && o.points && o.w && o.h) {
          const sx = w / o.w
          const sy = h / o.h
          patch.points = o.points.map((n, i) => round(n * (i % 2 === 0 ? sx : sy)))
        }
        applyUpdate([{ id: o.id, patch }])
        preview([{ id: o.id, patch }])
        return
      }
      case "endpoint": {
        const target = connectableAt(event.clientX, event.clientY, g.original.id)
        setDraft({ kind: "attach", target })
        const a = g.which === "start" ? p : g.fixed
        const b = g.which === "start" ? g.fixed : p
        const keep = g.which === "start" ? { endId: g.original.endId ?? null } : { startId: g.original.startId ?? null }
        const patch: Partial<WhiteboardItem> = { ...lineFromEnds(a, b), ...keep, [g.which === "start" ? "startId" : "endId"]: target ?? null }
        applyUpdate([{ id: g.original.id, patch }])
        preview([{ id: g.original.id, patch }])
        return
      }
      case "draw": {
        const last = g.points.length
        if (Math.hypot(p.x - g.points[last - 2], p.y - g.points[last - 1]) * viewRef.current.zoom < 1.5 || last >= 8000) return
        g.points.push(p.x, p.y)
        setDraft({ kind: "path", color: g.color, width: g.width, points: [...g.points] })
        if (socket && g.points.length - g.sent >= 16) {
          const from = Math.max(0, g.sent - 2)
          socket.volatile.emit("wb:draw", { boardId, stroke: { id: g.id, color: g.color, width: g.width, points: g.points.slice(from, from + 400) } })
          g.sent = g.points.length
        }
        return
      }
      case "erase":
        eraseAt(event.clientX, event.clientY, g)
        return
      case "create": {
        if (g.type === "line" || g.type === "arrow") {
          const target = connectableAt(event.clientX, event.clientY)
          setDraft({ kind: "line", type: g.type, a: g.start, b: p, target: target !== g.startId ? target : undefined })
        } else {
          let box = boxFromPoints(g.start, p)
          if (event.shiftKey) {
            const side = Math.max(box.w, box.h)
            box = { x: p.x < g.start.x ? g.start.x - side : g.start.x, y: p.y < g.start.y ? g.start.y - side : g.start.y, w: side, h: side }
          }
          setDraft({ kind: "shape", type: g.type, box })
        }
        return
      }
    }
  }

  const onPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(event.pointerId)
    const g = gesture.current
    if (g?.kind === "pinch") {
      if (pointers.current.size < 2) gesture.current = null
      return
    }
    gesture.current = null
    setBusy(false)
    if (!g) return
    const p = toWorld(event.clientX, event.clientY)

    switch (g.kind) {
      case "marquee":
        setDraft(null)
        return
      case "move": {
        if (!g.moved) return
        const current = new Map(itemsRef.current.map((item) => [item.id, item]))
        const changes = g.originals.filter((item) => current.has(item.id)).map((item) => ({ id: item.id, patch: geometryOf(current.get(item.id)!) }))
        const inverse = g.before.map((item) => ({ id: item.id, patch: geometryOf(item) }))
        perform({ kind: "update", changes }, { kind: "update", changes: inverse })
        return
      }
      case "resize":
      case "endpoint": {
        setDraft(null)
        const now = itemsRef.current.find((item) => item.id === g.original.id)
        if (!now) return
        perform({ kind: "update", changes: [{ id: now.id, patch: geometryOf(now) }] }, { kind: "update", changes: [{ id: now.id, patch: geometryOf(g.original) }] })
        return
      }
      case "draw": {
        setDraft(null)
        const path = pathFromAbsolute(g.points, viewRef.current.zoom)
        addItems([{ id: g.id, type: "path", user: myId, stroke: g.color, strokeWidth: g.width, ...path }], false)
        return
      }
      case "erase":
        if (g.erased.length) record({ kind: "delete", ids: g.erased.map((item) => item.id) }, { kind: "add", items: g.erased })
        return
      case "create": {
        setDraft(null)
        const zoom = viewRef.current.zoom
        if (g.type === "line" || g.type === "arrow") {
          const tiny = Math.hypot(p.x - g.start.x, p.y - g.start.y) * zoom < 8
          const end = tiny ? { x: g.start.x + 160, y: g.start.y } : p
          const endTarget = tiny ? undefined : connectableAt(event.clientX, event.clientY)
          const line: WhiteboardItem = {
            id: newId(),
            type: g.type,
            user: myId,
            stroke: style.stroke,
            strokeWidth: style.strokeWidth,
            ...lineFromEnds(g.start, end),
            startId: g.startId ?? null,
            endId: endTarget && endTarget !== g.startId ? endTarget : null,
          }
          addItems([line])
        } else {
          let box = boxFromPoints(g.start, p)
          if (event.shiftKey) {
            const side = Math.max(box.w, box.h)
            box = { x: p.x < g.start.x ? g.start.x - side : g.start.x, y: p.y < g.start.y ? g.start.y - side : g.start.y, w: side, h: side }
          }
          if (box.w * zoom < 8 && box.h * zoom < 8) box = { x: g.start.x - 90, y: g.start.y - 60, w: 180, h: g.type === "rect" ? 120 : 140 }
          addItems([
            { id: newId(), type: g.type, user: myId, x: round(box.x), y: round(box.y), w: round(Math.max(box.w, 12)), h: round(Math.max(box.h, 12)), stroke: style.stroke, fill: style.fill, strokeWidth: style.strokeWidth, text: "", fontSize: 18 },
          ])
        }
        setTool("select")
        return
      }
    }
  }

  const onDoubleClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const id = (event.target as Element).closest("[data-id]")?.getAttribute("data-id")
    const item = id ? itemsRef.current.find((entry) => entry.id === id) : undefined
    if (!item) return
    if (item.type === "task") {
      const task = tasks.find((entry) => entry._id === item.taskId)
      if (task) onOpenTask(task)
      return
    }
    if (access.canDraw && hasText(item)) startEditing(item)
  }

  useEffect(() => {
    const isTyping = (target: EventTarget | null) => {
      const el = target as HTMLElement | null
      return Boolean(el?.closest?.("input, textarea, select, [contenteditable=true], [role=dialog]"))
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (isTyping(event.target)) return
      const key = event.key.toLowerCase()
      const mod = event.ctrlKey || event.metaKey

      if (key === " " && !event.repeat) {
        event.preventDefault()
        setSpaceHeld(true)
        return
      }
      if (mod && (key === "=" || key === "+")) {
        event.preventDefault()
        return zoomAt(1.2)
      }
      if (mod && key === "-") {
        event.preventDefault()
        return zoomAt(1 / 1.2)
      }
      if (mod && key === "0") {
        event.preventDefault()
        return setView((prev) => ({ ...prev, zoom: 1 }))
      }
      if (event.shiftKey && event.code === "Digit1") return fitAll()
      if (key === "escape") {
        gesture.current = null
        setDraft(null)
        setSelected([])
        setTool("select")
        return
      }
      if (mod && key === "a") {
        event.preventDefault()
        return setSelected(itemsRef.current.map((item) => item.id))
      }
      if (mod && key === "c") return copySelection()
      if (!access.canDraw) return

      if (mod && key === "z") {
        event.preventDefault()
        return event.shiftKey ? redo() : undo()
      }
      if (mod && key === "y") {
        event.preventDefault()
        return redo()
      }
      if (mod && key === "d") {
        event.preventDefault()
        return duplicate()
      }
      if (mod && key === "x") {
        copySelection()
        return deleteItems(selectedRef.current)
      }
      if (key === "delete" || key === "backspace") {
        event.preventDefault()
        return deleteItems(selectedRef.current)
      }
      if (key === "enter" && selectedRef.current.length === 1) {
        const item = itemsRef.current.find((entry) => entry.id === selectedRef.current[0])
        if (item && hasText(item)) {
          event.preventDefault()
          return startEditing(item)
        }
      }
      if (key.startsWith("arrow") && selectedRef.current.length) {
        event.preventDefault()
        const step = event.shiftKey ? 10 : 1
        const dx = key === "arrowleft" ? -step : key === "arrowright" ? step : 0
        const dy = key === "arrowup" ? -step : key === "arrowdown" ? step : 0
        const set = new Set(selectedRef.current)
        return perform({ kind: "update", changes: itemsRef.current.filter((item) => set.has(item.id)).map((item) => ({ id: item.id, patch: { x: round(item.x + dx), y: round(item.y + dy) } })) })
      }
      if (mod || event.altKey) return
      if (key === "i") return fileRef.current?.click()
      if (key === "k" && tasks.length) return setTaskPicker(true)
      if (TOOL_KEYS[key]) chooseTool(TOOL_KEYS[key])
    }
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === " ") setSpaceHeld(false)
    }
    const onPaste = (event: ClipboardEvent) => {
      if (isTyping(event.target) || !access.canDraw) return
      const files = [...(event.clipboardData?.files ?? [])].filter((file) => file.type.startsWith("image/"))
      if (files.length) {
        event.preventDefault()
        void uploadImages(files, lastPointer.current ?? undefined)
        return
      }
      if (pasteClipboard()) event.preventDefault()
    }
    window.addEventListener("keydown", onKeyDown)
    window.addEventListener("keyup", onKeyUp)
    window.addEventListener("paste", onPaste)
    return () => {
      window.removeEventListener("keydown", onKeyDown)
      window.removeEventListener("keyup", onKeyUp)
      window.removeEventListener("paste", onPaste)
    }
  }, [access.canDraw, chooseTool, copySelection, deleteItems, duplicate, fitAll, pasteClipboard, perform, redo, setSelected, setView, startEditing, tasks.length, undo, uploadImages, zoomAt])

  if (loading) {
    return (
      <div className="grid h-full place-items-center text-muted">
        <Spinner className="size-6" label="Cargando pizarra" />
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex flex-col items-start gap-3 p-6">
        <FormError>{error}</FormError>
        <Button variant="secondary" size="sm" onClick={() => void load()}>
          Reintentar
        </Button>
      </div>
    )
  }

  const { zoom } = view
  const toScreen = (point: Point) => ({ x: (point.x - view.x) * zoom, y: (point.y - view.y) * zoom })
  const others = Object.entries(present).filter(([user]) => user !== myId)
  const cursorList = Object.entries(cursors).filter(([user]) => user !== myId)

  const selectionBox = unionBox(selectedItems.map((item) => itemBox(item, byId)))
  const single = selectedItems.length === 1 ? selectedItems[0] : null
  const handleSize = 9 / zoom
  const barPosition = selectionBox
    ? (() => {
        const topLeft = toScreen({ x: selectionBox.x, y: selectionBox.y })
        const bottom = toScreen({ x: selectionBox.x, y: selectionBox.y + selectionBox.h }).y
        const middle = toScreen({ x: selectionBox.x + selectionBox.w / 2, y: 0 }).x
        const above = topLeft.y - 56
        return { left: middle, top: above > 64 ? above : Math.min(bottom + 14, size.height - 60) }
      })()
    : null

  const grid = 24 * zoom * (zoom < 0.45 ? 4 : 1)
  const cursorClass =
    spaceHeld || tool === "hand" || !access.canDraw
      ? busy
        ? "cursor-grabbing"
        : "cursor-grab"
      : tool === "select"
        ? "cursor-default"
        : tool === "eraser"
          ? "cursor-cell"
          : tool === "text"
            ? "cursor-text"
            : "cursor-crosshair"

  const filteredTasks = tasks.filter((task) => task.title.toLowerCase().includes(taskQuery.trim().toLowerCase()))
  const singleTask = single?.type === "task" ? tasks.find((task) => task._id === single.taskId) : undefined

  return (
    <div className="relative h-full min-h-0 overflow-hidden">
      <div
        ref={containerRef}
        role="application"
        aria-roledescription="pizarra"
        aria-label={items.length ? `Pizarra del tablero con ${items.length} ${items.length === 1 ? "elemento" : "elementos"}` : "Pizarra del tablero, vacía"}
        className={cn("absolute inset-0 touch-none select-none", cursorClass)}
        style={{
          backgroundColor: "#fbfaff",
          backgroundImage: `radial-gradient(circle, #d6d1e6 ${Math.max(0.8, 1.2 * Math.min(zoom, 1.5))}px, transparent 0)`,
          backgroundSize: `${grid}px ${grid}px`,
          backgroundPosition: `${-view.x * zoom}px ${-view.y * zoom}px`,
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={onDoubleClick}
        onDragOver={(event) => {
          if (access.canDraw && event.dataTransfer.types.includes("Files")) event.preventDefault()
        }}
        onDrop={(event) => {
          if (!access.canDraw) return
          event.preventDefault()
          void uploadImages([...event.dataTransfer.files], toWorld(event.clientX, event.clientY))
        }}
      >
        <svg className="absolute inset-0 size-full overflow-visible">
          <defs>
            <filter id="wb-sticky-shadow" x="-10%" y="-10%" width="120%" height="130%">
              <feDropShadow dx="0" dy="3" stdDeviation="4" floodColor="#1f1452" floodOpacity="0.18" />
            </filter>
          </defs>
          <g transform={`scale(${zoom}) translate(${-view.x} ${-view.y})`}>
            {items.map((item) => (
              <ItemView
                key={item.id}
                item={item}
                ends={isLine(item) ? lineEnds(item, byId) : undefined}
                task={item.type === "task" ? (taskInfo.get(item.taskId ?? "") ?? null) : undefined}
                editing={editingId === item.id}
                zoom={zoom}
                onText={onText}
                onTextDone={onTextDone}
              />
            ))}

            {Object.entries(livePaths).map(([id, path]) => (
              <path key={id} d={smoothPath(path.points)} fill="none" stroke={path.color} strokeWidth={path.width} strokeLinecap="round" strokeLinejoin="round" opacity={path.width >= 16 ? 0.55 : 1} />
            ))}

            {Object.entries(remoteSel)
              .filter(([user, selection]) => user !== myId && selection.ids.length)
              .map(([user, selection]) => {
                const box = unionBox(selection.ids.map((id) => byId.get(id)).filter(Boolean).map((item) => itemBox(item!, byId)))
                if (!box) return null
                const color = personColor(selection.name)
                const pad = 4 / zoom
                return (
                  <g key={user} pointerEvents="none">
                    <rect x={box.x - pad} y={box.y - pad} width={box.w + pad * 2} height={box.h + pad * 2} fill="none" stroke={color} strokeWidth={2 / zoom} rx={4 / zoom} />
                    <foreignObject x={box.x - pad} y={box.y - pad - 22 / zoom} width={240 / zoom} height={22 / zoom} style={{ overflow: "visible" }}>
                      <span className="inline-block rounded-sm px-1.5 py-0.5 font-semibold whitespace-nowrap text-white" style={{ background: color, fontSize: 11 / zoom, transformOrigin: "left top" }}>
                        {memberNames[user] ?? selection.name}
                        {selection.editing ? " está escribiendo" : ""}
                      </span>
                    </foreignObject>
                  </g>
                )
              })}

            {draft?.kind === "path" && (
              <path d={smoothPath(draft.points)} fill="none" stroke={draft.color} strokeWidth={draft.width} strokeLinecap="round" strokeLinejoin="round" opacity={draft.width >= 16 ? 0.55 : 1} />
            )}
            {draft?.kind === "marquee" && (
              <rect x={draft.box.x} y={draft.box.y} width={draft.box.w} height={draft.box.h} fill="rgb(74 43 214 / 0.08)" stroke="#4a2bd6" strokeWidth={1 / zoom} strokeDasharray={`${4 / zoom} ${3 / zoom}`} />
            )}
            {draft?.kind === "shape" && (
              <g opacity={0.85}>
                <ItemView item={{ id: "draft", type: draft.type, x: draft.box.x, y: draft.box.y, w: draft.box.w, h: draft.box.h, stroke: style.stroke, fill: style.fill, strokeWidth: style.strokeWidth }} zoom={zoom} />
              </g>
            )}
            {draft?.kind === "line" && (
              <ItemView item={{ id: "draft", type: draft.type, ...lineFromEnds(draft.a, draft.b), stroke: style.stroke, strokeWidth: style.strokeWidth }} ends={[draft.a, draft.b]} zoom={zoom} />
            )}
            {(draft?.kind === "line" || draft?.kind === "attach") &&
              draft.target &&
              byId.get(draft.target) &&
              (() => {
                const target = byId.get(draft.target!)!
                const pad = 6 / zoom
                return <rect x={target.x - pad} y={target.y - pad} width={target.w + pad * 2} height={target.h + pad * 2} rx={6 / zoom} fill="rgb(74 43 214 / 0.06)" stroke="#4a2bd6" strokeWidth={2 / zoom} pointerEvents="none" />
              })()}

            {selectionBox && !editingId && (
              <g>
                {(!single || !isLine(single)) && (
                  <rect x={selectionBox.x} y={selectionBox.y} width={selectionBox.w} height={selectionBox.h} fill="none" stroke="#4a2bd6" strokeWidth={1.5 / zoom} pointerEvents="none" />
                )}
                {selectedItems.length > 1 &&
                  selectedItems.map((item) => {
                    const box = itemBox(item, byId)
                    return <rect key={item.id} x={box.x} y={box.y} width={box.w} height={box.h} fill="none" stroke="#4a2bd6" strokeOpacity={0.45} strokeWidth={1 / zoom} pointerEvents="none" />
                  })}
                {access.canDraw && single && isResizable(single) &&
                  (single.type === "text" ? ["w", "e"] : ["nw", "ne", "sw", "se"]).map((corner) => {
                    const x = corner.includes("w") ? single.x : single.x + single.w
                    const y = corner === "w" || corner === "e" ? single.y + single.h / 2 : corner.includes("n") ? single.y : single.y + single.h
                    return (
                      <rect
                        key={corner}
                        data-handle={`${single.id}:${corner}`}
                        x={x - handleSize / 2}
                        y={y - handleSize / 2}
                        width={handleSize}
                        height={handleSize}
                        rx={2 / zoom}
                        fill="#fff"
                        stroke="#4a2bd6"
                        strokeWidth={1.5 / zoom}
                        className={corner === "nw" || corner === "se" ? "cursor-nwse-resize" : corner === "ne" || corner === "sw" ? "cursor-nesw-resize" : "cursor-ew-resize"}
                      />
                    )
                  })}
                {access.canDraw && single && isLine(single) &&
                  lineEnds(single, byId).map((point, index) => (
                    <circle
                      key={index}
                      data-handle={`${single.id}:${index === 0 ? "start" : "end"}`}
                      cx={point.x}
                      cy={point.y}
                      r={6 / zoom}
                      fill={(index === 0 ? single.startId : single.endId) ? "#4a2bd6" : "#fff"}
                      stroke="#4a2bd6"
                      strokeWidth={1.5 / zoom}
                      className="cursor-move"
                    />
                  ))}
              </g>
            )}
          </g>
        </svg>

        {cursorList.map(([user, cursor]) => {
          if (!Number.isFinite(cursor.x)) return null
          const point = toScreen(cursor)
          const color = personColor(cursor.name)
          return (
            <div key={user} aria-hidden className="pointer-events-none absolute top-0 left-0 transition-transform duration-75 ease-linear" style={{ transform: `translate(${point.x}px, ${point.y}px)` }}>
              <svg viewBox="0 0 16 16" className="size-4 -translate-x-px -translate-y-px drop-shadow-sm">
                <path d="M1 1l5.5 13 1.8-5.2L13.5 7z" fill={color} stroke="#fff" strokeWidth="1.2" strokeLinejoin="round" />
              </svg>
              <span className="ml-3 inline-block rounded-sm px-1.5 py-0.5 text-2xs font-semibold whitespace-nowrap text-white shadow-edge" style={{ background: color }}>
                {memberNames[user] ?? cursor.name}
              </span>
            </div>
          )
        })}
      </div>

      {items.length === 0 && !draft && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center p-6">
          <div className="max-w-sm text-center">
            <p className="font-display text-lg font-semibold text-[#1b1733]">{access.canDraw ? "Una pizarra en blanco para todo el equipo" : "Nadie ha usado la pizarra todavía"}</p>
            {access.canDraw && (
              <p className="mt-1.5 text-sm text-[#5d5874]">
                Pon notas, formas y flechas, arrastra imágenes o trae tareas del tablero. Todos ven los cambios en vivo.
              </p>
            )}
          </div>
        </div>
      )}

      {access.canDraw ? (
        <Toolbar
          tool={tool}
          onTool={chooseTool}
          style={style}
          onStyle={(patch) => setStyle((prev) => ({ ...prev, ...patch }))}
          lastShape={lastShape}
          lastLine={lastLine}
          onImage={() => fileRef.current?.click()}
          onTask={tasks.length ? () => setTaskPicker(true) : undefined}
          onAi={onCreateTasks ? () => setAiOpen(true) : undefined}
          canUndo={canUndo}
          canRedo={canRedo}
          onUndo={undo}
          onRedo={redo}
        />
      ) : (
        <p className="absolute top-3 left-3 z-10 flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-xs text-muted shadow-pop">
          <Eye className="size-4" />
          Puedes ver la pizarra en vivo, pero en este tablero no tienes permiso para editarla.
        </p>
      )}

      {access.canDraw && single && barPosition && !busy && !editingId && (
        <ContextBar
          key={selected.join(",")}
          items={selectedItems}
          left={barPosition.left}
          top={barPosition.top}
          minLeft={access.canDraw ? 72 : 12}
          maxRight={size.width - 12}
          onStyle={restyle}
          onFront={() => reorder("front")}
          onBack={() => reorder("back")}
          onDuplicate={duplicate}
          onDelete={() => deleteItems(selectedRef.current)}
          onOpenTask={singleTask ? () => onOpenTask(singleTask) : undefined}
          onToTask={single.type === "sticky" && onCreateTask && (single.text ?? "").trim() ? () => void stickyToTask(single) : undefined}
        />
      )}
      {access.canDraw && selectedItems.length > 1 && barPosition && !busy && (
        <ContextBar
          key={selected.join(",")}
          items={selectedItems}
          left={barPosition.left}
          top={barPosition.top}
          minLeft={access.canDraw ? 72 : 12}
          maxRight={size.width - 12}
          onStyle={restyle}
          onFront={() => reorder("front")}
          onBack={() => reorder("back")}
          onDuplicate={duplicate}
          onDelete={() => deleteItems(selectedRef.current)}
        />
      )}
      {!access.canDraw && singleTask && barPosition && (
        <div className="absolute z-20 -translate-x-1/2" style={{ left: barPosition.left, top: barPosition.top }}>
          <Button size="sm" variant="secondary" onClick={() => onOpenTask(singleTask)}>
            Ver tarea
          </Button>
        </div>
      )}

      <div className="pointer-events-none absolute top-3 right-3 z-10 flex items-center gap-2">
        {others.length > 0 && (
          <div className="pointer-events-auto flex items-center gap-2 rounded-lg border border-line bg-surface py-1 pr-2.5 pl-1.5 shadow-pop" aria-label={`En la pizarra ahora: ${others.map(([, name]) => name).join(", ")}`}>
            <div className="flex -space-x-1.5">
              {others.slice(0, 5).map(([user, name]) => (
                <button
                  key={user}
                  type="button"
                  title={cursors[user] ? `Ir a donde está ${name}` : name}
                  aria-label={cursors[user] ? `Ir a donde está ${name}` : name}
                  onClick={() => {
                    const cursor = cursors[user]
                    if (cursor && Number.isFinite(cursor.x)) setView((prev) => ({ ...prev, x: cursor.x - size.width / 2 / prev.zoom, y: cursor.y - size.height / 2 / prev.zoom }))
                  }}
                  className="rounded-full ring-2"
                  style={{ ["--tw-ring-color" as string]: personColor(name) }}
                >
                  <Avatar name={name} size="sm" />
                </button>
              ))}
            </div>
            <span className="hidden text-2xs text-muted md:inline">{others.length === 1 ? "1 persona más" : `${others.length} personas más`}</span>
          </div>
        )}
        <div className="pointer-events-auto flex items-center gap-0.5 rounded-lg border border-line bg-surface p-1 shadow-pop">
          <IconButton label="Descargar como imagen" onClick={() => void download()} disabled={items.length === 0}>
            <Download />
          </IconButton>
          {access.canClear && (
            <IconButton label="Limpiar pizarra" onClick={() => setConfirmClear(true)} disabled={items.length === 0}>
              <Trash2 />
            </IconButton>
          )}
        </div>
      </div>

      <div className="absolute bottom-3 left-3 z-10">
        <IconButton label="Atajos de teclado" onClick={() => setShowHelp((open) => !open)} className="border border-line bg-surface shadow-pop">
          <Keyboard />
        </IconButton>
        {showHelp && (
          <div className="absolute bottom-full left-0 mb-2 w-80 rounded-lg border border-line bg-surface p-3 shadow-pop">
            <p className="mb-2 text-xs font-semibold">Atajos</p>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-2xs">
              {SHORTCUTS.map(([keys, action]) => (
                <div key={keys} className="contents">
                  <dt className="font-medium whitespace-nowrap text-brand-ink">{keys}</dt>
                  <dd className="text-muted">{action}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-2xs text-faint">
              {items.length} de {maxItems} elementos. También puedes pegar imágenes con Ctrl+V o arrastrarlas desde tu computador.
            </p>
          </div>
        )}
      </div>

      <div className="absolute right-3 bottom-3 z-10 flex items-center gap-0.5 rounded-lg border border-line bg-surface p-1 shadow-pop" role="group" aria-label="Zoom">
        <IconButton label="Alejar (Ctrl -)" onClick={() => zoomAt(1 / 1.2)}>
          <Minus />
        </IconButton>
        <button type="button" onClick={() => setView((prev) => ({ ...prev, zoom: 1 }))} title="Volver a 100 %" className="h-8 min-w-14 rounded-md px-1 text-xs font-medium tabular-nums hover:bg-sunken">
          {Math.round(zoom * 100)} %
        </button>
        <IconButton label="Acercar (Ctrl +)" onClick={() => zoomAt(1.2)}>
          <Plus />
        </IconButton>
        <IconButton label="Ver todo (Shift 1)" onClick={fitAll} disabled={items.length === 0}>
          <Maximize />
        </IconButton>
      </div>

      <input
        ref={fileRef}
        type="file"
        accept={IMAGE_TYPES.join(",")}
        multiple
        hidden
        aria-label="Elegir imágenes para la pizarra"
        onChange={(event) => {
          const files = [...(event.target.files ?? [])]
          event.target.value = ""
          void uploadImages(files)
        }}
      />

      {onCreateTasks && (
        <AiTasksModal
          open={aiOpen}
          onClose={() => setAiOpen(false)}
          boardId={boardId}
          firstColumn={[...columns].sort((a, b) => a.order - b.order)[0]?.name ?? "la primera columna"}
          onCreate={createFromProposals}
        />
      )}

      <ConfirmDialog open={confirmClear} onClose={() => setConfirmClear(false)} onConfirm={clear} title="¿Limpiar la pizarra?" confirmLabel="Limpiar pizarra" danger>
        {items.length === 1 ? "Se borrará el único elemento" : `Se borrarán los ${items.length} elementos`} para todas las personas del tablero, incluidas las imágenes. Descarga una imagen antes si quieres conservarla.
      </ConfirmDialog>

      <Modal
        open={taskPicker}
        onClose={() => {
          setTaskPicker(false)
          setTaskQuery("")
        }}
        title="Agregar una tarea a la pizarra"
        description="La tarjeta muestra la tarea en vivo: si alguien la mueve de columna o la aprueban, la pizarra lo refleja."
      >
        <div className="flex flex-col gap-3">
          <Input aria-label="Buscar tarea" placeholder="Buscar por título" value={taskQuery} onChange={(event) => setTaskQuery(event.target.value)} autoFocus />
          <ul className="flex max-h-80 flex-col gap-1 overflow-auto">
            {filteredTasks.map((task) => {
              const info = taskInfo.get(task._id)
              const placed = items.some((item) => item.type === "task" && item.taskId === task._id)
              return (
                <li key={task._id}>
                  <button type="button" onClick={() => addTaskCard(task)} className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-left hover:bg-brand-soft">
                    <span className="size-2.5 shrink-0 rounded-full" style={{ background: info?.columnColor || "#4a2bd6" }} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{task.title}</span>
                      <span className="block text-2xs text-muted">
                        {info?.column}
                        {placed ? " · ya está en la pizarra" : ""}
                      </span>
                    </span>
                  </button>
                </li>
              )
            })}
            {filteredTasks.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted">No hay tareas con ese título.</li>}
          </ul>
        </div>
      </Modal>
    </div>
  )
}
