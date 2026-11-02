import React, { useEffect, useState } from "react"
import { Link, useNavigate, useParams } from "react-router-dom"
import toast from "react-hot-toast"
import { workspaceAPI, type WorkspaceInvitation } from "../services/workspaceAPI"
import { useWorkspace } from "../contexts/WorkspaceContext"
import { useAuth } from "../contexts/AuthContext"
import { getApiErrorMessage } from "../utils/httpError"
import { useDocumentTitle } from "../utils/useDocumentTitle"
import { AuthLayout } from "../components/auth/AuthLayout"
import { Badge, Button, FormError, Spinner, buttonClasses } from "../components/ui"

const ROLE_LABELS: Record<string, string> = {
  workspace_owner: "Dueño",
  workspace_admin: "Administrador",
  member: "Miembro",
  guest: "Invitado",
}

const AcceptInvitationPage: React.FC = () => {
  useDocumentTitle("Invitación")
  const { token } = useParams<{ token: string }>()
  const navigate = useNavigate()
  const { refresh } = useWorkspace()
  const { state } = useAuth()
  const [invitation, setInvitation] = useState<WorkspaceInvitation | null>(null)
  const [loading, setLoading] = useState(true)
  const [accepting, setAccepting] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => {
    if (!token) return
    workspaceAPI
      .getInvitationByToken(token)
      .then(setInvitation)
      .catch(() => setError("El enlace no es válido. Pide a quien te invitó que genere uno nuevo."))
      .finally(() => setLoading(false))
  }, [token])

  const accept = async () => {
    if (!token) return
    setAccepting(true)
    try {
      await workspaceAPI.acceptInvitation(token)
      await refresh()
      toast.success("Te uniste al workspace")
      navigate("/dashboard")
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, "No se pudo aceptar la invitación"))
      setAccepting(false)
    }
  }

  const workspaceName = invitation && typeof invitation.workspace === "object" ? invitation.workspace.name : "un workspace"
  const inviter = invitation && typeof invitation.invitedBy === "object" ? invitation.invitedBy.name : null
  const returnState = { from: `/invitations/${token}`, email: invitation?.email }

  return (
    <AuthLayout>
      {loading && (
        <div className="flex justify-center py-10 text-muted">
          <Spinner className="size-6" label="Verificando invitación" />
        </div>
      )}

      {!loading && !invitation && (
        <>
          <h1 className="text-xl font-semibold">Invitación no encontrada</h1>
          <p className="mt-1.5 text-sm text-muted">{error}</p>
          <Link to="/" className={buttonClasses("secondary", "md", "mt-6 self-start")}>
            Ir al inicio
          </Link>
        </>
      )}

      {!loading && invitation && (
        <>
          <p className="text-sm text-muted">{inviter ? `${inviter} te invitó a` : "Te invitaron a"}</p>
          <h1 className="mt-1 text-xl font-semibold">{workspaceName}</h1>
          <div className="mt-3 flex items-center gap-2 text-xs text-muted">
            Entrarás como <Badge tone="outline">{ROLE_LABELS[invitation.role] ?? invitation.role}</Badge>
          </div>

          <div className="mt-7 flex flex-col gap-3">
            <FormError>{invitation.status === "pending" ? error : null}</FormError>

            {invitation.status === "expired" && (
              <FormError>La invitación expiró. Pide a quien te invitó que te envíe una nueva.</FormError>
            )}
            {invitation.status === "accepted" && (
              <p className="rounded-md bg-ok-soft px-3 py-2 text-sm text-ok">Esta invitación ya se usó.</p>
            )}

            {invitation.status === "pending" &&
              (state.isAuthenticated ? (
                <Button size="lg" className="w-full" loading={accepting} onClick={accept}>
                  Unirme a {workspaceName}
                </Button>
              ) : (
                <>
                  <Link to="/auth?mode=register" state={returnState} className={buttonClasses("primary", "lg", "w-full")}>
                    Crear cuenta y unirme
                  </Link>
                  <Link to="/auth" state={returnState} className={buttonClasses("secondary", "lg", "w-full")}>
                    Ya tengo cuenta
                  </Link>
                </>
              ))}

            {invitation.status !== "pending" && (
              <Link to={state.isAuthenticated ? "/dashboard" : "/"} className={buttonClasses("secondary", "md", "self-start")}>
                {state.isAuthenticated ? "Ir a mis tableros" : "Ir al inicio"}
              </Link>
            )}

            <p className="mt-2 text-2xs text-faint">
              Válida hasta el {new Date(invitation.expiresAt).toLocaleDateString("es", { day: "numeric", month: "long", year: "numeric" })}.
            </p>
          </div>
        </>
      )}
    </AuthLayout>
  )
}

export default AcceptInvitationPage
