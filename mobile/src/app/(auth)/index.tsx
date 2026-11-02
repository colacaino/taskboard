import { useEffect, useRef, useState } from "react"
import { Pressable, View } from "react-native"
import { Link, router } from "expo-router"
import * as WebBrowser from "expo-web-browser"
import { AuthShell } from "@/components/AuthShell"
import { Button, Field, Text, type TextInputRef } from "@/components/ui"
import { API_URL, ApiError, api, errorMessage } from "@/lib/api"
import { useAuth } from "@/lib/auth"
import { useTheme } from "@/lib/theme"

const OAUTH_ERRORS: Record<string, string> = {
  invitation_required: "Esa cuenta no tiene una invitación. Abre en la web el enlace que te enviaron y usa la cuenta de ese correo.",
  email_unverified: "Tu proveedor no confirma que ese correo sea tuyo. Entra con tu correo y contraseña.",
  disabled: "Esta cuenta fue desactivada. Escríbele a quien administra TaskBoard.",
}

export default function LoginScreen() {
  const theme = useTheme()
  const { signIn } = useAuth()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const passwordRef = useRef<TextInputRef | null>(null)
  const [providers, setProviders] = useState({ google: false, microsoft: false })

  useEffect(() => {
    api.config().then((config) => setProviders(config.oauth)).catch(() => undefined)
  }, [])

  const continueWith = async (provider: "google" | "microsoft") => {
    setError(null)
    setLoading(true)
    try {
      const result = await WebBrowser.openAuthSessionAsync(`${API_URL}/oauth/${provider}/start?client=mobile`, "taskboard://auth")
      if (result.type !== "success") return
      const params = new URL(result.url).searchParams
      const code = params.get("code")
      if (!code) {
        const reason = params.get("error") ?? ""
        if (reason !== "cancelled") setError(OAUTH_ERRORS[reason] ?? "No se pudo iniciar sesión con ese servicio. Inténtalo de nuevo.")
        return
      }
      const session = await api.exchangeOAuthCode(code)
      await signIn(session.token, session.user)
    } catch (err) {
      setError(errorMessage(err, "No se pudo iniciar sesión. Inténtalo de nuevo."))
    } finally {
      setLoading(false)
    }
  }

  const submit = async () => {
    if (!email.trim() || !password) {
      setError("Escribe tu correo y tu contraseña.")
      return
    }
    setLoading(true)
    setError(null)
    try {
      const { token, user } = await api.login(email.trim().toLowerCase(), password)
      await signIn(token, user)
    } catch (err) {
      if (err instanceof ApiError && err.status === 403 && /verific/i.test(err.message)) {
        router.push({ pathname: "/verify", params: { email: email.trim().toLowerCase() } })
        return
      }
      setError(errorMessage(err, "No se pudo iniciar sesión."))
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthShell title="Hola de nuevo" subtitle="Tus tableros, tareas y evidencias, también en terreno.">
      {providers.google && <Button title="Continuar con Google" kind="secondary" size="lg" disabled={loading} onPress={() => void continueWith("google")} />}
      {providers.microsoft && <Button title="Continuar con Microsoft" kind="secondary" size="lg" disabled={loading} onPress={() => void continueWith("microsoft")} />}
      <Field
        label="Correo"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
        returnKeyType="next"
        onSubmitEditing={() => passwordRef.current?.focus()}
        placeholder="tu@empresa.cl"
      />
      <View style={{ gap: 6 }}>
        <Field
          ref={passwordRef}
          label="Contraseña"
          value={password}
          onChangeText={setPassword}
          secureTextEntry={!showPassword}
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="go"
          onSubmitEditing={submit}
        />
        <Pressable accessibilityRole="button" onPress={() => setShowPassword((value) => !value)} hitSlop={8} style={{ alignSelf: "flex-end" }}>
          <Text variant="small" color={theme.brandInk}>
            {showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
          </Text>
        </Pressable>
      </View>
      {error && (
        <Text variant="small" color={theme.danger} accessibilityLiveRegion="polite">
          {error}
        </Text>
      )}
      <Button title="Iniciar sesión" size="lg" loading={loading} onPress={submit} />
      <View style={{ flexDirection: "row", justifyContent: "center", gap: 6, marginTop: 4 }}>
        <Text variant="small" color={theme.muted}>
          ¿No tienes cuenta?
        </Text>
        <Link href="/register" asChild>
          <Pressable accessibilityRole="link" hitSlop={8}>
            <Text variant="small" color={theme.brandInk} style={{ fontFamily: "SchibstedGrotesk_600SemiBold" }}>
              Crear cuenta
            </Text>
          </Pressable>
        </Link>
      </View>
    </AuthShell>
  )
}
