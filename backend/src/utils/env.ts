export const isDevelopmentEnv = (): boolean => process.env.NODE_ENV === "development" || process.env.NODE_ENV === "test"

const PLACEHOLDER_SECRETS = ["cambia_esto_por_un_secreto_largo_y_aleatorio", "tu_jwt_secret_largo_y_seguro"]

export const productionConfigProblems = (env: NodeJS.ProcessEnv = process.env): string[] => {
  const problems: string[] = []
  const secret = env.JWT_SECRET ?? ""
  if (secret.length < 32 || PLACEHOLDER_SECRETS.includes(secret)) problems.push("JWT_SECRET debe ser aleatorio y tener al menos 32 caracteres")
  if (!env.SUPER_ADMIN_EMAIL?.trim()) problems.push("Falta SUPER_ADMIN_EMAIL")
  if (!env.CORS_ORIGIN?.trim()) problems.push("Falta CORS_ORIGIN")
  if (!env.CLIENT_URL?.trim()) problems.push("Falta CLIENT_URL")
  if (!env.AWS_ACCESS_KEY_ID?.trim() || !env.AWS_SECRET_ACCESS_KEY?.trim() || !env.AWS_S3_BUCKET?.trim()) problems.push("Falta el almacenamiento de archivos (AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_S3_BUCKET)")
  return problems
}
