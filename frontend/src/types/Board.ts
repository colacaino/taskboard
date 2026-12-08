export interface BoardColumn {
  key: string
  name: string
  order: number
  color?: string
  isDoneColumn: boolean
  requiresEvidence?: boolean
}

export interface BoardFile {
  _id: string
  name: string
  url: string
  description?: string
  mimeType?: string
  size?: number
  uploadedBy: string
  createdAt: string
  task?: string
  kind: "board" | "task-evidence"
}

export interface BoardActivityUser {
  _id: string
  name: string
  email: string
  role?: string
}

export interface BoardActivity {
  _id: string
  board: string
  user: string | BoardActivityUser
  action: string
  entityType: "board" | "task" | "column" | "file" | "chat" | "membership" | "timer"
  entityId?: string
  message: string
  metadata?: Record<string, unknown>
  createdAt: string
}

export interface Board {
  _id: string
  name: string
  description?: string
  isPersonal: boolean
  boardType: "personal" | "team" | "supervised" | "classroom"
  owner: string
  members: string[]
  observers: string[]
  supervisors: string[]
  columnManagers: string[]
  columns: BoardColumn[]
  files: BoardFile[]
  workspaceId?: string
  requireApprovalToClose?: boolean
  createdAt: string
  updatedAt: string
}

export interface BoardMember {
  id: string
  name: string
  email: string
  role?: string
  occupation?: string
  profession?: string
  userType?: string
  isSupervisor: boolean
  canManageColumns: boolean
  isObserver?: boolean
}

export interface CreateBoardData {
  name: string
  description?: string
  isPersonal: boolean
  password?: string
  boardType?: "personal" | "team" | "supervised" | "classroom"
  template?: "kanban" | "scrum" | "sales"
  workspaceId?: string
  memberIds?: string[]
  requireApprovalToClose?: boolean
}

export interface BoardCandidate {
  id: string
  name: string
  email: string
}

export interface JoinBoardData {
  boardId: string
  password: string
}

export interface PaginatedResponse<T> {
  data: T[]
  total: number
  hasMore: boolean
  nextCursor: string | null
}

export type WhiteboardItemType = "path" | "rect" | "ellipse" | "diamond" | "line" | "arrow" | "sticky" | "text" | "image" | "task"

export interface WhiteboardItem {
  id: string
  type: WhiteboardItemType
  user?: string
  x: number
  y: number
  w: number
  h: number
  points?: number[]
  stroke?: string
  fill?: string
  strokeWidth?: number
  text?: string
  fontSize?: number
  src?: string
  size?: number
  taskId?: string
  startId?: string | null
  endId?: string | null
}

export interface WhiteboardState {
  items: WhiteboardItem[]
  maxItems: number
  canDraw: boolean
  canClear: boolean
}
