import { forwardRef } from "react"
import type React from "react"
import { ActivityIndicator, Pressable, Text as RNText, TextInput, View, type PressableProps, type TextInputProps, type TextProps, type ViewStyle } from "react-native"
import * as Haptics from "expo-haptics"
import { Check, Hourglass, X } from "lucide-react-native"
import { fonts, radius, useTheme, useTint } from "@/lib/theme"
import type { ReviewStatus } from "@/lib/types"

type Variant = "display" | "title" | "heading" | "body" | "small" | "caption" | "label"

const VARIANTS: Record<Variant, { fontFamily: string; fontSize: number; lineHeight: number; letterSpacing?: number }> = {
  display: { fontFamily: fonts.displayHeavy, fontSize: 34, lineHeight: 36, letterSpacing: -1 },
  title: { fontFamily: fonts.display, fontSize: 24, lineHeight: 28, letterSpacing: -0.5 },
  heading: { fontFamily: fonts.display, fontSize: 18, lineHeight: 23, letterSpacing: -0.2 },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 21 },
  small: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18 },
  caption: { fontFamily: fonts.medium, fontSize: 11.5, lineHeight: 15 },
  label: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 19 },
}

export const Text = ({ variant = "body", color, style, ...props }: TextProps & { variant?: Variant; color?: string }) => {
  const theme = useTheme()
  return <RNText {...props} style={[VARIANTS[variant], { color: color ?? theme.ink }, style]} />
}

type ButtonKind = "primary" | "secondary" | "ghost" | "danger" | "highlight"

export const Button = ({
  title,
  kind = "primary",
  icon,
  loading,
  disabled,
  size = "md",
  style,
  ...props
}: Omit<PressableProps, "children" | "style"> & { title: string; kind?: ButtonKind; icon?: React.ReactNode; loading?: boolean; size?: "md" | "lg" | "sm"; style?: ViewStyle }) => {
  const theme = useTheme()
  const palette: Record<ButtonKind, { bg: string; fg: string; border?: string }> = {
    primary: { bg: theme.brand, fg: theme.onBrand },
    highlight: { bg: theme.highlight, fg: theme.onHighlight },
    secondary: { bg: theme.surface, fg: theme.ink, border: theme.lineStrong },
    ghost: { bg: "transparent", fg: theme.brandInk },
    danger: { bg: theme.danger, fg: "#fff" },
  }
  const colors = palette[kind]
  const height = size === "lg" ? 54 : size === "sm" ? 36 : 46
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      disabled={disabled || loading}
      onPressIn={() => void Haptics.selectionAsync().catch(() => undefined)}
      style={({ pressed }) => [
        {
          height,
          paddingHorizontal: size === "sm" ? 12 : 18,
          borderRadius: radius.md,
          backgroundColor: colors.bg,
          borderWidth: colors.border ? 1 : 0,
          borderColor: colors.border,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
          opacity: disabled ? 0.45 : pressed ? 0.85 : 1,
          transform: [{ scale: pressed ? 0.98 : 1 }],
        },
        style,
      ]}
      {...props}
    >
      {loading ? <ActivityIndicator color={colors.fg} /> : icon}
      <Text variant="label" color={colors.fg} style={size === "lg" ? { fontSize: 16 } : size === "sm" ? { fontSize: 13 } : undefined}>
        {title}
      </Text>
    </Pressable>
  )
}

export const IconButton = ({ label, children, onPress, tone }: { label: string; children: React.ReactNode; onPress: () => void; tone?: "onDeep" }) => {
  const theme = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: pressed ? (tone === "onDeep" ? "rgba(255,255,255,0.12)" : theme.brandSoft) : "transparent",
      })}
    >
      {children}
    </Pressable>
  )
}

export type TextInputRef = React.ComponentRef<typeof TextInput>

export const Field = forwardRef<TextInputRef, TextInputProps & { label: string; hint?: string; error?: string | null }>(({ label, hint, error, style, ...props }, ref) => {
  const theme = useTheme()
  return (
    <View style={{ gap: 6 }}>
      <Text variant="label">{label}</Text>
      <TextInput
        ref={ref}
        placeholderTextColor={theme.faint}
        accessibilityLabel={label}
        style={[
          {
            minHeight: 48,
            borderRadius: radius.md,
            borderWidth: 1,
            borderColor: error ? theme.danger : theme.lineStrong,
            backgroundColor: theme.surface,
            paddingHorizontal: 14,
            fontFamily: fonts.body,
            fontSize: 16,
            color: theme.ink,
          },
          style,
        ]}
        {...props}
      />
      {error ? (
        <Text variant="small" color={theme.danger}>
          {error}
        </Text>
      ) : hint ? (
        <Text variant="small" color={theme.muted}>
          {hint}
        </Text>
      ) : null}
    </View>
  )
})
Field.displayName = "Field"

const initials = (name?: string) =>
  (name || "?")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("")

export const Avatar = ({ name, size = 28 }: { name?: string; size?: number }) => {
  const tint = useTint()(name)
  return (
    <View accessibilityLabel={name} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: tint.bg, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ fontFamily: fonts.semibold, fontSize: size * 0.38, lineHeight: size * 0.5, color: tint.fg }}>{initials(name)}</Text>
    </View>
  )
}

export const Chip = ({ label, bg, fg, icon }: { label: string; bg: string; fg: string; icon?: React.ReactNode }) => (
  <View style={{ flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", backgroundColor: bg, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5 }}>
    {icon}
    <Text variant="caption" color={fg}>
      {label}
    </Text>
  </View>
)

export const ReviewStamp = ({ status, large }: { status: ReviewStatus | undefined; large?: boolean }) => {
  const theme = useTheme()
  if (!status || status === "none") return null
  if (status === "pending")
    return <Chip label="En revisión" bg={theme.highlight} fg={theme.onHighlight} icon={<Hourglass size={12} color={theme.onHighlight} />} />
  const color = status === "approved" ? theme.ok : theme.danger
  const Icon = status === "approved" ? Check : X
  return (
    <View
      style={{
        alignSelf: "flex-start",
        borderWidth: 2,
        borderColor: color,
        borderRadius: 6,
        padding: 2,
        transform: [{ rotate: status === "approved" ? "-4deg" : "3deg" }],
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4, borderWidth: 1, borderColor: color, borderRadius: 4, paddingHorizontal: large ? 10 : 6, paddingVertical: large ? 3 : 1 }}>
        <Icon size={large ? 18 : 12} color={color} strokeWidth={3} />
        <Text style={{ fontFamily: fonts.displayHeavy, fontSize: large ? 20 : 12, lineHeight: large ? 25 : 15, color }}>{status === "approved" ? "Aprobada" : "Rechazada"}</Text>
      </View>
    </View>
  )
}

export const Card = ({ children, style, highlighted }: { children: React.ReactNode; style?: ViewStyle; highlighted?: boolean }) => {
  const theme = useTheme()
  return (
    <View
      style={[
        {
          backgroundColor: theme.surface,
          borderRadius: radius.lg,
          padding: 16,
          borderWidth: highlighted ? 2 : 1,
          borderColor: highlighted ? theme.highlight : theme.line,
          shadowColor: "#1f1452",
          shadowOpacity: 0.08,
          shadowRadius: 10,
          shadowOffset: { width: 0, height: 3 },
          elevation: 2,
        },
        style,
      ]}
    >
      {children}
    </View>
  )
}

export const Loading = ({ label }: { label: string }) => {
  const theme = useTheme()
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 10, padding: 24 }} accessibilityLabel={label}>
      <ActivityIndicator color={theme.brand} size="large" />
      <Text variant="small" color={theme.muted}>
        {label}
      </Text>
    </View>
  )
}

export const EmptyState = ({ icon, title, body, action }: { icon: React.ReactNode; title: string; body?: string; action?: React.ReactNode }) => {
  const theme = useTheme()
  return (
    <View style={{ alignItems: "center", gap: 10, paddingVertical: 48, paddingHorizontal: 32 }}>
      <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: theme.brandSoft, alignItems: "center", justifyContent: "center" }}>{icon}</View>
      <Text variant="heading" style={{ textAlign: "center" }}>
        {title}
      </Text>
      {body && (
        <Text variant="small" color={theme.muted} style={{ textAlign: "center", maxWidth: 300 }}>
          {body}
        </Text>
      )}
      {action}
    </View>
  )
}

export const ErrorNotice = ({ message, onRetry }: { message: string; onRetry?: () => void }) => {
  const theme = useTheme()
  return (
    <View style={{ margin: 16, padding: 14, borderRadius: radius.md, backgroundColor: theme.dangerSoft, gap: 10 }}>
      <Text variant="small" color={theme.ink}>
        {message}
      </Text>
      {onRetry && <Button title="Reintentar" kind="secondary" size="sm" onPress={onRetry} style={{ alignSelf: "flex-start" }} />}
    </View>
  )
}


export { LogoMark } from "./LogoMark"
