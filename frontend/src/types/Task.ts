export interface ChecklistItem {
  _id?: string
  label: string
  done: boolean
}

export interface TaskComment {
  _id: string
  text: string
  author: string | { _id: string; name: string; email: string; role?: string }
  createdAt: string
  updatedAt: string
}

export interface EvidenceCapture {
  source: "camera" | "gallery" | "upload"
  takenAt?: string
  latitude?: number
  longitude?: number
  accuracy?: number
  mocked?: boolean
}

export interface TaskAttachment {
  _id: string
  name: string
  url: string
  description?: string
  mimeType?: string
  size?: number
  uploadedBy: string
  createdAt: string
  kind: "support" | "evidence"
  capture?: EvidenceCapture
}

export interface ClientReview {
  status: "pending" | "approved" | "rejected"
  clientName: string
  requestedBy: string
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
  adjustedBy?: string
  adjustedAt?: string
  originalMinutes?: number
  adjustReason?: string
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
  createdBy: string
  order: number
  dueDate?: string
  tags: string[]
  assignees: string[]
  responsible?: string | null
  responsibleSince?: string
  workSessions?: WorkSession[]
  startedAt?: string
  completedAt?: string | null
  reviewRequestedAt?: string
  reviewedAt?: string
  reviewNote?: string
  blocked?: TaskBlock | null
  evidenceHint?: string
  checklist: ChecklistItem[]
  evidence: TaskAttachment[]
  attachments: TaskAttachment[]
  comments?: TaskComment[]
  timeEstimate?: number
  timeSpent?: number
  timerStartTime?: string | null
  reviewStatus?: "none" | "pending" | "approved" | "rejected"
  reviewedBy?: string
  clientReview?: ClientReview
  dependsOn?: string[]
  createdAt: string
  updatedAt: string
}

export interface CreateTaskData {
  title: string
  description: string
  priority: "low" | "medium" | "high"
  status?: string
  dueDate?: string
  tags?: string[]
  assignees?: string[]
  responsible?: string | null
  evidenceHint?: string
  checklist?: ChecklistItem[]
  timeEstimate?: number
  timeSpent?: number
  timerStartTime?: string | null
}

export interface UpdateTaskData {
  title?: string
  description?: string
  priority?: "low" | "medium" | "high"
  status?: string
  dueDate?: string
  tags?: string[]
  assignees?: string[]
  responsible?: string | null
  evidenceHint?: string
  checklist?: ChecklistItem[]
  timeEstimate?: number
  timeSpent?: number
  order?: number
}
