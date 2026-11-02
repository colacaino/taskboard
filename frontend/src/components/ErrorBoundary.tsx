import { Component, type ErrorInfo, type ReactNode } from "react"
import { Button } from "./ui"

interface State {
  error: Error | null
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Error no controlado en la interfaz", error, info.componentStack)
  }

  render() {
    if (!this.state.error) return this.props.children

    const staleChunk = /Failed to fetch dynamically imported module|Loading chunk/i.test(this.state.error.message)

    return (
      <div role="alert" className="grid min-h-dvh place-items-center bg-canvas px-5 text-ink">
        <div className="max-w-md">
          <h1 className="text-xl font-semibold">{staleChunk ? "Hay una versión nueva de TaskBoard" : "Algo falló al mostrar esta pantalla"}</h1>
          <p className="mt-2 text-sm text-muted">
            {staleChunk ? "Recarga la página para usarla." : "Tus datos están a salvo. Recarga la página; si vuelve a pasar, escríbenos indicando qué estabas haciendo."}
          </p>
          <div className="mt-6 flex gap-2">
            <Button onClick={() => window.location.reload()}>Recargar</Button>
            {!staleChunk && (
              <Button variant="secondary" onClick={() => window.location.assign("/dashboard")}>
                Ir a mis tableros
              </Button>
            )}
          </div>
        </div>
      </div>
    )
  }
}
