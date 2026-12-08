export interface User {
  id: string
  name: string
  email: string
  role: "member" | "superadmin"
  occupation?: string
  organization?: string
}

export interface BoardColumn {
  key: string
  name: string
  order: number
  color?: string
  isDoneColumn: boolean
  requiresEvidence?: boolean
}

type Ref = string | { _id: string; name?: string }

export interface Board {
  _id: string
  name: string
  description?: string
  isPersonal: boolean
  boardType: "personal" | "team" | "supervised" | "classroom"
  owner: Ref
  members: Ref[]
  observers: Ref[]
  supervisors: Ref[]
  columns: BoardColumn[]
  requireApprovalToClose?: boolean
  updatedAt: string
}

export interface BoardMember {
  id: string
  name: string
  email: string
  isSupervisor: boolean
  canManageColumns: boolean
  isObserver: boolean
}

export interface Capture {
  source: "camera" | "gallery" | "upload"
  takenAt?: string
  latitude?: number
  longitude?: number
  accuracy?: number
  mocked?: boolean
}

export interface Attachment {
  _id: string
  name: string
  url: string
  description?: string
  mimeType?: string
  size?: number
  uploadedBy: string
  createdAt: string
  kind: "support" | "evidence"
  capture?: Capture
}

export interface ChecklistItem {
  _id?: string
  label: string
  done: boolean
}

export interface Comment {
  _id: string
  text: string
  author: string | { _id: string; name: string }
  createdAt: string
}

export type ReviewStatus = "none" | "pending" | "approved" | "rejected"

export interface ClientReview {
  status: "pending" | "approved" | "rejected"
  clientName: string
  requestedAt: string
  decidedBy?: string
  comment?: string
  decidedAt?: string
}

export interface WorkSession {
  _id: string
  user: string
  startedAt: string
  endedAt?: string | null
  minutes: number
}

export type BlockKind = "material" | "dependency" | "decision" | "other"

export interface TaskBlock {
  kind: BlockKind
  reason: string
  since: string
  by: string
  helper?: string
}

export interface Task {
  _id: string
  title: string
  description: string
  status: string
  priority: "low" | "medium" | "high"
  board: string
  order: number
  dueDate?: string
  tags: string[]
  assignees: string[]
  createdBy?: string
  responsible?: string | null
  workSessions?: WorkSession[]
  startedAt?: string
  completedAt?: string | null
  reviewRequestedAt?: string
  reviewedAt?: string
  reviewedBy?: string
  reviewNote?: string
  blocked?: TaskBlock | null
  evidenceHint?: string
  checklist: ChecklistItem[]
  evidence: Attachment[]
  attachments: Attachment[]
  comments?: Comment[]
  timeEstimate?: number
  timeSpent?: number
  timerStartTime?: string | null
  reviewStatus?: ReviewStatus
  clientReview?: ClientReview
  dependsOn?: string[]
  createdAt?: string
  updatedAt: string
}

export interface Notification {
  _id: string
  title: string
  message: string
  kind: "info" | "success" | "warning" | "admin"
  isRead: boolean
  entityType?: string
  entityId?: string
  createdAt: string
  sentBy?: { _id: string; name: string } | null
}

export interface BoardSummary {
  summary: {
    headline: string
    progress: string
    highlights: string[]
    risks: { title: string; detail: string; taskIds: string[] }[]
    nextSteps: string[]
  }
  cached: boolean
  generatedAt: string
  engine: string
  provider: "local" | "ollama" | "anthropic"
  quota: { limit: number; remaining: number } | null
}

export const refId = (ref: Ref) => (typeof ref === "string" ? ref : ref._id)

export interface BoardInsights {
  generatedAt: string
  totals: { tasks: number; open: number; done: number; overdue: number; unassigned: number }
  flow: { weeks: { start: string; created: number; finished: number }[]; finished30: number; finishedPrevious30: number; leadTimeDays: number | null; leadTimePreviousDays: number | null }
  review: { approved: number; rejected: number; rejectionRate: number | null; medianHours: number | null; waiting: { _id: string; title: string; days: number }[]; waitingCount: number }
  columns: { key: string; name: string; isDone: boolean; count: number; medianDays: number | null; oldest: { _id: string; title: string; days: number }[] }[]
  bottleneck: string | null
  workload: { _id: string; name: string; open: number; overdue: number; inReview: number; heavy: boolean }[]
  evidence: { required: number; requiredWithEvidence: number; doneWithEvidence: number; photos: number; fromField: number; withLocation: number; mocked: number }
  client: { pending: number; approved: number; rejected: number }
}
