import { useState } from "react"
import { FlatList, Modal, Pressable, RefreshControl, View } from "react-native"
import { router } from "expo-router"
import { Eye, LayoutGrid, Lock, LogIn, Users } from "lucide-react-native"
import { ScreenHeader } from "@/components/ScreenHeader"
import { Button, EmptyState, ErrorNotice, Field, IconButton, Loading, Text } from "@/components/ui"
import { api, errorMessage } from "@/lib/api"
import { useAuth } from "@/lib/auth"
import { PendingUploadsBanner } from "@/components/PendingEvidence"
import { columnColor, radius, strongColumn, useTheme } from "@/lib/theme"
import type { Board } from "@/lib/types"
import { useLoader } from "@/lib/useLoader"

const TYPE: Record<Board["boardType"], { label: string; Icon: typeof Lock }> = {
  personal: { label: "Personal", Icon: Lock },
  team: { label: "Equipo", Icon: Users },
  supervised: { label: "Supervisado", Icon: Eye },
  classroom: { label: "Supervisado", Icon: Eye },
}

const BoardTile = ({ board }: { board: Board }) => {
  const theme = useTheme()
  const type = TYPE[board.boardType] ?? TYPE.team
  const columns = [...board.columns].sort((a, b) => a.order - b.order)
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${board.name}, tablero ${type.label.toLowerCase()}`}
      onPress={() => router.push({ pathname: "/board/[id]", params: { id: board._id } })}
      style={({ pressed }) => ({
        backgroundColor: theme.surface,
        borderRadius: radius.lg,
        borderWidth: 1,
        borderColor: theme.line,
        overflow: "hidden",
        transform: [{ scale: pressed ? 0.985 : 1 }],
      })}
    >
      <View style={{ flexDirection: "row", height: 6 }}>
        {columns.map((column) => (
          <View key={column.key} style={{ flex: 1, backgroundColor: strongColumn(column.color) }} />
        ))}
      </View>
      <View style={{ padding: 16, gap: 6 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <type.Icon size={13} color={board.boardType === "supervised" ? theme.attention : theme.muted} />
          <Text variant="caption" color={board.boardType === "supervised" ? theme.attention : theme.muted}>
            {type.label}
          </Text>
          <Text variant="caption" color={theme.faint} style={{ marginLeft: "auto" }}>
            {columns.length} columnas
          </Text>
        </View>
        <Text variant="heading">{board.name}</Text>
        {board.description ? (
          <Text variant="small" color={theme.muted} numberOfLines={2}>
            {board.description}
          </Text>
        ) : null}
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
          {columns.slice(0, 4).map((column) => (
            <View key={column.key} style={{ flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: columnColor(column.color), paddingHorizontal: 8, paddingVertical: 3, borderRadius: 99 }}>
              <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: strongColumn(column.color) }} />
              <Text variant="caption" color="#1b1733">
                {column.name}
              </Text>
            </View>
          ))}
        </View>
      </View>
    </Pressable>
  )
}

const JoinSheet = ({ open, onClose, onJoined }: { open: boolean; onClose: () => void; onJoined: (board: Board) => void }) => {
  const theme = useTheme()
  const [code, setCode] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const submit = async () => {
    setLoading(true)
    setError(null)
    try {
      const { board } = await api.join(code.trim(), password)
      setCode("")
      setPassword("")
      onJoined(board)
    } catch (err) {
      setError(errorMessage(err, "No se pudo unir al tablero."))
    } finally {
      setLoading(false)
    }
  }
  return (
    <Modal visible={open} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: "rgba(17,12,36,0.45)" }} onPress={onClose} accessibilityLabel="Cerrar" />
      <View style={{ backgroundColor: theme.canvas, padding: 24, paddingBottom: 40, borderTopLeftRadius: 24, borderTopRightRadius: 24, gap: 16 }}>
        <Text variant="title">Unirme a un tablero</Text>
        <Text variant="small" color={theme.muted}>
          Pide el código y la clave a quien administra el tablero.
        </Text>
        <Field label="Código del tablero" value={code} onChangeText={setCode} autoCapitalize="none" autoCorrect={false} />
        <Field label="Clave" value={password} onChangeText={setPassword} secureTextEntry onSubmitEditing={submit} />
        {error && (
          <Text variant="small" color={theme.danger}>
            {error}
          </Text>
        )}
        <Button title="Unirme" size="lg" loading={loading} disabled={!code.trim() || !password} onPress={submit} />
      </View>
    </Modal>
  )
}

export default function BoardsScreen() {
  const theme = useTheme()
  const { user } = useAuth()
  const [joining, setJoining] = useState(false)
  const boards = useLoader("tableros", () => api.boards(), "No se pudieron cargar tus tableros.")
  const first = user?.name?.split(" ")[0]

  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader
        eyebrow={first ? `Hola, ${first}` : undefined}
        title="Tus tableros"
        right={
          <IconButton label="Unirme a un tablero con código" onPress={() => setJoining(true)}>
            <LogIn color={theme.brandInk} size={22} />
          </IconButton>
        }
      />
      {boards.loading ? (
        <Loading label="Cargando tableros" />
      ) : (
        <FlatList
          data={boards.data ?? []}
          keyExtractor={(board) => board._id}
          renderItem={({ item }) => <BoardTile board={item} />}
          contentContainerStyle={{ padding: 16, paddingTop: 4, gap: 12 }}
          refreshControl={<RefreshControl refreshing={boards.refreshing} onRefresh={boards.refresh} tintColor={theme.brand} />}
          ListHeaderComponent={
            <View style={{ gap: 12 }}>
              <PendingUploadsBanner userId={user?.id} />
              {boards.error ? <ErrorNotice message={boards.error} onRetry={boards.refresh} /> : null}
            </View>
          }
          ListEmptyComponent={
            boards.error ? undefined : (
              <EmptyState
                icon={<LayoutGrid color={theme.brand} size={26} />}
                title="Aún no tienes tableros"
                body="Crea tableros desde la web o únete a uno con el código que te compartieron."
                action={<Button title="Unirme con código" kind="secondary" onPress={() => setJoining(true)} />}
              />
            )
          }
        />
      )}
      <JoinSheet
        open={joining}
        onClose={() => setJoining(false)}
        onJoined={(board) => {
          setJoining(false)
          boards.reload()
          router.push({ pathname: "/board/[id]", params: { id: board._id } })
        }}
      />
    </View>
  )
}
