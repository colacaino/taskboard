import type React from "react"
import { useState } from "react"
import { authAPI } from "../../services/authAPI"
import { getApiErrorMessage } from "../../utils/httpError"
import { Button, Field, FormError, Input } from "../ui"

export const ForgotPasswordForm: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const [email, setEmail] = useState("")
  const [loading, setLoading] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email.trim()) return setError("Escribe el correo de tu cuenta")
    setLoading(true)
    setError(null)
    try {
      await authAPI.forgotPassword(email.trim())
      setSent(true)
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, "No se pudo enviar el enlace"))
    } finally {
      setLoading(false)
    }
  }

  if (sent) {
    return (
      <div className="flex flex-col gap-4">
        <p className="rounded-md border border-line bg-surface px-4 py-3 text-sm">
          Si <span className="font-medium">{email.trim()}</span> tiene una cuenta, recibirás un enlace para elegir una contraseña nueva. Caduca en una
          hora.
        </p>
        <Button variant="secondary" onClick={onBack} className="w-full">
          Volver a iniciar sesión
        </Button>
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
      <FormError>{error}</FormError>
      <Field label="Correo">
        {(props) => <Input {...props} type="email" autoComplete="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />}
      </Field>
      <Button type="submit" size="lg" loading={loading} className="w-full">
        Enviar enlace
      </Button>
      <button type="button" onClick={onBack} className="text-sm text-muted hover:text-ink">
        Volver a iniciar sesión
      </button>
    </form>
  )
}
