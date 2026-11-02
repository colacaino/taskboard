import { afterEach, describe, expect, it } from "vitest"
import { AppSetting } from "../src/models/AppSetting"
import { Board } from "../src/models/Board"
import { CompanyInvitation } from "../src/models/CompanyInvitation"
import { User } from "../src/models/User"
import { Workspace } from "../src/models/Workspace"
import { WorkspaceMember } from "../src/models/WorkspaceMember"
import { runPilotJobs } from "../src/utils/pilot"
import { setRegistrationOpen } from "../src/utils/registration"
import { api, createBoard, createUser } from "./helpers"

const DAY = 86_400_000
let counter = 0
const uniqueEmail = () => `contacto${++counter}@empresa.cl`

const superadmin = () => createUser({ role: "superadmin" })
const tokenOf = (link: string) => link.split("/empresa/")[1]

const invite = async (admin: { auth: Record<string, string> }, body: Record<string, unknown> = {}) => {
  const email = (body.contactEmail as string) ?? uniqueEmail()
  const res = await api()
    .post("/api/admin/companies")
    .set(admin.auth)
    .send({ companyName: "Constructora Andes", contactEmail: email, ...body })
    .expect(201)
  return { id: res.body.company.id as string, token: tokenOf(res.body.link), email, company: res.body.company }
}

const startPilot = async () => {
  const admin = await superadmin()
  const email = uniqueEmail()
  const contact = await createUser({ email })
  const invitation = await invite(admin, { contactEmail: email, maxMembers: 12, maxStorageMb: 500, pilotDays: 30 })
  const accepted = await api().post(`/api/invitations/company/${invitation.token}/accept`).set(contact.auth).expect(201)
  return { admin, contact, invitationId: invitation.id, workspaceId: accepted.body.workspaceId as string }
}

const endPilot = (workspaceId: string) => Workspace.updateOne({ _id: workspaceId }, { pilotEndsAt: new Date(Date.now() - DAY) })

afterEach(async () => {
  await AppSetting.deleteMany({})
  delete process.env.SUPER_ADMIN_EMAIL
})

describe("invitaciones de empresa desde el panel", () => {
  it("solo el superadmin invita, ve empresas y cambia ajustes", async () => {
    const member = await createUser()
    await api().post("/api/admin/companies").set(member.auth).send({ companyName: "X", contactEmail: "x@y.cl" }).expect(403)
    await api().get("/api/admin/companies").set(member.auth).expect(403)
    await api().get("/api/admin/capacity").set(member.auth).expect(403)
    await api().put("/api/admin/settings").set(member.auth).send({ registrationOpen: true }).expect(403)
    await api().get("/api/admin/companies").expect(401)
  })

  it("valida los datos y no duplica invitaciones pendientes", async () => {
    const admin = await superadmin()
    await api().post("/api/admin/companies").set(admin.auth).send({ companyName: "A", contactEmail: "a@b.cl" }).expect(400)
    await api().post("/api/admin/companies").set(admin.auth).send({ companyName: "Andes", contactEmail: "no-es-correo" }).expect(400)
    await api().post("/api/admin/companies").set(admin.auth).send({ companyName: "Andes", contactEmail: "a@b.cl", pilotDays: 2 }).expect(400)
    await api().post("/api/admin/companies").set(admin.auth).send({ companyName: "Andes", contactEmail: "a@b.cl", maxMembers: "muchas" }).expect(400)
    await api().post("/api/admin/companies").set(admin.auth).send({ companyName: { $ne: "" }, contactEmail: "a@b.cl" }).expect(400)

    const email = uniqueEmail()
    await invite(admin, { contactEmail: email })
    await api().post("/api/admin/companies").set(admin.auth).send({ companyName: "Otra", contactEmail: email }).expect(409)
  })

  it("no guarda el enlace en la base y avisa si el correo no salió", async () => {
    const admin = await superadmin()
    const { id, token, company } = await invite(admin)
    expect(company.emailStatus).toBe("not_sent")
    const stored = await CompanyInvitation.findById(id).lean()
    expect(JSON.stringify(stored)).not.toContain(token)
  })

  it("el contacto acepta y queda como dueño de un piloto con los cupos elegidos", async () => {
    const { contact, workspaceId } = await startPilot()
    const workspace = await Workspace.findById(workspaceId).lean()
    expect(workspace?.plan).toBe("pilot")
    expect(workspace?.name).toBe("Constructora Andes")
    expect(workspace?.planLimits.maxMembers).toBe(12)
    expect(workspace?.planLimits.maxStorageMb).toBe(500)
    expect(Math.round(((workspace?.pilotEndsAt as Date).getTime() - Date.now()) / DAY)).toBe(30)

    const member = await WorkspaceMember.findOne({ workspace: workspaceId, user: contact.id }).lean()
    expect(member?.role).toBe("workspace_owner")

    const limits = await api().get(`/api/workspaces/${workspaceId}/limits`).set(contact.auth).expect(200)
    expect(limits.body.limits.maxMembers).toBe(12)
  })

  it("otro correo no puede aceptarla, y aceptar dos veces no crea dos espacios", async () => {
    const admin = await superadmin()
    const email = uniqueEmail()
    const contact = await createUser({ email })
    const stranger = await createUser()
    const { token } = await invite(admin, { contactEmail: email })

    await api().post(`/api/invitations/company/${token}/accept`).set(stranger.auth).expect(403)
    await api().post(`/api/invitations/company/${token}/accept`).expect(401)

    const first = await api().post(`/api/invitations/company/${token}/accept`).set(contact.auth).expect(201)
    const second = await api().post(`/api/invitations/company/${token}/accept`).set(contact.auth).expect(200)
    expect(second.body.workspaceId).toBe(first.body.workspaceId)
    expect(await Workspace.countDocuments({ owner: contact.id, plan: "pilot" })).toBe(1)
  })

  it("una invitación revocada o vencida no sirve; reenviar invalida el enlace anterior", async () => {
    const admin = await superadmin()
    const email = uniqueEmail()
    const contact = await createUser({ email })
    const first = await invite(admin, { contactEmail: email })

    const resent = await api().post(`/api/admin/companies/${first.id}/resend`).set(admin.auth).expect(200)
    await api().post(`/api/invitations/company/${first.token}/accept`).set(contact.auth).expect(404)

    const current = tokenOf(resent.body.link)
    await CompanyInvitation.updateOne({ _id: first.id }, { expiresAt: new Date(Date.now() - 1000) })
    await api().post(`/api/invitations/company/${current}/accept`).set(contact.auth).expect(410)
    expect((await api().get(`/api/public/company-invitations/${current}`).expect(200)).body.status).toBe("expired")

    await CompanyInvitation.updateOne({ _id: first.id }, { expiresAt: new Date(Date.now() + DAY) })
    await api().post(`/api/admin/companies/${first.id}/revoke`).set(admin.auth).expect(200)
    await api().post(`/api/invitations/company/${current}/accept`).set(contact.auth).expect(410)
    await api().post(`/api/admin/companies/${first.id}/resend`).set(admin.auth).expect(409)
  })

  it("el panel muestra cifras de uso, nunca títulos, mensajes ni nombres internos", async () => {
    const { admin, contact, workspaceId } = await startPilot()
    await api().put(`/api/workspaces/${workspaceId}`).set(contact.auth).send({ name: "Nombre interno secreto" }).expect(200)
    const board = await createBoard(contact.auth, { name: "Tablero secreto", workspaceId })
    const boardId = board.body._id
    await api().post(`/api/tasks/board/${boardId}`).set(contact.auth).send({ title: "Tarea secreta" }).expect(201)
    await api().post(`/api/boards/${boardId}/chat`).set(contact.auth).send({ message: "Mensaje secreto" })

    const res = await api().get("/api/admin/companies").set(admin.auth).expect(200)
    const company = res.body.find((item: { contactEmail: string }) => item.contactEmail === contact.email)
    expect(company.companyName).toBe("Constructora Andes")
    expect(company.metrics.boards).toBe(1)
    expect(company.metrics.tasks).toBe(1)
    expect(company.metrics.members).toBe(1)
    expect(company.milestones.firstBoardAt).toBeTruthy()
    expect(JSON.stringify(res.body)).not.toMatch(/secret/i)

    const capacity = await api().get("/api/admin/capacity").set(admin.auth).expect(200)
    expect(capacity.body.database.limitBytes).toBe(512 * 1024 * 1024)
    expect(capacity.body.database.usedBytes).toBeGreaterThan(0)
    expect(JSON.stringify(capacity.body)).not.toMatch(/secret/i)
  })
})

describe("registro solo por invitación", () => {
  const register = (body: Record<string, unknown>) => api().post("/api/auth/register").send({ name: "Ana Rojas", password: "ClaveSegura123", ...body })

  it("con el registro cerrado, sin invitación no se crea la cuenta", async () => {
    await setRegistrationOpen(false)
    const email = uniqueEmail()
    const res = await register({ email }).expect(403)
    expect(res.body.code).toBe("REGISTRATION_CLOSED")
    expect(await User.exists({ email })).toBeNull()
    await register({ email, invitationToken: { $ne: "" } }).expect(400)
    await register({ email, invitationToken: "inventado" }).expect(403)
  })

  it("no revela si un correo ya tiene cuenta", async () => {
    await setRegistrationOpen(false)
    const existing = await createUser()
    expect((await register({ email: existing.email }).expect(403)).body.code).toBe("REGISTRATION_CLOSED")
  })

  it("deja entrar al contacto invitado, solo con su correo", async () => {
    const admin = await superadmin()
    await setRegistrationOpen(false)
    const email = uniqueEmail()
    const { token } = await invite(admin, { contactEmail: email })
    await register({ email: uniqueEmail(), invitationToken: token }).expect(403)
    await register({ email, invitationToken: token }).expect(201)
  })

  it("deja entrar al equipo invitado por la empresa", async () => {
    const { contact, workspaceId } = await startPilot()
    await setRegistrationOpen(false)
    const invitation = await api().post(`/api/workspaces/${workspaceId}/invitations`).set(contact.auth).send({}).expect(201)
    await register({ email: uniqueEmail(), invitationToken: invitation.body.token }).expect(201)
  })

  it("el correo del superadmin siempre puede registrarse", async () => {
    await setRegistrationOpen(false)
    const email = uniqueEmail()
    process.env.SUPER_ADMIN_EMAIL = email
    await register({ email }).expect(201)
  })

  it("el interruptor del panel lo abre, y las páginas públicas lo saben", async () => {
    const admin = await superadmin()
    await setRegistrationOpen(false)
    expect((await api().get("/api/config").expect(200)).body.registrationOpen).toBe(false)
    await api().put("/api/admin/settings").set(admin.auth).send({ registrationOpen: "si" }).expect(400)
    await api().put("/api/admin/settings").set(admin.auth).send({ registrationOpen: true }).expect(200)
    expect((await api().get("/api/config").expect(200)).body.registrationOpen).toBe(true)
    await register({ email: uniqueEmail() }).expect(201)
  })

  it("durante el piloto no se puede iniciar una prueba ni una suscripción", async () => {
    const owner = await createUser()
    await setRegistrationOpen(false)
    const workspaces = await api().get("/api/workspaces").set(owner.auth).expect(200)
    const workspaceId = workspaces.body[0]._id
    await api().post("/api/billing/trial").set(owner.auth).send({ workspaceId }).expect(403)
    await api().post("/api/billing/checkout").set(owner.auth).send({ workspaceId, targetPlan: "pro" }).expect(403)
  })
})

describe("cuando termina el piloto", () => {
  const setup = async () => {
    const pilot = await startPilot()
    const board = (await createBoard(pilot.contact.auth, { workspaceId: pilot.workspaceId })).body
    const task = (await api().post(`/api/tasks/board/${board._id}`).set(pilot.contact.auth).send({ title: "Revisar" }).expect(201)).body
    return { ...pilot, boardId: board._id as string, taskId: task._id as string }
  }

  it("mientras dura, todo funciona con normalidad", async () => {
    const { contact, boardId, taskId } = await setup()
    await api().put(`/api/tasks/${taskId}`).set(contact.auth).send({ title: "Revisado" }).expect(200)
    await api().post(`/api/tasks/board/${boardId}`).set(contact.auth).send({ title: "Otra" }).expect(201)
  })

  it("se puede leer y descargar, pero no escribir", async () => {
    const { contact, workspaceId, boardId, taskId } = await setup()
    await endPilot(workspaceId)

    await api().get(`/api/boards/${boardId}`).set(contact.auth).expect(200)
    await api().get(`/api/tasks/board/${boardId}`).set(contact.auth).expect(200)
    await api().get(`/api/tasks/${taskId}`).set(contact.auth).expect(200)
    await api().get(`/api/boards/${boardId}/report`).set(contact.auth).expect(200)

    const writes = [
      api().post(`/api/tasks/board/${boardId}`).set(contact.auth).send({ title: "Nueva" }),
      api().put(`/api/tasks/${taskId}`).set(contact.auth).send({ title: "Cambio" }),
      api().delete(`/api/tasks/${taskId}`).set(contact.auth),
      api().post(`/api/tasks/${taskId}/comments`).set(contact.auth).send({ text: "Hola" }),
      api().post(`/api/tasks/${taskId}/client-link`).set(contact.auth).send({}),
      api().post("/api/tasks/reorder").set(contact.auth).send({ boardId, columnKey: "todo", orderedIds: [taskId] }),
      api().put(`/api/boards/${boardId}`).set(contact.auth).send({ name: "Otro" }),
      api().delete(`/api/boards/${boardId}`).set(contact.auth),
      api().post(`/api/boards/${boardId}/columns`).set(contact.auth).send({ title: "Nueva" }),
      api().post(`/api/boards/${boardId}/chat`).set(contact.auth).send({ message: "Hola" }),
      api().delete(`/api/boards/${boardId}/whiteboard`).set(contact.auth),
    ]
    for (const write of writes) {
      const res = await write
      expect(res.status).toBe(403)
      expect(res.body.code).toBe("PILOT_ENDED")
    }
    expect(await Board.exists({ _id: boardId })).toBeTruthy()
  })

  it("no se crean tableros ni invitaciones nuevas", async () => {
    const { contact, workspaceId } = await setup()
    await endPilot(workspaceId)
    expect((await createBoard(contact.auth, { workspaceId })).status).toBe(403)
    await api().post(`/api/workspaces/${workspaceId}/invitations`).set(contact.auth).send({}).expect(403)
  })

  it("no bloquea los otros espacios de esa persona", async () => {
    const { contact, workspaceId } = await setup()
    await endPilot(workspaceId)
    const personal = await createBoard(contact.auth, { boardType: "personal", isPersonal: true })
    expect(personal.status).toBe(201)
    await api().post(`/api/tasks/board/${personal.body._id}`).set(contact.auth).send({ title: "Mía" }).expect(201)
  })

  it("el superadmin lo extiende y se puede volver a escribir", async () => {
    const { admin, contact, invitationId, workspaceId, taskId } = await setup()
    await endPilot(workspaceId)
    const listed = await api().get("/api/admin/companies").set(admin.auth).expect(200)
    expect(listed.body.find((item: { id: string }) => item.id === invitationId).status).toBe("read_only")

    await api().patch(`/api/admin/companies/${invitationId}/pilot`).set(admin.auth).send({ extendDays: 1 }).expect(400)
    const res = await api().patch(`/api/admin/companies/${invitationId}/pilot`).set(admin.auth).send({ extendDays: 30, maxMembers: 40 }).expect(200)
    expect(res.body.company.status).toBe("active")
    expect(res.body.company.maxMembers).toBe(40)
    await api().put(`/api/tasks/${taskId}`).set(contact.auth).send({ title: "De vuelta" }).expect(200)
  })

  it("los avisos salen una sola vez y no borran nada", async () => {
    const { workspaceId, boardId } = await setup()
    await Workspace.updateOne({ _id: workspaceId }, { pilotEndsAt: new Date(Date.now() + 3 * DAY) })
    expect((await runPilotJobs()).reminded).toBeGreaterThanOrEqual(1)
    expect((await Workspace.findById(workspaceId).lean())?.pilotReminderSentAt).toBeTruthy()
    const again = await runPilotJobs()
    expect(again.reminded).toBe(0)

    await endPilot(workspaceId)
    expect((await runPilotJobs()).ended).toBeGreaterThanOrEqual(1)
    expect((await runPilotJobs()).ended).toBe(0)
    expect(await Board.exists({ _id: boardId })).toBeTruthy()
  })
})
