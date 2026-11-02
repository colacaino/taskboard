import { expect, test } from "@playwright/test"
import { dismissOnboarding, signUp } from "./helpers"

test("precios en pesos, prueba de Pro sin tarjeta y avisos por correo", async ({ page }) => {
  await signUp(page, "Andrea Ruiz")
  await dismissOnboarding(page)

  await page.goto("/workspace/upgrade")
  await expect(page.getByText("$9.990", { exact: true })).toBeVisible()
  await expect(page.getByText("$24.990", { exact: true })).toBeVisible()
  await expect(page.getByText(/Precios en pesos chilenos, IVA incluido/)).toBeVisible()

  await page.getByRole("button", { name: "Empezar la prueba" }).click()
  await expect(page).toHaveURL(/\/workspace\/settings/)
  await expect(page.getByText(/Prueba de Pro hasta el/)).toBeVisible()

  await page.getByRole("link", { name: "Suscribirme a Pro" }).click()
  await expect(page.getByText("En prueba")).toBeVisible()
  await page.getByRole("button", { name: "Suscribirme a Pro" }).click()
  await expect(page.getByText(/Plan cambiado a Pro/)).toBeVisible()
  await expect(page.getByText(/Prueba de Pro hasta el/)).toHaveCount(0)

  await page.goto("/workspace/upgrade")
  await expect(page.getByRole("button", { name: "Empezar la prueba" })).toHaveCount(0)

  await page.goto("/account")
  const toggle = page.getByLabel(/Enviarme los avisos por correo/)
  await expect(toggle).toBeChecked()
  await toggle.uncheck()
  await expect(page.getByText("Ya no te enviaremos avisos por correo")).toBeVisible()
  await page.reload()
  await expect(page.getByLabel(/Enviarme los avisos por correo/)).not.toBeChecked()
})
