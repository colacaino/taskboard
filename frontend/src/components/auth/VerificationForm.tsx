import type React from "react"
import { useEffect, useState } from "react"
import { authAPI } from "../../services/authAPI"
import { useAuth } from "../../contexts/AuthContext"
import { getApiErrorMessage } from "../../utils/httpError"
import { Button, FormError, Input } from "../ui"

interface VerificationFormProps {
  email: string
  onBack: () => void
}

const RESEND_SECONDS = 30

export const VerificationForm: React.FC<VerificationFormProps> = ({ email, onBack }) => {
  const [code, setCode] = useState("")
  const [loading, setLoading] = useState(false)
  const [resending, setResending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [timeLeft, setTimeLeft] = useState(RESEND_SECONDS)
  const { login } = useAuth()

  useEffect(() => {
    if (timeLeft <= 0) return
    const timer = setTimeout(() => setTimeLeft((value) => value - 1), 1000)
    return () => clearTimeout(timer)
  }, [timeLeft])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (code.length !== 6) return setError("El código tiene 6 dígitos")

    setLoading(true)
    setError(null)
    try {
      const response = await authAPI.verify({ email, code })
      login(response.user, response.token)
    } catch (error: unknown) {
      setError(getApiErrorMessage(error, "El código no es válido o expiró"))
      setLoading(false)
    }
  }

  const resend = async () => {
    setResending(true)
    setError(null)
    try {
      await authAPI.resendCode(email)
      setNotice("Te enviamos un código nuevo.")
      setTimeLeft(RESEND_SECONDS)
      setCode("")
    } catch (error: unknown) {
      setError(getApiErrorMessage(error, "No se pudo reenviar el código"))
    } finally {
      setResending(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <FormError>{error}</FormError>
      {notice && !error && <p className="rounded-md bg-ok-soft px-3 py-2 text-xs text-ok">{notice}</p>}
      <label className="flex flex-col gap-1.5">
        <span className="text-xs font-medium">Código de verificación</span>
        <Input
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          maxLength={6}
          value={code}
          onChange={(e) => {
            setCode(e.target.value.replace(/\D/g, "").slice(0, 6))
            setError(null)
          }}
          className="h-12 text-center text-xl font-semibold tracking-[0.5em] tabular-nums"
          placeholder="••••••"
        />
      </label>
      <Button type="submit" size="lg" loading={loading} disabled={code.length !== 6} className="w-full">
        Verificar y entrar
      </Button>
      <div className="flex items-center justify-between text-sm">
        <button type="button" onClick={onBack} className="text-muted hover:text-ink">
          Usar otro correo
        </button>
        {timeLeft > 0 ? (
          <span className="text-muted tabular-nums">Reenviar en {timeLeft} s</span>
        ) : (
          <button type="button" onClick={resend} disabled={resending} className="font-medium underline underline-offset-2 disabled:opacity-50">
            Reenviar código
          </button>
        )}
      </div>
      <p className="text-xs text-faint">¿No llega? Revisa la carpeta de spam. El código caduca a los 10 minutos.</p>
    </form>
  )
}
