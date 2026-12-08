import { Platform } from "react-native"
import * as SecureStore from "expo-secure-store"
import type { BlockKind, Board, BoardInsights, BoardMember, BoardSummary, Notification, Task, User } from "./types"

export const API_URL = (process.env.EXPO_PUBLIC_API_URL || "http://localhost:5001/api").replace(/\/$/, "")
export const WEB_URL = (process.env.EXPO_PUBLIC_WEB_URL || "http://localhost:5174").replace(/\/$/, "")
export const BASE_URL = API_URL.replace(/\/api$/, "")

export const fileUrl = (url: string) => (url.startsWith("http") ? url : `${BASE_URL}${url}`)

const TOKEN_KEY = "taskboard.token"

export const tokenStore = {
  get: async () => (Platform.OS === "web" ? globalThis.localStorage?.getItem(TOKEN_KEY) ?? null : SecureStore.getItemAsync(TOKEN_KEY)),
  set: async (token: string) => (Platform.OS === "web" ? globalThis.localStorage?.setItem(TOKEN_KEY, token) : SecureStore.setItemAsync(TOKEN_KEY, token)),
  clear: async () => (Platform.OS === "web" ? globalThis.localStorage?.removeItem(TOKEN_KEY) : SecureStore.deleteItemAsync(TOKEN_KEY)),
}

let token: string | null = null
let onUnauthorized: (() => void) | null = null
export const setSession = (value: string | null) => (token = value)
export const currentToken = () => token
export const handleUnauthorized = (fn: () => void) => (onUnauthorized = fn)

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
  ) {
    super(message)
  }
}

const networkMessage = "No pudimos conectar con TaskBoard. Revisa tu conexión a internet e inténtalo de nuevo."

const request = async <T>(path: string, init: RequestInit = {}): Promise<T> => {
  const headers: Record<string, string> = { Accept: "application/json", ...(init.headers as Record<string, string>) }
  if (token) headers.Authorization = `Bearer ${token}`
  if (init.body && !(init.body instanceof FormData)) headers["Content-Type"] = "application/json"
  let response: Response
  try {
    response = await fetch(`${API_URL}${path}`, { ...init, headers })
  } catch {
    throw new ApiError(networkMessage, 0)
  }
  const text = await response.text()
  const data = text ? (() => { try { return JSON.parse(text) } catch { return null } })() : null
  if (!response.ok) {
    if (response.status === 401 && token) onUnauthorized?.()
    throw new ApiError(data?.error || data?.message || "Algo salió mal. Inténtalo de nuevo.", response.status, data?.code)
  }
  return data as T
}

const json = (body: unknown) => JSON.stringify(body)

export interface EvidenceCheckResult {
  verdict: "ok" | "review" | "alert"
  headline: string
  findings: { level: "alert" | "warn" | "info"; code: string; message: string; evidenceId?: string }[]
}

export const errorMessage = (error: unknown, fallback: string) => (error instanceof ApiError ? error.message : fallback)

export const api = {
  login: (email: string, password: string) => request<{ token: string; user: User }>("/auth/login", { method: "POST", body: json({ email, password }) }),
  register: (data: { name: string; email: string; password: string }) =>
    request<{ message: string; email?: string }>("/auth/register", { method: "POST", body: json({ ...data, userType: "professional" }) }),
  verify: (email: string, code: string) => request<{ token: string; user: User }>("/auth/verify", { method: "POST", body: json({ email, code }) }),
  resendCode: (email: string) => request<{ message: string }>("/auth/resend-code", { method: "POST", body: json({ email }) }),
  me: () => request<User>("/account/me"),
  config: () => request<{ registrationOpen: boolean; oauth: { google: boolean; microsoft: boolean } }>("/config"),
  exchangeOAuthCode: (code: string) => request<{ token: string; user: User }>("/oauth/exchange", { method: "POST", body: json({ code }) }),

  boards: () => request<Board[]>("/boards"),
  board: (id: string) => request<Board>(`/boards/${id}`),
  members: (id: string) => request<BoardMember[]>(`/boards/${id}/members`),
  join: (boardId: string, password: string) => request<{ board: Board }>("/boards/join", { method: "POST", body: json({ boardId, password }) }),

  tasks: (boardId: string) => request<Task[]>(`/tasks/board/${boardId}`),
  myTasks: async () => {
    type Person = string | { _id: string; name: string }
    type Raw = Omit<Task, "board" | "assignees"> & { board: string | { _id: string }; assignees: Person[] }
    const raw = await request<Raw[]>("/tasks/my-tasks")
    const names: Record<string, string> = {}
    const tasks: Task[] = raw.map((task) => ({
      ...task,
      board: typeof task.board === "string" ? task.board : task.board._id,
      assignees: task.assignees.map((person) => {
        if (typeof person === "string") return person
        names[person._id] = person.name
        return person._id
      }),
    }))
    return { tasks, names }
  },
  task: (id: string) => request<Task>(`/tasks/${id}`),
  createClientLink: (id: string, clientName: string, days: number) =>
    request<{ url: string; task: Task }>(`/tasks/${id}/client-link`, { method: "POST", body: json({ clientName, days }) }),
  evidenceCheck: (id: string) => request<EvidenceCheckResult>(`/tasks/${id}/evidence-check`),
  createTask: (boardId: string, title: string, status?: string) =>
    request<Task>(`/tasks/board/${boardId}`, { method: "POST", body: json({ title, description: "", priority: "medium", status }) }),
  updateTask: (id: string, data: Partial<Pick<Task, "status" | "checklist" | "title" | "description" | "assignees">>) => request<Task>(`/tasks/${id}`, { method: "PUT", body: json(data) }),
  startTask: (id: string) => request<{ task: Task; paused: { _id: string; title: string }[] }>(`/tasks/${id}/start`, { method: "POST" }),
  pauseTask: (id: string) => request<Task>(`/tasks/${id}/pause`, { method: "POST" }),
  takeTask: (id: string) => request<Task>(`/tasks/${id}/take`, { method: "POST" }),
  blockTask: (id: string, reason: string, kind: BlockKind) => request<Task>(`/tasks/${id}/block`, { method: "POST", body: json({ reason, kind }) }),
  unblockTask: (id: string) => request<Task>(`/tasks/${id}/block`, { method: "DELETE" }),
  addComment: (id: string, text: string) => request<Task>(`/tasks/${id}/comments`, { method: "POST", body: json({ text }) }),
  requestReview: (id: string) => request<Task>(`/tasks/${id}/review`, { method: "POST" }),
  approve: (id: string) => request<Task>(`/tasks/${id}/approve`, { method: "POST" }),
  reject: (id: string, reason: string) => request<Task>(`/tasks/${id}/reject`, { method: "POST", body: json({ reason }) }),
  uploadEvidence: (id: string, form: FormData) => request<{ task: Task }>(`/tasks/${id}/evidence`, { method: "POST", body: form }),

  insights: (boardId: string) => request<BoardInsights>(`/boards/${boardId}/insights`),
  aiStatus: () => request<{ enabled: boolean }>("/boards/ai/status"),
  aiSummary: (boardId: string, force = false) => request<BoardSummary>(`/boards/${boardId}/ai/summary`, { method: "POST", body: json({ force }) }),

  notifications: () => request<Notification[]>("/notifications"),
  readNotification: (id: string) => request<unknown>(`/notifications/${id}/read`, { method: "POST" }),
  readAllNotifications: () => request<unknown>("/notifications/read-all", { method: "POST" }),
}
