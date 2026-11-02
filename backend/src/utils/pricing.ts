export type PaidPlan = "pro" | "team"

export const PRICES_CLP: Record<PaidPlan, number> = {
  pro: 9_990,
  team: 24_990,
}

export const PLAN_NAMES: Record<string, string> = { free: "Gratis", pro: "Pro", team: "Team", enterprise: "Enterprise" }

export const TRIAL_DAYS = 14

export const TRIAL_REMINDER_DAYS = 3

export const formatCLP = (amount: number) => `$${amount.toLocaleString("es-CL")}`

export const webBase = () => (process.env.CLIENT_URL || process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/$/, "")
