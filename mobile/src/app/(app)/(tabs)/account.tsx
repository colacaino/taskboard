import { Alert, Linking, ScrollView, View } from "react-native"
import Constants from "expo-constants"
import { Globe, LogOut } from "lucide-react-native"
import { ScreenHeader } from "@/components/ScreenHeader"
import { Avatar, Button, Card, Text } from "@/components/ui"
import { WEB_URL } from "@/lib/api"
import { useAuth } from "@/lib/auth"
import { useTheme } from "@/lib/theme"

export default function AccountScreen() {
  const theme = useTheme()
  const { user, signOut } = useAuth()

  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title="Cuenta" />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }}>
        <Card style={{ flexDirection: "row", gap: 14, alignItems: "center" }}>
          <Avatar name={user?.name} size={52} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="heading">{user?.name ?? "Tu cuenta"}</Text>
            <Text variant="small" color={theme.muted}>
              {user?.email}
            </Text>
            {(user?.occupation || user?.organization) && (
              <Text variant="caption" color={theme.muted}>
                {[user.occupation, user.organization].filter(Boolean).join(", ")}
              </Text>
            )}
          </View>
        </Card>

        <Card style={{ gap: 10 }}>
          <Text variant="label">Tableros, pizarra y configuración</Text>
          <Text variant="small" color={theme.muted}>
            Crear tableros, invitar personas, la pizarra y las automatizaciones están en la versión web.
          </Text>
          <Button title="Abrir TaskBoard en la web" kind="secondary" icon={<Globe size={17} color={theme.ink} />} onPress={() => void Linking.openURL(WEB_URL)} />
        </Card>

        <Button
          title="Cerrar sesión"
          kind="ghost"
          icon={<LogOut size={17} color={theme.danger} />}
          onPress={() =>
            Alert.alert("¿Cerrar sesión?", "Tendrás que volver a iniciar sesión para entrar.", [
              { text: "Cancelar", style: "cancel" },
              { text: "Cerrar sesión", style: "destructive", onPress: () => void signOut() },
            ])
          }
        />
        <Text variant="caption" color={theme.faint} style={{ textAlign: "center" }}>
          TaskBoard {Constants.expoConfig?.version ?? ""}
        </Text>
      </ScrollView>
    </View>
  )
}
