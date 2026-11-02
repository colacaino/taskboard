import { useEffect, useState } from "react"
import { Pressable, View } from "react-native"
import { router } from "expo-router"
import { AuthShell } from "@/components/AuthShell"
import { Button, Field, Text } from "@/components/ui"
import { api, errorMessage } from "@/lib/api"
import { useTheme } from "@/lib/theme"

export default function RegisterScreen() {
  const theme = useTheme()
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [closed, setClosed] = useState(false)

  useEffect(() => {
    api.config().then((config) => setClosed(!config.registrationOpen)).catch(() => undefined)
  }, [])

  const submit = async () => {
    if (!name.trim() || !email.trim() || !password) {
      setError("Completa tu nombre, correo y contraseña.")
      return
    }
    if (password.length < 8) {
      setError("La contraseña debe tener al menos 8 caracteres.")
      return
    }
    setLoading(true)
    setError(null)
    try {
      const cleanEmail = email.trim().toLowerCase()
      await api.register({ name: name.trim(), email: cleanEmail, password })
      router.replace({ pathname: "/verify", params: { email: cleanEmail } })
    } catch (err) {
      setError(errorMessage(err, "No se pudo crear la cuenta."))
    } finally {
      setLoading(false)
    }
  }

  if (closed) {
    return (
      <AuthShell title="Acceso solo con invitación" subtitle="Abre en la web el enlace que te enviaron y crea tu cuenta desde ahí. Después puedes entrar aquí con ese mismo correo.">
        <Button title="Volver a iniciar sesión" size="lg" kind="secondary" onPress={() => router.replace("/")} />
      </AuthShell>
    )
  }

  return (
    <AuthShell title="Crea tu cuenta" subtitle="Tus tableros, tareas y evidencias, también en terreno.">
      <Field label="Nombre" value={name} onChangeText={setName} autoComplete="name" textContentType="name" placeholder="Camila Rojas" />
      <Field
        label="Correo"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
        placeholder="tu@empresa.cl"
      />
      <Field
        label="Contraseña"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        hint="Al menos 8 caracteres."
        onSubmitEditing={submit}
      />
      {error && (
        <Text variant="small" color={theme.danger} accessibilityLiveRegion="polite">
          {error}
        </Text>
      )}
      <Button title="Crear cuenta" size="lg" loading={loading} onPress={submit} />
      <View style={{ flexDirection: "row", justifyContent: "center", gap: 6 }}>
        <Text variant="small" color={theme.muted}>
          ¿Ya tienes cuenta?
        </Text>
        <Pressable accessibilityRole="link" hitSlop={8} onPress={() => router.back()}>
          <Text variant="small" color={theme.brandInk} style={{ fontFamily: "SchibstedGrotesk_600SemiBold" }}>
            Iniciar sesión
          </Text>
        </Pressable>
      </View>
    </AuthShell>
  )
}
