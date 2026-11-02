export const PLAN_PRICES_CLP = { pro: 9_990, team: 24_990 } as const
export const TRIAL_DAYS = 14
export const formatCLP = (amount: number) => `$${amount.toLocaleString("es-CL")}`
export interface Plan {
  key: "free" | "pro" | "team" | "enterprise"
  name: string
  price: string
  period?: string
  summary: string
  features: string[]
  highlighted?: boolean
}

export const PLANS: Plan[] = [
  {
    key: "free",
    name: "Gratis",
    price: "$0",
    summary: "Para probar con tu equipo.",
    features: ["3 tableros compartidos", "Tableros personales sin límite", "Hasta 5 personas", "2 automatizaciones por tablero"],
  },
  {
    key: "pro",
    name: "Pro",
    price: formatCLP(PLAN_PRICES_CLP.pro),
    period: "al mes por workspace, IVA incluido",
    summary: "Equipos que ya trabajan a diario en TaskBoard.",
    features: ["20 tableros compartidos", "Hasta 20 personas", "20 automatizaciones por tablero", "Métricas y exportación a CSV"],
    highlighted: true,
  },
  {
    key: "team",
    name: "Team",
    price: formatCLP(PLAN_PRICES_CLP.team),
    period: "al mes por workspace, IVA incluido",
    summary: "Varias áreas o clientes en un mismo espacio.",
    features: ["100 tableros compartidos", "Hasta 100 personas", "100 automatizaciones por tablero", "Métricas y exportación a CSV"],
  },
  {
    key: "enterprise",
    name: "Enterprise",
    price: "A medida",
    summary: "Sin límites de tableros, personas ni automatizaciones.",
    features: ["Todo sin límite", "Facturación anual", "Acompañamiento en la puesta en marcha"],
  },
]

export const SALES_EMAIL = "ventas@taskboard.app"
