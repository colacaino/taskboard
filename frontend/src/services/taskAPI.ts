import api from "./authAPI"
import type { Task, CreateTaskData, UpdateTaskData } from "../types/Task"

export const taskAPI = {
  getBoardTasks: async (boardId: string): Promise<Task[]> => {
    const response = await api.get(`/tasks/board/${boardId}`)
    return response.data
  },

  getMyTasks: async (): Promise<Task[]> => {
    const response = await api.get("/tasks/my-tasks")
    return response.data
  },

  create: async (boardId: string, taskData: CreateTaskData): Promise<Task> => {
    const response = await api.post(`/tasks/board/${boardId}`, taskData)
    return response.data
  },

  update: async (id: string, taskData: UpdateTaskData): Promise<Task> => {
    const response = await api.put(`/tasks/${id}`, taskData)
    return response.data
  },

  delete: async (id: string): Promise<void> => {
    await api.delete(`/tasks/${id}`)
  },

  reorder: async (boardId: string, columnKey: string, orderedIds: string[]): Promise<void> => {
    await api.post("/tasks/reorder", { boardId, columnKey, orderedIds })
  },

  uploadEvidence: async (taskId: string, file: File, description?: string): Promise<Task> => {
    const form = new FormData()
    form.append("file", file)
    if (description) {
      form.append("description", description)
    }
    const response = await api.post(`/tasks/${taskId}/evidence`, form, {
      headers: { "Content-Type": "multipart/form-data" },
    })
    return response.data.task
  },

  uploadAttachment: async (taskId: string, file: File): Promise<Task> => {
    const form = new FormData()
    form.append("file", file)
    const response = await api.post(`/tasks/${taskId}/attachments`, form, {
      headers: { "Content-Type": "multipart/form-data" },
    })
    return response.data.task
  },

  toggleTimer: async (taskId: string): Promise<Task> => {
    const response = await api.post(`/tasks/${taskId}/timer`)
    return response.data
  },

  addComment: async (taskId: string, text: string): Promise<Task> => {
    const response = await api.post(`/tasks/${taskId}/comments`, { text })
    return response.data
  },

  deleteComment: async (taskId: string, commentId: string): Promise<Task> => {
    const response = await api.delete(`/tasks/${taskId}/comments/${commentId}`)
    return response.data
  },

  requestReview: async (taskId: string): Promise<Task> => {
    const response = await api.post(`/tasks/${taskId}/review`)
    return response.data
  },

  approve: async (taskId: string): Promise<Task> => {
    const response = await api.post(`/tasks/${taskId}/approve`)
    return response.data
  },

  reject: async (taskId: string): Promise<Task> => {
    const response = await api.post(`/tasks/${taskId}/reject`)
    return response.data
  },

  addDependency: async (taskId: string, dependsOnId: string): Promise<Task> => {
    const response = await api.post(`/tasks/${taskId}/dependencies`, { dependsOnId })
    return response.data
  },

  removeDependency: async (taskId: string, dependencyId: string): Promise<Task> => {
    const response = await api.delete(`/tasks/${taskId}/dependencies/${dependencyId}`)
    return response.data
  },
}

export default api
