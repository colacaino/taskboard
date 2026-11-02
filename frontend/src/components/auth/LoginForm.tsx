import type React from "react"
import { useState } from "react"
import { authAPI } from "../../services/authAPI"
import { useAuth } from "../../contexts/AuthContext"
import { getApiErrorMessage, getApiErrorPayload } from "../../utils/httpError"
import { Button, Field, FormError, Input } from "../ui"
import { PasswordInput } from "./PasswordInput"

interface LoginFormProps {
  onSwitchToRegister: () => void
  onNeedVerification: (email: string) => void
  onForgotPassword?: () => void
}

export const LoginForm: React.FC<LoginFormProps> = ({ onSwitchToRegister, onNeedVerification, onForgotPassword }) => {
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { login } = useAuth()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email.trim() || !password) return setError("Escribe tu correo y tu contraseña")

    setLoading(true)
    setError(null)
    try {
      const response = await authAPI.login({ email: email.trim(), password })
      login(response.user, response.token)
    } catch (error: unknown) {
      if (getApiErrorPayload(error)?.requiresVerification) onNeedVerification(email.trim())
      else setError(getApiErrorMessage(error, "No se pudo iniciar sesión"))
    } finally {
      setLoading(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
      <FormError>{error}</FormError>
      <Field label="Correo">
        {(props) => (
          <Input
            {...props}
            type="email"
            autoComplete="email"
            autoFocus
            value={email}
            onChange={(e) => {
              setEmail(e.target.value)
              setError(null)
            }}
          />
        )}
      </Field>
      <Field
        label="Contraseña"
        aside={
          onForgotPassword && (
            <button type="button" onClick={onForgotPassword} className="text-xs text-muted underline-offset-2 hover:text-ink hover:underline">
              ¿La olvidaste?
            </button>
          )
        }
      >
        {(props) => (
          <PasswordInput
            {...props}
            autoComplete="current-password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value)
              setError(null)
            }}
          />
        )}
      </Field>
      <Button type="submit" size="lg" loading={loading} className="mt-2 w-full">
        Iniciar sesión
      </Button>
      <p className="text-center text-sm text-muted">
        ¿No tienes cuenta?{" "}
        <button type="button" onClick={onSwitchToRegister} className="font-medium text-ink underline underline-offset-2">
          Crea una gratis
        </button>
      </p>
    </form>
  )
}
