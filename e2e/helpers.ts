import fs from "fs"
import { expect, type Page } from "@playwright/test"
import { MongoClient } from "mongodb"
import { STATE_FILE } from "./global-setup"

const mongoUri = () => JSON.parse(fs.readFileSync(STATE_FILE, "utf8")).mongoUri as string

export const verificationCodeFor = async (email: string) => {
  const client = await MongoClient.connect(mongoUri())
  try {
    const user = await client.db().collection("users").findOne({ email: email.toLowerCase() })
    return user?.verificationCode as string
  } finally {
    await client.close()
  }
}

let counter = 0
export const uniqueEmail = (prefix = "persona") => `${prefix}.${Date.now()}.${++counter}@ejemplo.com`

export const signUp = async (page: Page, name: string, email = uniqueEmail()) => {
  await page.goto("/auth?mode=register")
  await page.getByLabel("Nombre").fill(name)
  await page.getByLabel("Correo de trabajo").fill(email)
  await page.getByLabel("Contraseña", { exact: true }).fill("ClaveSegura123")
  await page.getByRole("button", { name: "Crear cuenta" }).click()

  await expect(page.getByRole("heading", { name: "Revisa tu correo" })).toBeVisible()
  await page.getByLabel("Código de verificación").fill(await verificationCodeFor(email))
  await page.getByRole("button", { name: "Verificar y entrar" }).click()
  await expect(page).toHaveURL(/\/dashboard/)
  return email
}

export const dismissOnboarding = async (page: Page) => {
  const skip = page.getByRole("button", { name: "Explorar por mi cuenta" })
  await skip.waitFor({ state: "visible", timeout: 5000 }).catch(() => undefined)
  if (await skip.isVisible()) await skip.click()
  await expect(page.getByRole("dialog")).toHaveCount(0)
}
