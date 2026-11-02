import type React from "react"
import { useEffect, useRef, useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import { useAuth } from "../../contexts/AuthContext"
import api from "../../services/authAPI"
import type { AuthResponse } from "../../types/Auth"
import { getApiErrorMessage } from "../../utils/httpError"
import { useDocumentTitle } from "../../utils/useDocumentTitle"
import { Spinner, buttonClasses } from "../ui"
import { AuthLayout } from "./AuthLayout"

export const OAuthCallbackPage: React.FC = () => {
  useDocumentTitle("Iniciando sesión")
  const { login } = useAuth()
  const navigate = useNavigate()
  const [error, setError] = useState<string | null>(null)
  const started = useRef(false)

  useEffect(() => {
    if (started.current) return
    started.current = true
    const params = new URLSearchParams(window.location.hash.slice(1))
    const code = params.get("code")
    const returnTo = params.get("returnTo")
    window.history.replaceState(null, "", window.location.pathname)
    if (!code) {
      setError("El enlace para iniciar sesión no es válido. Inténtalo de nuevo.")
      return
    }
    api
      .post<AuthResponse>("/oauth/exchange", { code })
      .then(({ data }) => {
        login(data.user, data.token)
        navigate(returnTo && /^\/[^/\\]/.test(returnTo) ? returnTo : "/dashboard", { replace: true })
      })
      .catch((err: unknown) => setError(getApiErrorMessage(err, "No se pudo iniciar sesión. Inténtalo de nuevo.")))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <AuthLayout>
      {error ? (
        <>
          <h1 className="text-xl font-semibold">No se pudo iniciar sesión</h1>
          <p className="mt-1.5 text-sm text-muted">{error}</p>
          <Link to="/auth" className={buttonClasses("secondary", "md", "mt-6 self-start")}>
            Volver a iniciar sesión
          </Link>
        </>
      ) : (
        <div className="flex justify-center py-10 text-muted">
          <Spinner className="size-6" label="Iniciando sesión" />
        </div>
      )}
    </AuthLayout>
  )
}
