import api from "./authAPI"
import type { AppNotification } from "../types/Auth"

export const notificationAPI = {
  list: async (): Promise<AppNotification[]> => {
    const response = await api.get("/notifications")
    return response.data
  },

  markAsRead: async (id: string): Promise<AppNotification> => {
    const response = await api.post(`/notifications/${id}/read`)
    return response.data
  },

  markAllAsRead: async (): Promise<{ message: string; count: number }> => {
    const response = await api.post("/notifications/read-all")
    return response.data
  },
}
