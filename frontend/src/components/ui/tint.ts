export const tintFor = (value?: string) => {
  let hash = 0
  for (const char of value || "") hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return `tint-${hash % 6}`
}
