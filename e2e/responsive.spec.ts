import { expect, test } from "@playwright/test"
import { dismissOnboarding, signUp } from "./helpers"

test("en móvil la navegación vive en un cajón y no hay scroll horizontal", async ({ page }) => {
  await page.goto("/")
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow).toBeLessThanOrEqual(0)

  await signUp(page, "Persona Móvil")
  await dismissOnboarding(page)
  await page.getByRole("button", { name: "Abrir menú" }).click()
  const drawer = page.getByRole("dialog", { name: "Menú" })
  await expect(drawer.getByRole("link", { name: "Mis tareas" })).toBeVisible()
  await drawer.getByRole("link", { name: "Mis tareas" }).click()
  await expect(page).toHaveURL(/\/my-tasks/)
  await expect(drawer).toBeHidden()
})
