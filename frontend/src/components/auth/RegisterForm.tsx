import type React from "react"
import { useState } from "react"
import { Link } from "react-router-dom"
import { authAPI } from "../../services/authAPI"
import { getApiErrorMessage } from "../../utils/httpError"
import { Button, Field, FormError, Input } from "../ui"
import { PasswordInput } from "./PasswordInput"

interface RegisterFormProps {
  onSuccess: (email: string) => void
  onSwitchToLogin: () => void
  invitationToken?: string
  invitedEmail?: string
}

export const RegisterForm: React.FC<RegisterFormProps> = ({ onSuccess, onSwitchToLogin, invitationToken, invitedEmail }) => {
  const [formData, setFormData] = useState({ name: "", email: invitedEmail ?? "", password: "" })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const set = (key: keyof typeof formData) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData((prev) => ({ ...prev, [key]: e.target.value }))
    setError(null)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!formData.name.trim()) return setError("Escribe tu nombre")
    if (!formData.email.trim()) return setError("Escribe tu correo")
    if (formData.password.length < 8) return setError("La contraseña debe tener al menos 8 caracteres")

    setLoading(true)
    setError(null)
    try {
      await authAPI.register({
        name: formData.name.trim(),
        email: formData.email.trim(),
        password: formData.password,
        userType: "other",
        invitationToken,
      })
      onSuccess(formData.email.trim())
    } catch (error: unknown) {
      setError(getApiErrorMessage(error, "No se pudo crear la cuenta"))
    } finally {
      setLoading(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
      <FormError>{error}</FormError>
      <Field label="Nombre">
        {(props) => <Input {...props} autoComplete="name" autoFocus value={formData.name} onChange={set("name")} />}
      </Field>
      <Field label="Correo de trabajo">
        {(props) => <Input {...props} type="email" autoComplete="email" readOnly={Boolean(invitedEmail)} value={formData.email} onChange={set("email")} />}
      </Field>
      <Field label="Contraseña" hint="Mínimo 8 caracteres">
        {(props) => <PasswordInput {...props} autoComplete="new-password" value={formData.password} onChange={set("password")} />}
      </Field>
      <Button type="submit" size="lg" loading={loading} className="mt-2 w-full">
        Crear cuenta
      </Button>
      <p className="text-center text-2xs text-faint">
        Al crear la cuenta aceptas los{" "}
        <Link to="/terminos" target="_blank" className="underline underline-offset-2 hover:text-ink">
          términos del servicio
        </Link>{" "}
        y la{" "}
        <Link to="/privacidad" target="_blank" className="underline underline-offset-2 hover:text-ink">
          política de privacidad
        </Link>
        .
      </p>
      <p className="text-center text-sm text-muted">
        ¿Ya tienes cuenta?{" "}
        <button type="button" onClick={onSwitchToLogin} className="font-medium text-ink underline underline-offset-2">
          Inicia sesión
        </button>
      </p>
    </form>
  )
}
