import type React from "react"
import { useEffect, useRef, useState } from "react"
import { Monitor, Moon, Sun } from "lucide-react"
import toast from "react-hot-toast"
import { useAuth } from "../contexts/AuthContext"
import { useTheme, type ThemePreference } from "../contexts/ThemeContext"
import { accountAPI } from "../services/accountAPI"
import { getApiErrorMessage } from "../utils/httpError"
import { PageContainer, PageHeader } from "../components/layout/AppShell"
import { PasswordInput } from "../components/auth/PasswordInput"
import { Button, Field, FormError, Input, OptionGroup, Textarea, cn } from "../components/ui"
import { useDocumentTitle } from "../utils/useDocumentTitle"

const Section = ({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) => (
  <section className={cn("grid gap-4 border-t border-line py-7 first:border-t-0 lg:grid-cols-[16rem_1fr] lg:gap-10")}>
    <div>
      <h2 className="text-sm font-semibold">{title}</h2>
      {description && <p className="mt-1 text-xs text-muted">{description}</p>}
    </div>
    <div className="min-w-0 max-w-lg">{children}</div>
  </section>
)

const AccountPage = () => {
  useDocumentTitle("Mi cuenta")
  const { state, login } = useAuth()
  const { preference, setPreference } = useTheme()

  const fromUser = (user: typeof state.user) => ({
    name: user?.name ?? "",
    occupation: user?.occupation || "",
    organization: user?.organization || "",
    bio: user?.bio || "",
  })
  const [profile, setProfile] = useState(() => fromUser(state.user))
  const dirty = useRef(false)
  const [savingProfile, setSavingProfile] = useState(false)

  const [passwords, setPasswords] = useState({ current: "", next: "" })
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [savingPassword, setSavingPassword] = useState(false)
  const [emailNotifications, setEmailNotifications] = useState(state.user?.emailNotifications !== false)

  useEffect(() => {
    let active = true
    accountAPI
      .me()
      .then((user) => {
        if (!active) return
        setProfile((current) => (dirty.current ? current : fromUser(user)))
        setEmailNotifications(user.emailNotifications !== false)
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [state.user?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const saveProfile = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!profile.name.trim()) return toast.error("Tu nombre no puede quedar vacío")
    setSavingProfile(true)
    try {
      const updated = await accountAPI.update(profile)
      if (state.token) login(updated, state.token)
      toast.success("Perfil actualizado")
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "No se pudo guardar el perfil"))
    } finally {
      setSavingProfile(false)
    }
  }

  const saveEmailNotifications = async (enabled: boolean) => {
    setEmailNotifications(enabled)
    try {
      const updated = await accountAPI.update({ emailNotifications: enabled })
      if (state.token) login(updated, state.token)
      toast.success(enabled ? "Te avisaremos por correo" : "Ya no te enviaremos avisos por correo")
    } catch (error: unknown) {
      setEmailNotifications(!enabled)
      toast.error(getApiErrorMessage(error, "No se pudo guardar"))
    }
  }

  const savePassword = async (event: React.FormEvent) => {
    event.preventDefault()
    if (passwords.next.length < 8) return setPasswordError("La contraseña nueva debe tener al menos 8 caracteres")
    setSavingPassword(true)
    setPasswordError(null)
    try {
      const { token } = await accountAPI.changePassword(passwords.current, passwords.next)
      if (state.user) login(state.user, token)
      setPasswords({ current: "", next: "" })
      toast.success("Contraseña cambiada. Cerramos tus otras sesiones.")
    } catch (error: unknown) {
      setPasswordError(getApiErrorMessage(error, "No se pudo cambiar la contraseña"))
    } finally {
      setSavingPassword(false)
    }
  }

  const set = (key: keyof typeof profile) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    dirty.current = true
    setProfile((prev) => ({ ...prev, [key]: e.target.value }))
  }

  return (
    <PageContainer className="max-w-5xl">
      <PageHeader title="Mi cuenta" description={state.user?.email} />

      <div className="mt-6">
        <Section title="Perfil" description="Tu nombre aparece en tarjetas, comentarios y en el historial de los tableros.">
          <form onSubmit={saveProfile} className="flex flex-col gap-4">
            <Field label="Nombre">{(props) => <Input {...props} value={profile.name} onChange={set("name")} maxLength={80} autoComplete="name" />}</Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Cargo u ocupación" hint="Opcional">{(props) => <Input {...props} value={profile.occupation} onChange={set("occupation")} maxLength={80} />}</Field>
              <Field label="Organización" hint="Opcional">{(props) => <Input {...props} value={profile.organization} onChange={set("organization")} maxLength={80} autoComplete="organization" />}</Field>
            </div>
            <Field label="Sobre ti" hint="Opcional">{(props) => <Textarea {...props} rows={2} value={profile.bio} onChange={set("bio")} maxLength={500} />}</Field>
            <Button type="submit" variant="secondary" loading={savingProfile} className="self-start">
              Guardar perfil
            </Button>
          </form>
        </Section>

        <Section title="Contraseña" description="Al cambiarla se cierran las sesiones abiertas en otros dispositivos.">
          <form onSubmit={savePassword} className="flex flex-col gap-4" noValidate>
            <FormError>{passwordError}</FormError>
            <Field label="Contraseña actual">
              {(props) => <PasswordInput {...props} autoComplete="current-password" value={passwords.current} onChange={(e) => setPasswords((p) => ({ ...p, current: e.target.value }))} />}
            </Field>
            <Field label="Contraseña nueva" hint="Mínimo 8 caracteres">
              {(props) => <PasswordInput {...props} autoComplete="new-password" value={passwords.next} onChange={(e) => setPasswords((p) => ({ ...p, next: e.target.value }))} />}
            </Field>
            <Button type="submit" variant="secondary" loading={savingPassword} disabled={!passwords.current || !passwords.next} className="self-start">
              Cambiar contraseña
            </Button>
          </form>
        </Section>

        <Section title="Avisos por correo" description="Revisiones pendientes, aprobaciones y respuestas del cliente. Solo si no tienes TaskBoard abierto, y como máximo uno cada 15 minutos.">
          <label className="flex max-w-lg cursor-pointer items-start gap-3 rounded-md border border-line bg-surface p-4">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-brand"
              checked={emailNotifications}
              onChange={(event) => void saveEmailNotifications(event.target.checked)}
            />
            <span className="text-sm">
              Enviarme los avisos por correo
              <span className="mt-0.5 block text-xs text-muted">Los correos de tu plan y de seguridad llegan siempre.</span>
            </span>
          </label>
        </Section>

        <Section title="Apariencia">
          <OptionGroup<ThemePreference>
            name="theme"
            legend="Tema"
            value={preference}
            onChange={setPreference}
            options={[
              { value: "light", title: "Claro", icon: <Sun /> },
              { value: "dark", title: "Oscuro", icon: <Moon /> },
              { value: "system", title: "Según el sistema", icon: <Monitor /> },
            ]}
          />
        </Section>
      </div>
    </PageContainer>
  )
}

export default AccountPage
