import { useState } from "react"
import { Modal, Pressable, ScrollView, View } from "react-native"
import { Check } from "lucide-react-native"
import { Avatar, Button, Text } from "./ui"
import { radius, useTheme } from "@/lib/theme"
import type { BoardMember } from "@/lib/types"

export const AssigneesSheet = ({
  open,
  members,
  selected,
  currentUserId,
  saving,
  onClose,
  onSave,
}: {
  open: boolean
  members: BoardMember[]
  selected: string[]
  currentUserId?: string
  saving: boolean
  onClose: () => void
  onSave: (ids: string[]) => void
}) => {
  const theme = useTheme()
  const [ids, setIds] = useState(selected)

  const people = members.filter((member) => !member.isObserver)
  const toggle = (id: string) => setIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]))
  const changed = ids.length !== selected.length || ids.some((id) => !selected.includes(id))

  return (
    <Modal visible={open} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: "rgba(17,12,36,0.45)" }} onPress={onClose} accessibilityLabel="Cerrar" />
      <View style={{ backgroundColor: theme.canvas, paddingHorizontal: 20, paddingTop: 20, paddingBottom: 36, borderTopLeftRadius: 24, borderTopRightRadius: 24, gap: 12, maxHeight: "80%" }}>
        <Text variant="heading">Responsables</Text>
        <Text variant="small" color={theme.muted}>
          Quienes elijas reciben un aviso y ven la tarea en Mis tareas.
        </Text>
        <ScrollView contentContainerStyle={{ gap: 8 }}>
          {people.map((member) => {
            const active = ids.includes(member.id)
            return (
              <Pressable
                key={member.id}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: active }}
                accessibilityLabel={member.name}
                onPress={() => toggle(member.id)}
                style={({ pressed }) => ({
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                  padding: 12,
                  borderRadius: radius.md,
                  backgroundColor: active ? theme.brandSoft : theme.surface,
                  borderWidth: 1,
                  borderColor: active ? theme.brand : theme.line,
                  opacity: pressed ? 0.8 : 1,
                })}
              >
                <Avatar name={member.name} size={30} />
                <Text variant="label" style={{ flex: 1 }}>
                  {member.name}
                  {member.id === currentUserId ? " (tú)" : ""}
                </Text>
                {active && <Check size={20} color={theme.brandInk} />}
              </Pressable>
            )
          })}
        </ScrollView>
        <Button title="Guardar responsables" size="lg" loading={saving} disabled={!changed} onPress={() => onSave(ids)} />
      </View>
    </Modal>
  )
}
