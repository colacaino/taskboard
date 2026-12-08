export interface User {
  id: string
  name: string
  email: string
  role?: "member" | "superadmin" | "student" | "teacher"
  userType?: "student" | "professional" | "entrepreneur" | "manager" | "freelancer" | "other"
  profession?: string
  occupation?: string
  organization?: string
  phone?: string
  city?: string
  bio?: string
  isVerified?: boolean
  isActive?: boolean
  emailNotifications?: boolean
  createdAt?: string
  updatedAt?: string
  lastLoginAt?: string
}

export interface AuthResponse {
  token: string
  user: User
  message?: string
}

export interface RegisterData {
  name: string
  email: string
  password: string
  userType: "student" | "professional" | "entrepreneur" | "manager" | "freelancer" | "other"
  profession?: string
  occupation?: string
  organization?: string
  phone?: string
  city?: string
  bio?: string
  invitationToken?: string
}

export interface LoginData {
  email: string
  password: string
}

export interface VerificationData {
  email: string
  code: string
}
export interface ResendCodeData {
  email: string
}

export interface AdminOverview {
  totalUsers: number
  activeUsers: number
  verifiedUsers: number
  totalBoards: number
  totalTasks: number
  unreadNotifications: number
}

export interface AdminUserPayload {
  name: string
  email: string
  password: string
  role?: "member" | "superadmin"
  userType: "student" | "professional" | "entrepreneur" | "manager" | "freelancer" | "other"
  profession?: string
  occupation?: string
  organization?: string
  phone?: string
  city?: string
  bio?: string
  isVerified?: boolean
  isActive?: boolean
}

export interface AppNotification {
  _id: string
  user: string
  sentBy:
    | string
    | {
        _id: string
        name: string
        email: string
      }
  title: string
  message: string
  kind: "info" | "warning" | "success" | "admin"
  entityType?: "task" | "board" | "comment"
  entityId?: string
  isRead: boolean
  createdAt: string
  updatedAt: string
}

export interface AdminUserBoardSummary {
  id: string
  boardType: "personal" | "team" | "supervised"
  privacy: "private" | "shared"
  isOwner: boolean
  isSupervisor: boolean
  isObserver: boolean
  memberCount: number
  createdAt: string
  updatedAt: string
}

export interface AdminUserActivityItem {
  id: string
  action: string
  createdAt: string
}

export interface AdminUserDetail {
  user: User
  stats: {
    boards: number
    sharedBoards: number
    privateBoards: number
    tasks: number
    unreadNotifications: number
    recentActivity: number
  }
  boards: AdminUserBoardSummary[]
  activity: AdminUserActivityItem[]
}
