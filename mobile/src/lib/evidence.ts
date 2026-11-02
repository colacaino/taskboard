import { Platform } from "react-native"
import * as ImagePicker from "expo-image-picker"
import * as Location from "expo-location"
import { ImageManipulator, SaveFormat } from "expo-image-manipulator"

export type EvidenceSource = "camera" | "gallery"

export interface EvidencePhoto {
  uri: string
  name: string
  takenAt: string
  source: EvidenceSource
  location?: { latitude: number; longitude: number; accuracy: number | null; mocked: boolean }
}

export class EvidenceError extends Error {}

const MAX_SIDE = 2000

const readLocation = async (): Promise<EvidencePhoto["location"]> => {
  try {
    const permission = await Location.requestForegroundPermissionsAsync()
    if (!permission.granted) return undefined
    const recent = await Location.getLastKnownPositionAsync({ maxAge: 60_000, requiredAccuracy: 100 })
    const position = recent ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }))
    return {
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
      accuracy: position.coords.accuracy ?? null,
      mocked: Boolean(position.mocked),
    }
  } catch {
    return undefined
  }
}

const toJpeg = async (uri: string, width: number, height: number) => {
  if (Platform.OS === "web") return uri
  const context = ImageManipulator.manipulate(uri)
  const longest = Math.max(width, height)
  if (longest > MAX_SIDE) context.resize(width >= height ? { width: MAX_SIDE, height: null } : { width: null, height: MAX_SIDE })
  const image = await context.renderAsync()
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.82 })
  return saved.uri
}

export const pickEvidence = async (source: EvidenceSource): Promise<EvidencePhoto | null> => {
  if (source === "camera") {
    const permission = await ImagePicker.requestCameraPermissionsAsync()
    if (!permission.granted) throw new EvidenceError("Para tomar la foto, permite el acceso a la cámara en los ajustes del teléfono.")
  }
  const location = source === "camera" ? readLocation() : Promise.resolve(undefined)
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: "images", quality: 0.9, exif: false }
  const result = source === "camera" ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options)
  if (result.canceled || !result.assets?.length) return null
  const asset = result.assets[0]
  const takenAt = new Date().toISOString()
  const uri = await toJpeg(asset.uri, asset.width, asset.height)
  const stamp = takenAt.slice(0, 16).replace(/[-:T]/g, "")
  return { uri, name: `evidencia-${stamp}.jpg`, takenAt, source, location: await location }
}

export const evidenceForm = async (photo: EvidencePhoto, description?: string) => {
  const form = new FormData()
  if (Platform.OS === "web") {
    const blob = await (await fetch(photo.uri)).blob()
    form.append("file", new File([blob], photo.name, { type: "image/jpeg" }))
  } else {
    form.append("file", { uri: photo.uri, name: photo.name, type: "image/jpeg" } as unknown as Blob)
  }
  form.append("source", photo.source)
  form.append("takenAt", photo.takenAt)
  if (description?.trim()) form.append("description", description.trim())
  if (photo.location) {
    form.append("latitude", String(photo.location.latitude))
    form.append("longitude", String(photo.location.longitude))
    if (photo.location.accuracy !== null) form.append("accuracy", String(Math.round(photo.location.accuracy)))
    if (photo.location.mocked) form.append("mocked", "true")
  }
  return form
}
