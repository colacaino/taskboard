import { expect, test } from "@playwright/test"
import { dismissOnboarding, signUp } from "./helpers"

test("filtrar el tablero por responsable: asignadas a mí y sin responsable", async ({ page }) => {
  await signUp(page, "Andrea Ruiz")
  await dismissOnboarding(page)
  await page.getByRole("button", { name: "Nuevo tablero" }).first().click()
  const create = page.getByRole("dialog", { name: "Nuevo tablero" })
  await create.getByLabel("Nombre").fill("Depto 302")
  await create.getByText("Mi equipo").click()
  await create.getByRole("button", { name: "Opciones avanzadas" }).click()
  await create.getByLabel("Clave para unirse").fill("clave123")
  await create.getByRole("button", { name: "Crear tablero" }).click()
  await page.getByRole("link", { name: "Depto 302" }).click()

  for (const [title, mine] of [["Pintar living", true], ["Instalar enchufes", false]] as const) {
    await page.getByRole("button", { name: "Nueva tarea", exact: true }).click()
    const dialog = page.getByRole("dialog", { name: "Nueva tarea" })
    await dialog.getByLabel("Título").fill(title)
    if (mine) await dialog.getByRole("button", { name: "Andrea Ruiz" }).click()
    await dialog.getByRole("button", { name: "Crear tarea" }).click()
    await expect(dialog).toHaveCount(0)
  }

  const filter = page.getByLabel("Filtrar por responsable")
  await filter.selectOption("me")
  await expect(page.getByText("1 de 2 tareas")).toBeVisible()
  await expect(page.getByRole("button", { name: "Pintar living", exact: true })).toBeVisible()
  await expect(page.getByRole("button", { name: "Instalar enchufes", exact: true })).toHaveCount(0)

  await filter.selectOption("none")
  await expect(page.getByRole("button", { name: "Instalar enchufes", exact: true })).toBeVisible()
  await expect(page.getByRole("button", { name: "Pintar living", exact: true })).toHaveCount(0)

  await page.getByRole("button", { name: "Quitar filtros" }).click()
  await expect(page.getByText("2 tareas", { exact: true })).toBeVisible()
})
