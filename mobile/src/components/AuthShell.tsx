import type React from "react"
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { LogoMark } from "./LogoMark"
import { Text } from "./ui"
import { radius, useTheme } from "@/lib/theme"

export const AuthShell = ({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) => {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: theme.deep }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        <View style={{ paddingTop: insets.top + 28, paddingHorizontal: 24, paddingBottom: 32, gap: 18 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <LogoMark size={34} />
            <Text variant="heading" color={theme.onDeep} style={{ fontSize: 20 }}>
              TaskBoard
            </Text>
          </View>
          <Text variant="display" color={theme.onDeep}>
            {title}
          </Text>
          {subtitle && (
            <Text variant="body" color={theme.onDeepMuted}>
              {subtitle}
            </Text>
          )}
        </View>
        <View
          style={{
            flex: 1,
            backgroundColor: theme.canvas,
            borderTopLeftRadius: radius.xl + 8,
            borderTopRightRadius: radius.xl + 8,
            paddingHorizontal: 24,
            paddingTop: 28,
            paddingBottom: insets.bottom + 24,
            gap: 18,
          }}
        >
          {children}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}
