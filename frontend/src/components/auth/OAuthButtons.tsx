import { API_URL } from "../../services/authAPI"
import { useOAuthProviders } from "../../services/publicConfig"
import { buttonClasses } from "../ui"

const GoogleMark = () => (
  <svg viewBox="0 0 18 18" aria-hidden className="size-4">
    <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92a8.8 8.8 0 0 0 2.68-6.62z" />
    <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.83.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18z" />
    <path fill="#FBBC05" d="M3.97 10.72A5.4 5.4 0 0 1 3.68 9c0-.6.1-1.18.29-1.72V4.95H.96A9 9 0 0 0 0 9c0 1.45.35 2.83.96 4.05l3.01-2.33z" />
    <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.59A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z" />
  </svg>
)

const MicrosoftMark = () => (
  <svg viewBox="0 0 18 18" aria-hidden className="size-4">
    <path fill="#F25022" d="M0 0h8.5v8.5H0z" />
    <path fill="#7FBA00" d="M9.5 0H18v8.5H9.5z" />
    <path fill="#00A4EF" d="M0 9.5h8.5V18H0z" />
    <path fill="#FFB900" d="M9.5 9.5H18V18H9.5z" />
  </svg>
)

export const OAuthButtons = ({ returnTo, invitationToken }: { returnTo?: string; invitationToken?: string }) => {
  const providers = useOAuthProviders()
  if (!providers.google && !providers.microsoft) return null

  const startUrl = (provider: string) => {
    const params = new URLSearchParams({ client: "web" })
    if (returnTo) params.set("returnTo", returnTo)
    if (invitationToken) params.set("invitation", invitationToken)
    return `${API_URL}/oauth/${provider}/start?${params}`
  }

  return (
    <div className="mb-5 flex flex-col gap-2">
      {providers.google && (
        <a href={startUrl("google")} className={buttonClasses("secondary", "lg", "w-full gap-2")}>
          <GoogleMark />
          Continuar con Google
        </a>
      )}
      {providers.microsoft && (
        <a href={startUrl("microsoft")} className={buttonClasses("secondary", "lg", "w-full gap-2")}>
          <MicrosoftMark />
          Continuar con Microsoft
        </a>
      )}
      <p className="mt-2 flex items-center gap-3 text-2xs text-faint">
        <span aria-hidden className="h-px flex-1 bg-line" />o con tu correo
        <span aria-hidden className="h-px flex-1 bg-line" />
      </p>
    </div>
  )
}
