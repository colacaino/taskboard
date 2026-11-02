import { useState } from "react"
import { Linking, Modal, Pressable, ScrollView, View, useWindowDimensions } from "react-native"
import { Image } from "expo-image"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { AlertTriangle, Camera, Clock, FileText, Image as ImageIcon, MapPin, X } from "lucide-react-native"
import { IconButton, Text } from "./ui"
import { fileUrl } from "@/lib/api"
import { radius, useTheme } from "@/lib/theme"
import type { Attachment } from "@/lib/types"

const isImage = (file: Attachment) => /^image\//.test(file.mimeType ?? "") || /\.(jpe?g|png|webp)$/i.test(file.url)

const when = (iso: string) =>
  new Date(iso).toLocaleString("es-CL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })

const openMap = (lat: number, lng: number) => void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${lat},${lng}`)

export const CaptureInfo = ({ file, names, inverse }: { file: Attachment; names: Record<string, string>; inverse?: boolean }) => {
  const theme = useTheme()
  const color = inverse ? "#d9d4f0" : theme.muted
  const capture = file.capture
  return (
    <View style={{ gap: 5 }}>
      <Row icon={capture?.source === "camera" ? <Camera size={13} color={color} /> : <ImageIcon size={13} color={color} />} color={color}>
        {capture?.source === "camera" ? "Tomada con la cámara" : capture?.source === "gallery" ? "Elegida de la galería" : "Subida desde la web"} por {names[file.uploadedBy] ?? "alguien del equipo"}
      </Row>
      <Row icon={<Clock size={13} color={color} />} color={color}>
        {when(capture?.takenAt ?? file.createdAt)}
      </Row>
      {capture?.latitude !== undefined && capture.longitude !== undefined ? (
        <Pressable accessibilityRole="link" accessibilityLabel="Ver dónde se tomó la foto en el mapa" onPress={() => openMap(capture.latitude!, capture.longitude!)}>
          <Row icon={<MapPin size={13} color={inverse ? theme.highlight : theme.brandInk} />} color={inverse ? theme.highlight : theme.brandInk}>
            Ver ubicación en el mapa{capture.accuracy ? ` (±${Math.round(capture.accuracy)} m)` : ""}
          </Row>
        </Pressable>
      ) : (
        <Row icon={<MapPin size={13} color={color} />} color={color}>
          Sin ubicación
        </Row>
      )}
      {capture?.mocked && (
        <Row icon={<AlertTriangle size={13} color={theme.danger} />} color={theme.danger}>
          El teléfono informó una ubicación simulada
        </Row>
      )}
    </View>
  )
}

const Row = ({ icon, color, children }: { icon: React.ReactNode; color: string; children: React.ReactNode }) => (
  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
    {icon}
    <Text variant="caption" color={color} style={{ flex: 1 }}>
      {children}
    </Text>
  </View>
)

export const EvidenceGallery = ({ files, names }: { files: Attachment[]; names: Record<string, string> }) => {
  const theme = useTheme()
  const { width, height } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const [open, setOpen] = useState<Attachment | null>(null)
  const size = (Math.min(width, 600) - 32 - 16) / 3

  return (
    <>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {files.map((file) => (
          <Pressable
            key={file._id}
            accessibilityRole={isImage(file) ? "imagebutton" : "link"}
            accessibilityLabel={isImage(file) ? `Ver foto ${file.name}` : `Abrir ${file.name}`}
            onPress={() => (isImage(file) ? setOpen(file) : void Linking.openURL(fileUrl(file.url)))}
            style={{ width: size, height: size, borderRadius: radius.md, overflow: "hidden", backgroundColor: theme.sunken }}
          >
            {isImage(file) ? (
              <Image source={{ uri: fileUrl(file.url) }} style={{ flex: 1 }} contentFit="cover" transition={150} />
            ) : (
              <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 6, padding: 8 }}>
                <FileText size={26} color={theme.brandInk} />
                <Text variant="caption" color={theme.muted} numberOfLines={2} style={{ textAlign: "center" }}>
                  {file.name}
                </Text>
              </View>
            )}
            {file.capture?.latitude !== undefined && (
              <View style={{ position: "absolute", right: 5, bottom: 5, backgroundColor: "rgba(17,12,36,0.7)", borderRadius: 10, padding: 3 }}>
                <MapPin size={12} color="#fff" />
              </View>
            )}
          </Pressable>
        ))}
      </View>

      <Modal visible={Boolean(open)} animationType="fade" onRequestClose={() => setOpen(null)}>
        <View style={{ flex: 1, backgroundColor: "#0d0a1c" }}>
          <View style={{ flexDirection: "row", justifyContent: "flex-end", paddingTop: insets.top + 4, paddingHorizontal: 8 }}>
            <IconButton label="Cerrar foto" onPress={() => setOpen(null)} tone="onDeep">
              <X color="#fff" size={26} />
            </IconButton>
          </View>
          {open && (
            <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 24 }} maximumZoomScale={3} minimumZoomScale={1}>
              <Image source={{ uri: fileUrl(open.url) }} style={{ width, height: height * 0.62 }} contentFit="contain" />
              <View style={{ padding: 20, gap: 10 }}>
                {open.description ? (
                  <Text variant="body" color="#f4f1ff">
                    {open.description}
                  </Text>
                ) : null}
                <CaptureInfo file={open} names={names} inverse />
              </View>
            </ScrollView>
          )}
        </View>
      </Modal>
    </>
  )
}
