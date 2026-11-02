import React, { useEffect, useState } from "react"
import { Link, useNavigate, useParams } from "react-router-dom"
import toast from "react-hot-toast"
import { useAuth } from "../contexts/AuthContext"
import { useWorkspace } from "../contexts/WorkspaceContext"
import { AuthLayout } from "../components/auth/AuthLayout"
import { Button, FormError, Spinner, buttonClasses } from "../components/ui"
import { adminAPI, type CompanyInvitationPreview } from "../services/adminAPI"
import { getApiErrorMessage } from "../utils/httpError"
import { useDocumentTitle } from "../utils/useDocumentTitle"

const longDate = (iso: string) => new Date(iso).toLocaleDateString("es", { day: "numeric", month: "long", year: "numeric" })

const CLOSED_MESSAGES: Record<string, string> = {
  expired: "Esta invitación venció. Pide una nueva a quien te invitó.",
  revoked: "Esta invitación fue revocada. Pide una nueva a quien te invitó.",
}

const CompanyInvitationPage: React.FC = () => {
  useDocumentTitle("Invitación a TaskBoard")
  const { token } = useParams<{ token: string }>()
  const navigate = useNavigate()
  const { state, logout } = useAuth()
  const { refresh } = useWorkspace()
  const [invitation, setInvitation] = useState<CompanyInvitationPreview | null>(null)
  const [loading, setLoading] = useState(true)
  const [accepting, setAccepting] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => {
    if (!token) return
    adminAPI
      .getCompanyInvitation(token)
      .then(setInvitation)
      .catch((err: unknown) => setError(getApiErrorMessage(err, "No se pudo abrir la invitación. Revisa tu conexión e inténtalo de nuevo.")))
      .finally(() => setLoading(false))
  }, [token])

  const accept = async () => {
    if (!token) return
    setAccepting(true)
    setError("")
    try {
      const { workspaceId } = await adminAPI.acceptCompanyInvitation(token)
      localStorage.setItem("activeWorkspaceId", workspaceId)
      await refresh()
      toast.success("Invitación aceptada. Ya puedes invitar a tu equipo.")
      navigate("/workspace/settings")
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, "No se pudo aceptar la invitación. Inténtalo de nuevo."))
      setAccepting(false)
    }
  }

  const returnState = { from: `/empresa/${token}`, email: invitation?.contactEmail }
  const wrongAccount = Boolean(state.isAuthenticated && invitation && state.user?.email !== invitation.contactEmail)

  return (
    <AuthLayout>
      {loading && (
        <div className="flex justify-center py-10 text-muted">
          <Spinner className="size-6" label="Verificando invitación" />
        </div>
      )}

      {!loading && !invitation && (
        <>
          <h1 className="text-xl font-semibold">No se pudo abrir la invitación</h1>
          <p className="mt-1.5 text-sm text-muted">{error}</p>
          <Link to="/" className={buttonClasses("secondary", "md", "mt-6 self-start")}>
            Ir al inicio
          </Link>
        </>
      )}

      {!loading && invitation && (
        <>
          <p className="text-sm text-muted">{invitation.contactName ? `${invitation.contactName.split(" ")[0]}, te invitamos a probar TaskBoard en` : "Te invitamos a probar TaskBoard en"}</p>
          <h1 className="mt-1 text-xl font-semibold">{invitation.companyName}</h1>

          <dl className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-md border border-line bg-line text-sm">
            <div className="bg-surface p-3">
              <dt className="text-2xs text-muted">Duración</dt>
              <dd className="mt-0.5 font-medium">{invitation.pilotDays} días</dd>
            </div>
            <div className="bg-surface p-3">
              <dt className="text-2xs text-muted">Equipo</dt>
              <dd className="mt-0.5 font-medium">Hasta {invitation.maxMembers} personas</dd>
            </div>
            <div className="col-span-2 bg-surface p-3">
              <dt className="text-2xs text-muted">Costo</dt>
              <dd className="mt-0.5 font-medium">Sin costo y sin tarjeta</dd>
            </div>
          </dl>

          <div className="mt-6 flex flex-col gap-3">
            {invitation.status === "accepted" && !state.isAuthenticated && <p className="rounded-md bg-ok-soft px-3 py-2 text-sm text-ok">Esta invitación ya se aceptó. Inicia sesión para entrar.</p>}
            {CLOSED_MESSAGES[invitation.status] && <FormError>{CLOSED_MESSAGES[invitation.status]}</FormError>}
            <FormError>{error || null}</FormError>

            {wrongAccount && (
              <>
                <FormError>
                  {`Entraste como ${state.user?.email}, y esta invitación es para ${invitation.contactEmail}.`}
                </FormError>
                <Button variant="secondary" onClick={logout}>
                  Cerrar sesión y cambiar de cuenta
                </Button>
              </>
            )}

            {!wrongAccount && state.isAuthenticated && (invitation.status === "pending" || invitation.status === "accepted") && (
              <Button size="lg" className="w-full" loading={accepting} onClick={accept}>
                {invitation.status === "accepted" ? `Entrar a ${invitation.companyName}` : `Aceptar e iniciar el piloto`}
              </Button>
            )}

            {!state.isAuthenticated && invitation.status === "pending" && (
              <>
                <Link to="/auth?mode=register" state={returnState} className={buttonClasses("primary", "lg", "w-full")}>
                  Crear cuenta y aceptar
                </Link>
                <Link to="/auth" state={returnState} className={buttonClasses("secondary", "lg", "w-full")}>
                  Ya tengo cuenta
                </Link>
              </>
            )}

            {!state.isAuthenticated && invitation.status === "accepted" && (
              <Link to="/auth" state={returnState} className={buttonClasses("primary", "lg", "w-full")}>
                Iniciar sesión
              </Link>
            )}

            {invitation.status === "pending" && (
              <p className="mt-1 text-2xs text-faint">
                Solo funciona con {invitation.contactEmail} y es válida hasta el {longDate(invitation.expiresAt)}. Al aceptar, aceptas los{" "}
                <Link to="/terminos" target="_blank" className="underline underline-offset-2 hover:text-ink">
                  términos del servicio
                </Link>{" "}
                y la{" "}
                <Link to="/privacidad" target="_blank" className="underline underline-offset-2 hover:text-ink">
                  política de privacidad
                </Link>
                .
              </p>
            )}
          </div>
        </>
      )}
    </AuthLayout>
  )
}

export default CompanyInvitationPage
