export const STROKES = [
  { value: "#1b1733", name: "Tinta" },
  { value: "#4a2bd6", name: "Violeta" },
  { value: "#1d74e8", name: "Azul" },
  { value: "#0f8a5b", name: "Verde" },
  { value: "#ffb627", name: "Caléndula" },
  { value: "#d93a26", name: "Rojo" },
  { value: "#d6336c", name: "Frambuesa" },
  { value: "#8d89a0", name: "Gris" },
]

export const FILLS = [
  { value: "transparent", name: "Sin relleno" },
  { value: "#ffffff", name: "Blanco" },
  { value: "#e7e1ff", name: "Lavanda" },
  { value: "#dbebff", name: "Celeste" },
  { value: "#d4f1ec", name: "Menta" },
  { value: "#fff1c9", name: "Crema" },
  { value: "#ffe0e6", name: "Rosa" },
  { value: "#4a2bd6", name: "Violeta" },
]

export const STICKIES = [
  { value: "#fff1a8", name: "Amarilla" },
  { value: "#ffd8a8", name: "Naranja" },
  { value: "#ffc9d9", name: "Rosada" },
  { value: "#ddd0ff", name: "Lila" },
  { value: "#c5e4ff", name: "Celeste" },
  { value: "#c8efd4", name: "Verde" },
  { value: "#ecebf2", name: "Gris" },
]

export const WIDTHS = [
  { value: 2, name: "Fino" },
  { value: 4, name: "Medio" },
  { value: 8, name: "Grueso" },
  { value: 16, name: "Marcador" },
]

export const FONT_SIZES = [
  { value: 14, name: "Pequeño", short: "S" },
  { value: 20, name: "Mediano", short: "M" },
  { value: 32, name: "Grande", short: "L" },
  { value: 56, name: "Enorme", short: "XL" },
]

const PEOPLE = ["#4a2bd6", "#c27c00", "#0b8a7a", "#d6336c", "#1d74e8", "#5c8a12"]
export const personColor = (name?: string) => {
  let hash = 0
  for (const char of name || "") hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return PEOPLE[hash % PEOPLE.length]
}

export const inkOn = (fill?: string) => {
  if (!fill || fill === "transparent" || !/^#[0-9a-f]{6}$/i.test(fill)) return "#1b1733"
  const n = parseInt(fill.slice(1), 16)
  const luminance = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255
  return luminance < 0.55 ? "#ffffff" : "#1b1733"
}
