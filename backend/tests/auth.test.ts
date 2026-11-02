import crypto from "crypto"
import { describe, expect, it } from "vitest"
import { User } from "../src/models/User"
import { api, createUser } from "./helpers"

describe("registro y verificación", () => {
  it("exige contraseñas de al menos 8 caracteres", async () => {
    const res = await api().post("/api/auth/register").send({ name: "Ana", email: "ana@ejemplo.com", password: "1234567" })
    expect(res.status).toBe(400)
  })

  it("registra sin pedir ocupación y no expone el rol asignado", async () => {
    const res = await api().post("/api/auth/register").send({ name: "Ana", email: "Ana@Ejemplo.com", password: "ClaveSegura1" })
    expect(res.status).toBe(201)
    expect(res.body.assignedRole).toBeUndefined()
    const user = await User.findOne({ email: "ana@ejemplo.com" })
    expect(user?.verificationCode).toMatch(/^\d{6}$/)
  })

  it("bloquea el código tras 5 intentos fallidos y lo reactiva al reenviar", async () => {
    await api().post("/api/auth/register").send({ name: "Bea", email: "bea@ejemplo.com", password: "ClaveSegura1" })
    for (let i = 0; i < 5; i++) {
      const wrong = await api().post("/api/auth/verify").send({ email: "bea@ejemplo.com", code: "000000" })
      expect(wrong.status).toBe(400)
    }
    const { verificationCode } = (await User.findOne({ email: "bea@ejemplo.com" }))!
    const blocked = await api().post("/api/auth/verify").send({ email: "bea@ejemplo.com", code: verificationCode })
    expect(blocked.status).toBe(429)

    await api().post("/api/auth/resend-code").send({ email: "bea@ejemplo.com" }).expect(200)
    const fresh = (await User.findOne({ email: "bea@ejemplo.com" }))!.verificationCode
    const ok = await api().post("/api/auth/verify").send({ email: "bea@ejemplo.com", code: fresh })
    expect(ok.status).toBe(200)
    expect(ok.body.token).toBeTruthy()

    const workspaces = await api().get("/api/workspaces").set({ Authorization: `Bearer ${ok.body.token}` })
    expect(workspaces.body).toHaveLength(1)
  })

  it("no deja iniciar sesión sin verificar el correo", async () => {
    await api().post("/api/auth/register").send({ name: "Carla", email: "carla@ejemplo.com", password: "ClaveSegura1" })
    const res = await api().post("/api/auth/login").send({ email: "carla@ejemplo.com", password: "ClaveSegura1" })
    expect(res.status).toBe(403)
    expect(res.body.requiresVerification).toBe(true)
  })
})

describe("recuperación de contraseña", () => {
  it("responde igual exista o no la cuenta (sin enumeración)", async () => {
    const missing = await api().post("/api/auth/forgot-password").send({ email: "nadie@ejemplo.com" })
    expect(missing.status).toBe(200)
  })

  it("el cambio de contraseña invalida los tokens anteriores", async () => {
    const person = await createUser()
    await api().get("/api/account/me").set(person.auth).expect(200)

    const raw = crypto.randomBytes(32).toString("hex")
    await User.updateOne(
      { email: person.email },
      { resetPasswordToken: crypto.createHash("sha256").update(raw).digest("hex"), resetPasswordExpires: new Date(Date.now() + 60_000) },
    )
    await new Promise((resolve) => setTimeout(resolve, 1100))
    await api().post(`/api/auth/reset-password/${raw}`).send({ password: "OtraClave123" }).expect(200)

    await api().get("/api/account/me").set(person.auth).expect(401)
    await api().post("/api/auth/login").send({ email: person.email, password: "OtraClave123" }).expect(200)
  })
})

describe("cuenta", () => {
  it("actualiza el perfil pero no permite escalar el rol", async () => {
    const person = await createUser()
    const res = await api().patch("/api/account/me").set(person.auth).send({ name: "Nuevo nombre", role: "superadmin", occupation: "Diseño" })
    expect(res.status).toBe(200)
    expect(res.body.name).toBe("Nuevo nombre")
    expect(res.body.occupation).toBe("Diseño")
    expect(res.body.role).toBe("member")
  })

  it("cambia la contraseña solo con la actual correcta y devuelve un token nuevo", async () => {
    const person = await createUser()
    await api().post("/api/account/password").set(person.auth).send({ currentPassword: "incorrecta", newPassword: "NuevaClave123" }).expect(400)

    await new Promise((resolve) => setTimeout(resolve, 1100))
    const res = await api().post("/api/account/password").set(person.auth).send({ currentPassword: person.password, newPassword: "NuevaClave123" })
    expect(res.status).toBe(200)
    await api().get("/api/account/me").set(person.auth).expect(401)
    await api().get("/api/account/me").set({ Authorization: `Bearer ${res.body.token}` }).expect(200)
  })

  it("rechaza cuentas desactivadas aunque el token siga vigente", async () => {
    const person = await createUser()
    await User.updateOne({ email: person.email }, { isActive: false })
    await api().get("/api/account/me").set(person.auth).expect(401)
  })
})
