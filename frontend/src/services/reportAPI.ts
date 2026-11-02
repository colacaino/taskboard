import api from "./authAPI"

export type ReportScope = "evidence" | "approved" | "all"

const download = async (url: string, params: Record<string, string> | undefined, fallbackName: string) => {
  const response = await api.get(url, { params, responseType: "blob" })
  const header = String(response.headers["content-disposition"] ?? "")
  const name = header.match(/filename="([^"]+)"/)?.[1] ?? fallbackName
  const href = URL.createObjectURL(response.data as Blob)
  const link = document.createElement("a")
  link.href = href
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(href), 1000)
}

export const reportErrorMessage = async (error: unknown, fallback: string) => {
  const data = (error as { response?: { data?: unknown } })?.response?.data
  if (data instanceof Blob) {
    try {
      return (JSON.parse(await data.text()) as { error?: string }).error ?? fallback
    } catch {
      return fallback
    }
  }
  return fallback
}

export const reportAPI = {
  task: (taskId: string) => download(`/tasks/${taskId}/report`, undefined, "informe-tarea.pdf"),
  board: (boardId: string, options: { scope: ReportScope; from?: string; to?: string }) =>
    download(
      `/boards/${boardId}/report`,
      Object.fromEntries(Object.entries(options).filter(([, value]) => Boolean(value))) as Record<string, string>,
      "informe-evidencias.pdf",
    ),
}
