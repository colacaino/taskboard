import { useState } from "react"
import { KeyboardAvoidingView, Modal, Platform, Pressable, TextInput, View } from "react-native"
import { Button, Text } from "./ui"
import { fonts, radius, useTheme } from "@/lib/theme"

export interface ReasonOption<T extends string> {
  value: T
  label: string
}

export function ReasonSheet<T extends string>({
  open,
  title,
  description,
  placeholder,
  confirmLabel,
  options,
  saving,
  onClose,
  onConfirm,
}: {
  open: boolean
  title: string
  description: string
  placeholder: string
  confirmLabel: string
  options?: ReasonOption<T>[]
  saving?: boolean
  onClose: () => void
  onConfirm: (reason: string, option: T | undefined) => void
}) {
  const theme = useTheme()
  const [reason, setReason] = useState("")
  const [option, setOption] = useState<T | undefined>(options?.[0]?.value)
  const [missing, setMissing] = useState(false)

  const confirm = () => {
    if (!reason.trim()) {
      setMissing(true)
      return
    }
    onConfirm(reason.trim(), option)
  }

  return (
    <Modal visible={open} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: "rgba(17,12,36,0.45)" }} onPress={onClose} accessibilityLabel="Cerrar" />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={{ backgroundColor: theme.canvas, paddingHorizontal: 20, paddingTop: 20, paddingBottom: 36, borderTopLeftRadius: 24, borderTopRightRadius: 24, gap: 12 }}>
          <Text variant="heading" accessibilityRole="header">
            {title}
          </Text>
          <Text variant="small" color={theme.muted}>
            {description}
          </Text>
          {options && (
            <View style={{ gap: 8 }} accessibilityRole="radiogroup">
              {options.map((item) => {
                const selected = item.value === option
                return (
                  <Pressable
                    key={item.value}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    onPress={() => setOption(item.value)}
                    style={{ minHeight: 46, justifyContent: "center", paddingHorizontal: 14, borderRadius: radius.md, borderWidth: 1, borderColor: selected ? theme.brand : theme.line, backgroundColor: selected ? theme.brandSoft : theme.surface }}
                  >
                    <Text variant="label" color={selected ? theme.brandInk : theme.ink}>
                      {item.label}
                    </Text>
                  </Pressable>
                )
              })}
            </View>
          )}
          <TextInput
            value={reason}
            onChangeText={(value) => {
              setReason(value)
              setMissing(false)
            }}
            placeholder={placeholder}
            placeholderTextColor={theme.faint}
            multiline
            maxLength={500}
            accessibilityLabel={title}
            style={{ minHeight: 80, borderRadius: radius.md, borderWidth: 1, borderColor: missing ? theme.danger : theme.lineStrong, backgroundColor: theme.surface, padding: 12, fontFamily: fonts.body, fontSize: 15, color: theme.ink, textAlignVertical: "top" }}
          />
          {missing && (
            <Text variant="caption" color={theme.danger}>
              Escribe el motivo para que la otra persona sepa qué hacer.
            </Text>
          )}
          <Button title={confirmLabel} size="lg" loading={saving} onPress={confirm} />
          <Button title="Cancelar" kind="ghost" disabled={saving} onPress={onClose} />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}
