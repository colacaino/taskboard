import axios from "axios"

type ApiErrorPayload = {
  error?: string
  message?: string
  requiresVerification?: boolean
}

export const getApiErrorMessage = (error: unknown, fallback: string): string => {
  if (axios.isAxiosError<ApiErrorPayload>(error)) {
    const payload = error.response?.data
    if (payload?.error) return payload.error
    if (payload?.message) return payload.message
    if (!error.response) return "No pudimos conectar con TaskBoard, así que el cambio no se guardó. Revisa tu conexión e inténtalo de nuevo."
  }

  if (error instanceof Error && error.message) {
    return error.message
  }

  return fallback
}

export const getApiErrorStatus = (error: unknown): number | undefined => {
  if (!axios.isAxiosError(error)) return undefined
  return error.response?.status
}

export const getApiErrorPayload = (error: unknown): ApiErrorPayload | undefined => {
  if (!axios.isAxiosError<ApiErrorPayload>(error)) return undefined
  return error.response?.data
}
