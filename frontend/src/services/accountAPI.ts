import api from "./authAPI"
import type { User } from "../types/Auth"

export type ProfileUpdate = Partial<Pick<User, "name" | "occupation" | "organization" | "profession" | "city" | "phone" | "bio" | "emailNotifications">>

export const accountAPI = {
  me: async (): Promise<User> => (await api.get("/account/me")).data,
  update: async (data: ProfileUpdate): Promise<User> => (await api.patch("/account/me", data)).data,
  changePassword: async (currentPassword: string, newPassword: string): Promise<{ token: string }> =>
    (await api.post("/account/password", { currentPassword, newPassword })).data,
}
