import { useState } from "react"
import { useLocalSearchParams } from "expo-router"
import { AuthShell } from "@/components/AuthShell"
import { Button, Field, Text } from "@/components/ui"
import { api, errorMessage } from "@/lib/api"
import { useAuth } from "@/lib/auth"
import { useTheme } from "@/lib/theme"

export default function VerifyScreen() {
  const theme = useTheme()
  const { signIn } = useAuth()
  const { email } = useLocalSearchParams<{ email: string }>()
  const [code, setCode] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [resending, setResending] = useState(false)

  const submit = async () => {
    if (code.trim().length < 6) {
      setError("El código tiene 6 dígitos.")
      return
    }
    setLoading(true)
    setError(null)
    try {
      const { token, user } = await api.verify(email, code.trim())
      await signIn(token, user)
    } catch (err) {
      setError(errorMessage(err, "No se pudo verificar el código."))
    } finally {
      setLoading(false)
    }
  }

  const resend = async () => {
    setResending(true)
    setError(null)
    try {
      await api.resendCode(email)
      setNotice("Te enviamos un código nuevo.")
    } catch (err) {
      setError(errorMessage(err, "No se pudo reenviar el código."))
    } finally {
      setResending(false)
    }
  }

  return (
    <AuthShell title="Revisa tu correo" subtitle={`Escribe el código de 6 dígitos que enviamos a ${email}.`}>
      <Field
        label="Código"
        value={code}
        onChangeText={(value) => setCode(value.replace(/\D/g, "").slice(0, 6))}
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        maxLength={6}
        onSubmitEditing={submit}
        style={{ fontSize: 26, letterSpacing: 10, textAlign: "center" }}
      />
      {error && (
        <Text variant="small" color={theme.danger} accessibilityLiveRegion="polite">
          {error}
        </Text>
      )}
      {notice && !error && (
        <Text variant="small" color={theme.ok} accessibilityLiveRegion="polite">
          {notice}
        </Text>
      )}
      <Button title="Verificar y entrar" size="lg" loading={loading} onPress={submit} />
      <Button title="Enviar un código nuevo" kind="ghost" loading={resending} onPress={resend} />
    </AuthShell>
  )
}
