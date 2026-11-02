import { useEffect } from "react"

export const useDocumentTitle = (title?: string | null) => {
  useEffect(() => {
    document.title = title ? `${title} | TaskBoard` : "TaskBoard"
  }, [title])
}
