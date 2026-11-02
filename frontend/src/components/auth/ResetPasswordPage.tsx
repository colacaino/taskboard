import type React from "react"
import { useState } from "react"
import { useNavigate, useParams } from "react-router-dom"
import toast from "react-hot-toast"
import { authAPI } from "../../services/authAPI"
import { getApiErrorMessage } from "../../utils/httpError"
import { useDocumentTitle } from "../../utils/useDocumentTitle"
import { Button, Field, FormError } from "../ui"
import { AuthLayout } from "./AuthLayout"
import { PasswordInput } from "./PasswordInput"

export const ResetPasswordPage: React.FC = () => {
  useDocumentTitle("Nueva contraseña")
  const { token } = useParams<{ token: string }>()
  const navigate = useNavigate()
  const [password, setPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!token) return
    if (password.length < 8) return setError("La contraseña debe tener al menos 8 caracteres")
    if (password !== confirmPassword) return setError("Las contraseñas no coinciden")

    setLoading(true)
    setError(null)
    try {
      await authAPI.resetPassword(token, password)
      toast.success("Contraseña actualizada. Ya puedes iniciar sesión.")
      navigate("/auth")
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, "No se pudo cambiar la contraseña"))
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthLayout>
      <h1 className="text-xl font-semibold">Elige una contraseña nueva</h1>
      <p className="mt-1.5 text-sm text-muted">Al guardarla se cerrarán las sesiones abiertas en otros dispositivos.</p>
      <form onSubmit={handleSubmit} className="mt-7 flex flex-col gap-4" noValidate>
        <FormError>{error}</FormError>
        <Field label="Contraseña nueva" hint="Mínimo 8 caracteres">
          {(props) => <PasswordInput {...props} autoComplete="new-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />}
        </Field>
        <Field label="Repite la contraseña">
          {(props) => <PasswordInput {...props} autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />}
        </Field>
        <Button type="submit" size="lg" loading={loading} className="mt-2 w-full">
          Guardar contraseña
        </Button>
      </form>
    </AuthLayout>
  )
}
