import type React from "react"
import { useEffect, useState } from "react"
import { useLocation, useSearchParams } from "react-router-dom"
import toast from "react-hot-toast"
import { LoginForm } from "./LoginForm"
import { RegisterForm } from "./RegisterForm"
import { VerificationForm } from "./VerificationForm"
import { ForgotPasswordForm } from "./ForgotPasswordForm"
import { AuthLayout } from "./AuthLayout"
import { OAuthButtons } from "./OAuthButtons"
import { FormError } from "../ui"
import { useRegistrationOpen } from "../../services/publicConfig"
import { useDocumentTitle } from "../../utils/useDocumentTitle"

type AuthView = "login" | "register" | "verify" | "forgot_password"

const OAUTH_ERRORS: Record<string, string> = {
  invitation_required: "Por ahora se entra solo con invitación, y esa cuenta no tiene una. Si te invitaron, abre el enlace y usa la cuenta de ese correo.",
  email_unverified: "Tu proveedor no confirma que ese correo sea tuyo. Pide una invitación y crea la cuenta con tu correo y una contraseña.",
  disabled: "Esta cuenta fue desactivada. Escríbele a quien administra TaskBoard.",
  cancelled: "Cancelaste el inicio de sesión. Puedes intentarlo de nuevo.",
  failed: "No se pudo iniciar sesión con ese servicio. Inténtalo de nuevo.",
}

const HEADINGS: Record<AuthView, { title: string; body: string }> = {
  login: { title: "Inicia sesión", body: "Continúa donde lo dejaste." },
  register: { title: "Crea tu cuenta", body: "Gratis para tableros personales y equipos de hasta 5 personas." },
  verify: { title: "Revisa tu correo", body: "" },
  forgot_password: { title: "Recupera tu contraseña", body: "Te enviaremos un enlace para elegir una nueva." },
}

export const AuthPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams()
  const [view, setView] = useState<AuthView>(searchParams.get("mode") === "register" ? "register" : "login")
  const [emailToVerify, setEmailToVerify] = useState("")
  const location = useLocation()
  const registrationOpen = useRegistrationOpen()
  const returnState = location.state as { from?: string; email?: string } | null
  const invitationToken = returnState?.from?.match(/^\/(?:empresa|invitations)\/([^/]+)$/)?.[1]
  const closed = registrationOpen === false && !invitationToken
  const oauthError = searchParams.get("oauth_error")

  useEffect(() => {
    if (searchParams.get("expired")) {
      toast("Tu sesión expiró. Vuelve a iniciar sesión.", { id: "session-expired" })
      setSearchParams({}, { replace: true })
    }
  }, [searchParams, setSearchParams])

  const goToVerify = (email: string) => {
    setEmailToVerify(email)
    setView("verify")
  }

  const heading =
    view === "register" && closed
      ? { title: "Acceso solo con invitación", body: "Por ahora TaskBoard funciona solo con invitación. Si te enviaron un enlace, ábrelo y crea tu cuenta desde ahí." }
      : view === "register" && invitationToken
        ? { title: "Crea tu cuenta", body: "Después podrás aceptar la invitación." }
        : HEADINGS[view]
  useDocumentTitle(heading.title)

  return (
    <AuthLayout>
      <h1 className="text-xl font-semibold">{heading.title}</h1>
      {view === "verify" ? (
        <p className="mt-1.5 text-sm text-muted">
          Enviamos un código de 6 dígitos a <span className="font-medium text-ink">{emailToVerify}</span>.
        </p>
      ) : (
        <p className="mt-1.5 text-sm text-muted">{heading.body}</p>
      )}

      <div className="mt-7">
        {oauthError && (
          <div className="mb-5">
            <FormError>{OAUTH_ERRORS[oauthError] ?? OAUTH_ERRORS.failed}</FormError>
          </div>
        )}
        {(view === "login" || (view === "register" && !closed)) && <OAuthButtons returnTo={returnState?.from} invitationToken={invitationToken} />}
        {view === "login" && (
          <LoginForm onSwitchToRegister={() => setView("register")} onNeedVerification={goToVerify} onForgotPassword={() => setView("forgot_password")} />
        )}
        {view === "register" && closed && (
          <p className="text-center text-sm text-muted">
            ¿Ya tienes cuenta?{" "}
            <button type="button" onClick={() => setView("login")} className="font-medium text-ink underline underline-offset-2">
              Inicia sesión
            </button>
          </p>
        )}
        {view === "register" && !closed && (
          <RegisterForm onSuccess={goToVerify} onSwitchToLogin={() => setView("login")} invitationToken={invitationToken} invitedEmail={invitationToken ? returnState?.email : undefined} />
        )}
        {view === "verify" && <VerificationForm email={emailToVerify} onBack={() => setView("login")} />}
        {view === "forgot_password" && <ForgotPasswordForm onBack={() => setView("login")} />}
      </div>
    </AuthLayout>
  )
}
