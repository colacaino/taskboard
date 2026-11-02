import { Platform } from "react-native"
import { File, Paths } from "expo-file-system"
import * as Sharing from "expo-sharing"
import { API_URL, ApiError, currentToken } from "./api"

const slug = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 50) || "tarea"

export const shareTaskReport = async (taskId: string, title: string) => {
  const url = `${API_URL}/tasks/${taskId}/report`
  const headers = { Authorization: `Bearer ${currentToken() ?? ""}` }
  const name = `informe-${slug(title)}.pdf`

  if (Platform.OS === "web") {
    const response = await fetch(url, { headers })
    if (!response.ok) throw new ApiError(((await response.json().catch(() => null)) as { error?: string } | null)?.error ?? "No se pudo generar el informe.", response.status)
    const href = URL.createObjectURL(await response.blob())
    const link = document.createElement("a")
    link.href = href
    link.download = name
    link.click()
    setTimeout(() => URL.revokeObjectURL(href), 1000)
    return
  }

  const destination = new File(Paths.cache, name)
  if (destination.exists) destination.delete()
  const file = await File.createDownloadTask(url, destination, { headers }).downloadAsync()
  if (!file) throw new ApiError("La descarga se interrumpió. Inténtalo de nuevo.", 0)
  const start = (await file.text()).slice(0, 200)
  if (!start.startsWith("%PDF")) {
    file.delete()
    let message = "No se pudo generar el informe."
    try {
      message = (JSON.parse(start) as { error?: string }).error ?? message
    } catch {
    }
    throw new ApiError(message, 0)
  }
  if (!(await Sharing.isAvailableAsync())) throw new ApiError("Este teléfono no permite compartir archivos desde la app.", 0)
  await Sharing.shareAsync(file.uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf", dialogTitle: "Compartir informe" })
}
