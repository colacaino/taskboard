import fs from "fs"
import { expect, test, type Browser } from "@playwright/test"
import { MongoClient } from "mongodb"
import { STATE_FILE } from "./global-setup"
import { dismissOnboarding, signUp, uniqueEmail, verificationCodeFor } from "./helpers"

test.describe.configure({ mode: "serial" })

const mongoUri = () => JSON.parse(fs.readFileSync(STATE_FILE, "utf8")).mongoUri as string

const withDb = async <T>(work: (db: ReturnType<MongoClient["db"]>) => Promise<T>) => {
  const client = await MongoClient.connect(mongoUri())
  try {
    return await work(client.db())
  } finally {
    await client.close()
  }
}

const makeSuperadmin = (email: string) => withDb((db) => db.collection("users").updateOne({ email }, { $set: { role: "superadmin" } }))
const setRegistration = (open: boolean) => withDb((db) => db.collection("appsettings").updateOne({ _id: "global" as never }, { $set: { registrationOpen: open } }, { upsert: true }))

const adminEmail = uniqueEmail("admin")

const newContext = async (browser: Browser) => (await browser.newContext()).newPage()

test.afterAll(() => setRegistration(true))

test("el superadmin invita a una empresa y esta acepta con el registro cerrado", async ({ page, browser }) => {
  await signUp(page, "Carlos Admin", adminEmail)
  await makeSuperadmin(adminEmail)
  await dismissOnboarding(page)
  await page.evaluate(() => {
    const user = JSON.parse(localStorage.getItem("user") ?? "{}")
    localStorage.setItem("user", JSON.stringify({ ...user, role: "superadmin" }))
  })
  await setRegistration(false)

  await page.goto("/admin")
  await expect(page.getByRole("heading", { name: "Administración" })).toBeVisible()
  await expect(page.getByRole("heading", { name: "Invita a tu primera empresa" })).toBeVisible()
  await page.getByRole("button", { name: "Invitar empresa" }).first().click()
  const dialog = page.getByRole("dialog", { name: "Invitar empresa" })
  const contact = uniqueEmail("contacto")
  await dialog.getByLabel("Empresa").fill("Constructora Andes")
  await dialog.getByLabel("Correo del contacto").fill(contact)
  await dialog.getByLabel("Nombre del contacto").fill("Paula Soto")
  await dialog.getByRole("button", { name: "Enviar invitación" }).click()

  const linkDialog = page.getByRole("dialog", { name: "Copia el enlace para enviarlo" })
  await expect(linkDialog.getByText(`El correo no salió a ${contact}`)).toBeVisible()
  const link = await linkDialog.getByLabel("Enlace de la invitación").inputValue()
  expect(link).toContain("/empresa/")
  await linkDialog.getByRole("button", { name: "Listo" }).click()
  await expect(page.getByRole("button", { name: /Constructora Andes/ })).toContainText("Invitada")

  const guest = await newContext(browser)
  await guest.goto(new URL(link).pathname)
  await expect(guest.getByRole("heading", { name: "Constructora Andes" })).toBeVisible()
  await expect(guest.getByText("Sin costo y sin tarjeta")).toBeVisible()
  await guest.getByRole("link", { name: "Crear cuenta y aceptar" }).click()
  await expect(guest.getByLabel("Correo de trabajo")).toHaveValue(contact)
  await guest.getByLabel("Nombre").fill("Paula Soto")
  await guest.getByLabel("Contraseña", { exact: true }).fill("ClaveSegura123")
  await guest.getByRole("button", { name: "Crear cuenta" }).click()
  await expect(guest.getByRole("heading", { name: "Revisa tu correo" })).toBeVisible()
  await guest.getByLabel("Código de verificación").fill(await verificationCodeFor(contact))
  await guest.getByRole("button", { name: "Verificar y entrar" }).click()

  await expect(guest).toHaveURL(/\/empresa\//)
  await guest.getByRole("button", { name: "Aceptar e iniciar el piloto" }).click()
  await expect(guest).toHaveURL(/\/workspace\/settings/)
  await expect(guest.getByRole("heading", { name: "Constructora Andes" })).toBeVisible()
  await expect(guest.getByText("Plan Piloto").first()).toBeVisible()
  await expect(guest.getByText("Plan y pago")).toHaveCount(0)
  await expect(guest.getByRole("link", { name: "Ver planes" })).toHaveCount(0)
  await guest.close()

  await page.reload()
  const row = page.getByRole("button", { name: /Constructora Andes/ })
  await expect(row).toContainText("En piloto")
  await row.click()
  await expect(page.getByText("Siguió activa tras una semana")).toBeVisible()
  await expect(page.getByRole("button", { name: "Extender o cambiar cupos" })).toBeVisible()

  await page.getByRole("tab", { name: "Plataforma" }).click()
  await expect(page.getByRole("heading", { name: "Capacidad" })).toBeVisible()
  await expect(page.getByRole("progressbar", { name: "Base de datos" })).toBeVisible()
  await expect(page.getByRole("button", { name: "Abrir registro" })).toBeVisible()
})

test("con el registro cerrado, la portada no ofrece cuentas ni precios y sin invitación no se entra", async ({ page }) => {
  await setRegistration(false)
  await page.goto("/")
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
  await expect(page.getByRole("link", { name: "Iniciar sesión" }).first()).toBeVisible()
  await expect(page.getByRole("link", { name: /Crear cuenta/ })).toHaveCount(0)
  await expect(page.getByRole("heading", { name: "Precios" })).toHaveCount(0)

  await page.goto("/auth?mode=register")
  await expect(page.getByRole("heading", { name: "Acceso solo con invitación" })).toBeVisible()
  await expect(page.getByLabel("Correo de trabajo")).toHaveCount(0)
})

test("un piloto terminado muestra el aviso a la empresa", async ({ page }) => {
  await setRegistration(true)
  const email = uniqueEmail("dueno")
  await signUp(page, "Dueña Piloto", email)
  await dismissOnboarding(page)
  await withDb(async (db) => {
    const user = await db.collection("users").findOne({ email })
    await db.collection("workspaces").updateOne(
      { owner: user?._id },
      { $set: { plan: "pilot", name: "Empresa Terminada", pilotEndsAt: new Date(Date.now() - 86_400_000), planLimits: { maxBoards: 50, maxMembers: 25, maxStorageMb: 1024, maxAutomations: 50 } } },
    )
  })
  await page.reload()
  await expect(page.getByText(/El piloto de Empresa Terminada terminó/)).toBeVisible()
})
