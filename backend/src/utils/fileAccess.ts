import crypto from "crypto"
import type { NextFunction, Request, Response } from "express"
import { Decoder, Encoder, type Packet } from "socket.io-parser"

const HOUR = 3_600_000
const MIN_VALID_MS = 24 * HOUR
const ROUNDING_MS = 6 * HOUR

const STORED = /^\/uploads\/([A-Za-z0-9._-]{1,200})$/
const SIGNED = /^\/files\/([A-Za-z0-9._-]{1,200})\?exp=(\d{1,16})&sig=([a-f0-9]{64})$/

const signature = (name: string, expires: number) =>
  crypto
    .createHmac("sha256", `archivos:${process.env.JWT_SECRET}`)
    .update(`${name}.${expires}`)
    .digest("hex")

const sameSignature = (name: string, expires: number, sig: string) => {
  const expected = Buffer.from(signature(name, expires))
  const received = Buffer.from(sig)
  return expected.length === received.length && crypto.timingSafeEqual(expected, received)
}

export const signFileUrl = (stored: string, now = Date.now()): string => {
  const name = stored.match(STORED)?.[1]
  if (!name) return stored
  const expires = Math.ceil((now + MIN_VALID_MS) / ROUNDING_MS) * ROUNDING_MS
  return `/files/${name}?exp=${expires}&sig=${signature(name, expires)}`
}

export const isValidFileRequest = (name: string, expires: unknown, sig: unknown, now = Date.now()): boolean => {
  if (typeof sig !== "string" || !/^[a-f0-9]{64}$/.test(sig) || typeof expires !== "string" || !/^\d{1,16}$/.test(expires)) return false
  return Number(expires) > now && sameSignature(name, Number(expires), sig)
}

export const storedFromSignedUrl = (value: unknown): string | null => {
  if (typeof value !== "string") return null
  const match = value.match(SIGNED)
  if (!match) return null
  return sameSignature(match[1], Number(match[2]), match[3]) ? `/uploads/${match[1]}` : null
}

const signStrings = (_key: string, value: unknown) => (typeof value === "string" && STORED.test(value) ? signFileUrl(value) : value)

const signPayload = <T>(payload: T): T => {
  const text = JSON.stringify(payload)
  return text?.includes('"/uploads/') ? (JSON.parse(text, signStrings) as T) : payload
}

export const signFilesInResponses = (_req: Request, res: Response, next: NextFunction) => {
  const send = res.json.bind(res)
  res.json = (body) => send(signPayload(body))
  next()
}

class SigningEncoder extends Encoder {
  encode(packet: Packet) {
    return super.encode(packet.data === undefined ? packet : { ...packet, data: signPayload(packet.data) })
  }
}

export const signingSocketParser = { Encoder: SigningEncoder, Decoder }
