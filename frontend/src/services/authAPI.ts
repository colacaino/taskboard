import axios from "axios"
import type { RegisterData, LoginData, VerificationData, AuthResponse } from "../types/Auth"

export const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000/api"
export const BASE_URL = import.meta.env.VITE_BASE_URL || API_URL.replace(/\/api\/?$/, "")

export const getFileUrl = (relativeUrl: string): string => {
  if (relativeUrl.startsWith("http")) {
    return relativeUrl
  }
  return `${BASE_URL}${relativeUrl}`
}

const api = axios.create({
  baseURL: API_URL,
  headers: {
    "Content-Type": "application/json",
  },
})

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("token")
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status
    const isAuthRoute = String(error?.config?.url ?? "").startsWith("/auth/")
    if (status === 401 && !isAuthRoute && localStorage.getItem("token")) {
      localStorage.removeItem("token")
      localStorage.removeItem("user")
      window.location.assign("/auth?expired=1")
    }
    return Promise.reject(error)
  },
)

export const authAPI = {
  register: async (userData: RegisterData): Promise<{ message: string; userId: string }> => {
    const response = await api.post("/auth/register", userData)
    return response.data
  },

  verify: async (verificationData: VerificationData): Promise<AuthResponse> => {
    const response = await api.post("/auth/verify", verificationData)
    return response.data
  },

  login: async (loginData: LoginData): Promise<AuthResponse> => {
    const response = await api.post("/auth/login", loginData)
    return response.data
  },

  resendCode: async (email: string): Promise<{ message: string }> => {
    const response = await api.post("/auth/resend-code", { email })
    return response.data
  },

  forgotPassword: async (email: string): Promise<{ message: string }> => {
    const response = await api.post("/auth/forgot-password", { email })
    return response.data
  },

  resetPassword: async (token: string, password: string): Promise<{ message: string }> => {
    const response = await api.post(`/auth/reset-password/${token}`, { password })
    return response.data
  },
}

export default api
