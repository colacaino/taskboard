import { expect, test } from "@playwright/test"
import { dismissOnboarding, signUp } from "./helpers"

test("cambiar el nombre y el tema desde Mi cuenta", async ({ page }) => {
  await signUp(page, "Lucía Paredes")
  await dismissOnboarding(page)

  await page.getByRole("button", { name: "Cuenta de Lucía Paredes" }).click()
  await page.getByRole("menuitem", { name: "Mi cuenta" }).click()
  await expect(page).toHaveURL(/\/account/)

  await page.getByLabel("Nombre").fill("Lucía Paredes Soto")
  await page.getByRole("button", { name: "Guardar perfil" }).click()
  await expect(page.getByText("Perfil actualizado")).toBeVisible()
  await expect(page.getByRole("button", { name: "Cuenta de Lucía Paredes Soto" })).toBeVisible()

  await page.getByText("Oscuro", { exact: true }).click()
  await expect(page.locator("html")).toHaveClass(/dark/)
  await page.reload()
  await expect(page.locator("html")).toHaveClass(/dark/)
})

test("crear un workspace nuevo y una invitación", async ({ page }) => {
  await signUp(page, "Martín Soto")
  await dismissOnboarding(page)

  await page.getByRole("button", { name: /Workspace de Martín Soto/ }).click()
  await page.getByRole("menuitem", { name: "Crear workspace" }).click()
  const dialog = page.getByRole("dialog", { name: "Nuevo workspace" })
  await dialog.getByLabel("Nombre").fill("Cliente Andes")
  await dialog.getByRole("button", { name: "Crear workspace" }).click()
  await expect(page.getByRole("button", { name: /Cliente Andes/ })).toBeVisible()

  await page.getByRole("link", { name: "Workspace" }).click()
  await expect(page.getByRole("heading", { name: "Cliente Andes" })).toBeVisible()
  await page.getByRole("tab", { name: /Personas/ }).click()
  await page.getByRole("button", { name: "Crear enlace" }).click()
  await expect(page.getByText(/\/invitations\/[a-f0-9]{48}/)).toBeVisible()
})

test("el plan gratis bloquea el cuarto tablero compartido con un mensaje claro", async ({ page }) => {
  await signUp(page, "Andrea Ruiz")
  await dismissOnboarding(page)

  for (let i = 1; i <= 4; i++) {
    await page.getByRole("button", { name: "Nuevo tablero" }).first().click()
    const dialog = page.getByRole("dialog", { name: "Nuevo tablero" })
    await dialog.getByLabel("Nombre").fill(`Equipo ${i}`)
    await dialog.getByRole("button", { name: "Opciones avanzadas" }).click()
    await dialog.getByLabel("Clave para unirse").fill("clave123")
    await dialog.getByRole("button", { name: "Crear tablero" }).click()
    if (i < 4) await expect(dialog).toBeHidden()
  }
  await expect(page.getByRole("dialog", { name: "Nuevo tablero" }).getByRole("alert")).toContainText("Límite de tableros alcanzado")
})

test("eliminar un tablero desde su menú pide confirmación", async ({ page }) => {
  await signUp(page, "Paula Díaz")
  await dismissOnboarding(page)
  await page.getByRole("button", { name: "Nuevo tablero" }).first().click()
  const dialog = page.getByRole("dialog", { name: "Nuevo tablero" })
  await dialog.getByLabel("Nombre").fill("Para borrar")
  await dialog.getByText("Solo yo").click()
  await dialog.getByRole("button", { name: "Crear tablero" }).click()

  await page.getByRole("button", { name: "Opciones de Para borrar" }).click()
  await page.getByRole("menuitem", { name: "Eliminar tablero" }).click()
  const confirm = page.getByRole("dialog", { name: '¿Eliminar "Para borrar"?' })
  await expect(confirm).toBeVisible()
  await confirm.getByRole("button", { name: "Eliminar tablero" }).click()
  await expect(page.getByRole("link", { name: "Para borrar" })).toHaveCount(0)
  await expect(page.getByText("Crea tu primer tablero")).toBeVisible()
})
