import jwt from "jsonwebtoken"
import { afterEach, describe, expect, it, vi } from "vitest"
import { AdminAction } from "../src/models/AdminAction"
import { AppSetting } from "../src/models/AppSetting"
import { Board } from "../src/models/Board"
import { CompanyInvitation } from "../src/models/CompanyInvitation"
import { Task } from "../src/models/Task"
import { User } from "../src/models/User"
import { Workspace } from "../src/models/Workspace"
import { isValidFileRequest, signFileUrl, storedFromSignedUrl } from "../src/utils/fileAccess"
import { setRegistrationOpen } from "../src/utils/registration"
import { productionConfigProblems } from "../src/utils/env"
import { api, createBoard, createUser } from "./helpers"

const png = Buffer.from("89504e470d0a1a0a", "hex")
const DAY = 86_400_000

const uploadEvidence = async (auth: Record<string, string>) => {
  const board = (await createBoard(auth)).body
  const task = (await api().post(`/api/tasks/board/${board._id}`).set(auth).send({ title: "Revisar" }).expect(201)).body
  const res = await api().post(`/api/tasks/${task._id}/evidence`).set(auth).attach("file", png, { filename: "foto.png", contentType: "image/png" })
  expect(res.status).toBeLessThan(300)
  return { taskId: task._id as string, boardId: board._id as string }
}

describe("las fotos son privadas", () => {
  it("la API entrega un enlace firmado y en la base queda solo el nombre", async () => {
    const owner = await createUser()
    const { taskId } = await uploadEvidence(owner.auth)

    const stored = await Task.findById(taskId).lean()
    expect(stored?.evidence[0].url).toMatch(/^\/uploads\/[\w.-]+$/)

    const seen = await api().get(`/api/tasks/${taskId}`).set(owner.auth).expect(200)
    const url = seen.body.evidence[0].url as string
    expect(url).toMatch(/^\/files\/[\w.-]+\?exp=\d+&sig=[a-f0-9]{64}$/)

    const file = await api().get(url).expect(200)
    expect(file.headers["content-type"]).toContain("image/png")
    expect(file.headers["x-content-type-options"]).toBe("nosniff")
  })

  it("sin firma, con firma inventada o de otro archivo no se abre", async () => {
    const owner = await createUser()
    const { taskId } = await uploadEvidence(owner.auth)
    const url = (await api().get(`/api/tasks/${taskId}`).set(owner.auth)).body.evidence[0].url as string
    const name = url.split("?")[0].split("/").pop() as string

    await api().get(`/uploads/${name}`).expect(404)
    await api().get(`/files/${name}`).expect(403)
    await api().get(`/files/${name}?exp=9999999999999&sig=${"0".repeat(64)}`).expect(403)
    await api().get(`/files/otro.png?${url.split("?")[1]}`).expect(403)
    await api().get(url.replace(/exp=\d+/, "exp=9999999999999")).expect(403)
  })

  it("el enlace vence, y dura cerca de un día", () => {
    const now = Date.now()
    const url = signFileUrl("/uploads/foto.png", now)
    const [, exp, sig] = url.match(/exp=(\d+)&sig=(.+)$/) as RegExpMatchArray
    expect(isValidFileRequest("foto.png", exp, sig, now)).toBe(true)
    expect(isValidFileRequest("foto.png", exp, sig, now + DAY / 2)).toBe(true)
    expect(isValidFileRequest("foto.png", exp, sig, now + 2 * DAY)).toBe(false)
  })

  it("la pizarra solo acepta imágenes con firma del servidor", () => {
    expect(storedFromSignedUrl(signFileUrl("/uploads/foto.png"))).toBe("/uploads/foto.png")
    expect(storedFromSignedUrl("/uploads/foto.png")).toBeNull()
    expect(storedFromSignedUrl(`/files/foto.png?exp=1&sig=${"a".repeat(64)}`)).toBeNull()
    expect(storedFromSignedUrl("https://sitio-ajeno.com/foto.png")).toBeNull()
  })

  it("en producción no arranca sin almacenamiento de archivos", () => {
    const base = { JWT_SECRET: "a".repeat(48), SUPER_ADMIN_EMAIL: "a@b.cl", CORS_ORIGIN: "https://a.cl", CLIENT_URL: "https://a.cl" }
    expect(productionConfigProblems(base).join()).toMatch(/almacenamiento/)
  })
})

describe("control del panel", () => {
  const pilot = async () => {
    const admin = await createUser({ role: "superadmin" })
    const contact = await createUser()
    const created = await api().post("/api/admin/companies").set(admin.auth).send({ companyName: "Vidrios Sur", contactEmail: contact.email }).expect(201)
    const token = created.body.link.split("/empresa/")[1]
    const accepted = await api().post(`/api/invitations/company/${token}/accept`).set(contact.auth).expect(201)
    return { admin, contact, id: created.body.company.id as string, workspaceId: accepted.body.workspaceId as string }
  }

  it("termina un piloto antes de tiempo y se puede reabrir", async () => {
    const { admin, contact, id, workspaceId } = await pilot()
    const board = (await createBoard(contact.auth, { workspaceId })).body
    const ended = await api().patch(`/api/admin/companies/${id}/pilot`).set(admin.auth).send({ endNow: true }).expect(200)
    expect(ended.body.company.status).toBe("read_only")
    await api().post(`/api/tasks/board/${board._id}`).set(contact.auth).send({ title: "No" }).expect(403)
    await api().patch(`/api/admin/companies/${id}/pilot`).set(admin.auth).send({ extendDays: 30 }).expect(200)
    await api().post(`/api/tasks/board/${board._id}`).set(contact.auth).send({ title: "Sí" }).expect(201)
  })

  it("eliminar una empresa exige su nombre, borra su trabajo y conserva las cuentas", async () => {
    const { admin, contact, id, workspaceId } = await pilot()
    const board = (await createBoard(contact.auth, { workspaceId })).body
    await api().post(`/api/tasks/board/${board._id}`).set(contact.auth).send({ title: "Tarea" }).expect(201)

    await api().delete(`/api/admin/companies/${id}`).set(admin.auth).send({ confirmName: "otra" }).expect(400)
    expect(await Workspace.exists({ _id: workspaceId })).toBeTruthy()

    const res = await api().delete(`/api/admin/companies/${id}`).set(admin.auth).send({ confirmName: "Vidrios Sur" }).expect(200)
    expect(res.body.company.status).toBe("closed")
    expect(await Workspace.exists({ _id: workspaceId })).toBeNull()
    expect(await Board.exists({ _id: board._id })).toBeNull()
    expect(await Task.exists({ board: board._id })).toBeNull()
    expect(await User.exists({ _id: contact.id })).toBeTruthy()
    expect(await CompanyInvitation.exists({ _id: id })).toBeTruthy()
  })

  it("crea un enlace de contraseña sin conocerla, y solo el superadmin", async () => {
    const admin = await createUser({ role: "superadmin" })
    const member = await createUser()
    await api().post(`/api/admin/users/${admin.id}/password-link`).set(member.auth).expect(403)
    const res = await api().post(`/api/admin/users/${member.id}/password-link`).set(admin.auth).expect(200)
    const token = res.body.link.split("/reset-password/")[1]
    await api().post(`/api/auth/reset-password/${token}`).send({ password: "OtraClaveSegura1" }).expect(200)
    await api().post("/api/auth/login").send({ email: member.email, password: "OtraClaveSegura1" }).expect(200)
  })

  it("registra qué se hizo y cuándo, sin lo que se escribió", async () => {
    const admin = await createUser({ role: "superadmin" })
    await AdminAction.deleteMany({})
    await api().post("/api/admin/notifications").set(admin.auth).send({ title: "Título secreto", message: "Mensaje secreto", sendToAll: true }).expect(201)
    await new Promise((resolve) => setTimeout(resolve, 50))
    const res = await api().get("/api/admin/actions").set(admin.auth).expect(200)
    expect(res.body[0].action).toBe("Envió un aviso")
    expect(JSON.stringify(res.body)).not.toMatch(/secreto/i)
  })
})

describe("entrar con Google o Microsoft", () => {
  const GOOGLE_ISS = "https://accounts.google.com"
  const PERSONAL_TENANT = "9188040d-6c67-4c5b-b112-36a304b66dad"

  const configure = () => {
    process.env.API_PUBLIC_URL = "https://api.ejemplo.cl"
    process.env.GOOGLE_CLIENT_ID = "id-google"
    process.env.GOOGLE_CLIENT_SECRET = "secreto"
    process.env.MICROSOFT_CLIENT_ID = "id-microsoft"
    process.env.MICROSOFT_CLIENT_SECRET = "secreto"
  }

  afterEach(async () => {
    vi.unstubAllGlobals()
    for (const key of ["API_PUBLIC_URL", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "MICROSOFT_CLIENT_ID", "MICROSOFT_CLIENT_SECRET"]) delete process.env[key]
    await AppSetting.deleteMany({})
  })

  const signIn = async (provider: string, claims: (nonce: string) => Record<string, unknown>, query = "", cookieOverride?: string) => {
    const start = await api().get(`/api/oauth/${provider}/start?${query}`).expect(302)
    const location = new URL(start.headers.location)
    const state = location.searchParams.get("state") as string
    const nonce = location.searchParams.get("nonce") as string
    const cookie = cookieOverride ?? (start.headers["set-cookie"] as unknown as string[])[0].split(";")[0]
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ id_token: jwt.sign({ exp: Math.floor(Date.now() / 1000) + 300, nonce, ...claims(nonce) }, "firma-del-proveedor") }), { status: 200 })),
    )
    const callback = await api().get(`/api/oauth/${provider}/callback`).query({ state, code: "abc" }).set("Cookie", cookie).expect(302)
    vi.unstubAllGlobals()
    return callback.headers.location as string
  }

  const googleClaims = (email: string, extra: Record<string, unknown> = {}) => () => ({ iss: GOOGLE_ISS, aud: "id-google", sub: `g-${email}`, email, email_verified: true, name: "Ana Rojas", ...extra })

  const codeFrom = (location: string) => new URLSearchParams(location.split("#")[1]).get("code") as string

  it("sin configurar no aparece ni funciona, y la configuración pública lo dice", async () => {
    await api().get("/api/oauth/google/start").expect(404)
    expect((await api().get("/api/config")).body.oauth).toEqual({ google: false, microsoft: false })
    configure()
    expect((await api().get("/api/config")).body.oauth).toEqual({ google: true, microsoft: true })
  })

  it("crea la cuenta verificada y entrega la sesión con un código de un solo uso", async () => {
    configure()
    const email = "ana.nueva@empresa.cl"
    const location = await signIn("google", googleClaims(email))
    expect(location).toContain("/auth/callback#")
    expect(location).not.toContain("token=")

    const code = codeFrom(location)
    const session = await api().post("/api/oauth/exchange").send({ code }).expect(200)
    expect(session.body.user.email).toBe(email)
    expect(session.body.user.isVerified).toBe(true)
    await api().post("/api/oauth/exchange").send({ code }).expect(401)
    await api().get("/api/workspaces").set("Authorization", `Bearer ${session.body.token}`).expect(200)
  })

  it("rechaza un flujo que no empezó en este navegador", async () => {
    configure()
    const location = await signIn("google", googleClaims("sin.cookie@empresa.cl"), "", "taskboard_oauth=otro-valor")
    expect(location).toContain("oauth_error=failed")
    expect(await User.exists({ email: "sin.cookie@empresa.cl" })).toBeNull()
  })

  it("rechaza un token destinado a otra aplicación o un correo sin verificar", async () => {
    configure()
    expect(await signIn("google", googleClaims("otra.app@empresa.cl", { aud: "otra-app" }))).toContain("oauth_error=failed")
    expect(await signIn("google", googleClaims("sin.verificar@empresa.cl", { email_verified: false }))).toContain("oauth_error=email_unverified")
    expect(await User.exists({ email: "sin.verificar@empresa.cl" })).toBeNull()
  })

  it("Microsoft: un correo de trabajo sin verificar no entra a una cuenta existente", async () => {
    configure()
    const victim = await createUser({ email: "victima@empresa.cl" })
    const tenant = "11111111-1111-1111-1111-111111111111"
    const location = await signIn("microsoft", () => ({ iss: `https://login.microsoftonline.com/${tenant}/v2.0`, aud: "id-microsoft", tid: tenant, sub: "atacante", email: victim.email, name: "Atacante" }))
    expect(location).toContain("oauth_error=email_unverified")
    expect((await User.findById(victim.id).lean())?.identities).toBeUndefined()
  })

  it("Microsoft: acepta cuentas personales y de trabajo con dominio verificado", async () => {
    configure()
    const personal = await signIn("microsoft", () => ({ iss: `https://login.microsoftonline.com/${PERSONAL_TENANT}/v2.0`, aud: "id-microsoft", tid: PERSONAL_TENANT, sub: "p1", email: "ana@outlook.com", name: "Ana" }))
    expect(personal).toContain("/auth/callback#")
    const tenant = "22222222-2222-2222-2222-222222222222"
    const work = await signIn("microsoft", () => ({ iss: `https://login.microsoftonline.com/${tenant}/v2.0`, aud: "id-microsoft", tid: tenant, sub: "w1", email: "ana@empresa2.cl", xms_edov: true, name: "Ana" }))
    expect(work).toContain("/auth/callback#")
  })

  it("une la cuenta existente por correo y le quita la clave a quien la registró sin verificar", async () => {
    configure()
    await api().post("/api/auth/register").send({ name: "Impostor", email: "duena@empresa.cl", password: "ClaveDelImpostor1" }).expect(201)
    const location = await signIn("google", googleClaims("duena@empresa.cl"))
    await api().post("/api/oauth/exchange").send({ code: codeFrom(location) }).expect(200)
    await api().post("/api/auth/login").send({ email: "duena@empresa.cl", password: "ClaveDelImpostor1" }).expect(401)
  })

  it("con el registro cerrado exige invitación para ese mismo correo", async () => {
    configure()
    const admin = await createUser({ role: "superadmin" })
    await setRegistrationOpen(false)
    expect(await signIn("google", googleClaims("sin.invitar@empresa.cl"))).toContain("oauth_error=invitation_required")
    expect(await User.exists({ email: "sin.invitar@empresa.cl" })).toBeNull()

    const created = await api().post("/api/admin/companies").set(admin.auth).send({ companyName: "Con Invitación", contactEmail: "invitada@empresa.cl" }).expect(201)
    const token = created.body.link.split("/empresa/")[1]
    expect(await signIn("google", googleClaims("otra.persona@empresa.cl"), `invitation=${token}`)).toContain("oauth_error=invitation_required")
    expect(await signIn("google", googleClaims("invitada@empresa.cl"), `invitation=${token}&returnTo=/empresa/${token}`)).toContain("returnTo")
  })

  it("no redirige fuera de la app y la app móvil recibe su enlace", async () => {
    configure()
    const external = await signIn("google", googleClaims("ruta@empresa.cl"), "returnTo=//sitio-ajeno.com")
    expect(external).not.toContain("sitio-ajeno")
    expect(await signIn("google", googleClaims("movil@empresa.cl"), "client=mobile")).toMatch(/^taskboard:\/\/auth\?code=/)
  })

  it("una cuenta desactivada no entra", async () => {
    configure()
    const user = await createUser({ email: "fuera@empresa.cl" })
    await User.updateOne({ _id: user.id }, { isActive: false })
    expect(await signIn("google", googleClaims("fuera@empresa.cl"))).toContain("oauth_error=disabled")
  })
})
