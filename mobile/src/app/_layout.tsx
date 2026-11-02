import { useEffect } from "react"
import { Stack } from "expo-router"
import * as SplashScreen from "expo-splash-screen"
import { StatusBar } from "expo-status-bar"
import { useFonts } from "expo-font"
import { BricolageGrotesque_700Bold, BricolageGrotesque_800ExtraBold } from "@expo-google-fonts/bricolage-grotesque"
import { SchibstedGrotesk_400Regular, SchibstedGrotesk_500Medium, SchibstedGrotesk_600SemiBold, SchibstedGrotesk_700Bold } from "@expo-google-fonts/schibsted-grotesk"
import { SafeAreaProvider } from "react-native-safe-area-context"
import { AuthProvider, useAuth } from "@/lib/auth"
import { SocketProvider } from "@/lib/socket"
import { useTheme } from "@/lib/theme"

void SplashScreen.preventAutoHideAsync().catch(() => undefined)

const Navigation = () => {
  const { status } = useAuth()
  const theme = useTheme()

  useEffect(() => {
    if (status !== "loading") void SplashScreen.hideAsync().catch(() => undefined)
  }, [status])

  if (status === "loading") return null

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.canvas } }}>
      <Stack.Protected guard={status === "signedIn"}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
      <Stack.Protected guard={status === "signedOut"}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
    </Stack>
  )
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    BricolageGrotesque_700Bold,
    BricolageGrotesque_800ExtraBold,
    SchibstedGrotesk_400Regular,
    SchibstedGrotesk_500Medium,
    SchibstedGrotesk_600SemiBold,
    SchibstedGrotesk_700Bold,
  })
  if (!fontsLoaded) return null

  return (
    <SafeAreaProvider>
      <AuthProvider>
        <SocketProvider>
          <StatusBar style="auto" />
          <Navigation />
        </SocketProvider>
      </AuthProvider>
    </SafeAreaProvider>
  )
}
