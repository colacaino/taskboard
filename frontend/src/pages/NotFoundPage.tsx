import { Link } from "react-router-dom"
import { useAuth } from "../contexts/AuthContext"
import { Logo, buttonClasses } from "../components/ui"
import { useDocumentTitle } from "../utils/useDocumentTitle"

export const NotFoundPage = () => {
  useDocumentTitle("Página no encontrada")
  const { state } = useAuth()
  return (
    <div className="flex min-h-dvh flex-col bg-canvas px-5 py-6 text-ink">
      <Link to="/" aria-label="TaskBoard, ir al inicio" className="self-start">
        <Logo />
      </Link>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center">
        <p className="text-sm text-muted">Error 404</p>
        <h1 className="mt-1 text-xl font-semibold">Esta página no existe</h1>
        <p className="mt-2 text-sm text-muted">Puede que el enlace esté mal escrito o que el contenido se haya eliminado.</p>
        <Link to={state.isAuthenticated ? "/dashboard" : "/"} className={buttonClasses("primary", "md", "mt-6 self-start")}>
          {state.isAuthenticated ? "Ir a mis tableros" : "Ir al inicio"}
        </Link>
      </main>
    </div>
  )
}
