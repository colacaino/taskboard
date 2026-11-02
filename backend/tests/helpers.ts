import bcrypt from "bcryptjs"
import request from "supertest"
import { app } from "../src/app"
import { User } from "../src/models/User"

export const api = () => request(app)

let counter = 0

export const createUser = async (overrides: { name?: string; email?: string; password?: string; role?: "member" | "superadmin" } = {}) => {
  counter += 1
  const email = overrides.email ?? `persona${counter}@ejemplo.com`
  const password = overrides.password ?? "ClaveSegura123"
  const user = await User.create({
    name: overrides.name ?? `Persona ${counter}`,
    email,
    password: await bcrypt.hash(password, 4),
    role: overrides.role ?? "member",
    isVerified: true,
  })
  const res = await api().post("/api/auth/login").send({ email, password })
  if (res.status !== 200) throw new Error(`login falló: ${JSON.stringify(res.body)}`)
  return { id: user._id.toString(), email, password, token: res.body.token as string, auth: { Authorization: `Bearer ${res.body.token}` } }
}

export const firstWorkspaceId = async (auth: Record<string, string>) => {
  const res = await api().get("/api/workspaces").set(auth)
  return res.body[0]._id as string
}

export const createBoard = async (auth: Record<string, string>, body: Record<string, unknown> = {}) => {
  const res = await api()
    .post("/api/boards")
    .set(auth)
    .send({ name: "Tablero de prueba", boardType: "team", password: "clave123", ...body })
  return res
}
