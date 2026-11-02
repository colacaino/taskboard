import crypto from "crypto"
import Anthropic from "@anthropic-ai/sdk"
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod"
import { z } from "zod"
import logger from "./logger"

export type AiProvider = "local" | "ollama" | "anthropic"

export const AI_MODEL = process.env.AI_MODEL?.trim() || "claude-opus-5-5"
const OLLAMA_URL = (process.env.OLLAMA_URL?.trim() || "http://localhost:11434").replace(/\/$/, "")
const OLLAMA_MODEL = process.env.OLLAMA_MODEL?.trim() || "qwen2.5:3b"

export const AI_DAILY_LIMIT: Record<string, number> = { free: 10, pro: 100, team: 300, enterprise: 1000 }

let client: Anthropic | null | undefined
let testClient: Pick<Anthropic, "messages"> | null = null

export const setAiClientForTests = (fake: Pick<Anthropic, "messages"> | null) => {
  testClient = fake
}

const getClient = (): Pick<Anthropic, "messages"> | null => {
  if (testClient) return testClient
  if (client === undefined) client = process.env.ANTHROPIC_API_KEY ? new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 2, timeout: 60_000 }) : null
  return client
}

export const aiProvider = (): AiProvider => {
  if (testClient) return "anthropic"
  const wanted = process.env.AI_PROVIDER?.trim().toLowerCase()
  if (wanted === "anthropic") return getClient() ? "anthropic" : "local"
  if (wanted === "ollama") return "ollama"
  return "local"
}

export const aiLabel = (provider: AiProvider) =>
  provider === "anthropic" ? `Claude (${AI_MODEL})` : provider === "ollama" ? `IA local (${OLLAMA_MODEL})` : "Asistente de TaskBoard"

export const aiModelId = (provider: AiProvider) => (provider === "anthropic" ? AI_MODEL : provider === "ollama" ? `ollama:${OLLAMA_MODEL}` : "taskboard-local")

export const hashInput = (...parts: string[]) => crypto.createHash("sha256").update(parts.join("\n\u0000\n")).digest("hex")

export class AiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message)
  }
}

export interface AiAnswer<T> {
  result: T
  inputTokens: number
  outputTokens: number
}

const askAnthropic = async <T extends z.ZodType>(schema: T, system: string, content: string): Promise<AiAnswer<z.infer<T>>> => {
  const ai = getClient()
  if (!ai) throw new AiError("La IA no está activada en este servidor.", 503)
  try {
    const response = await ai.messages.parse({
      model: AI_MODEL,
      max_tokens: 8000,
      system,
      messages: [{ role: "user", content }],
      output_config: { format: zodOutputFormat(schema), effort: "low" },
    })
    if (response.stop_reason === "refusal") throw new AiError("La IA no pudo procesar este contenido. Revisa el texto e inténtalo de nuevo.", 422)
    if (response.stop_reason === "max_tokens" || !response.parsed_output)
      throw new AiError("La respuesta de la IA quedó incompleta. Inténtalo de nuevo.", 502)
    return {
      result: response.parsed_output as z.infer<T>,
      inputTokens: response.usage.input_tokens + (response.usage.cache_read_input_tokens ?? 0),
      outputTokens: response.usage.output_tokens,
    }
  } catch (error) {
    if (error instanceof AiError) throw error
    if (error instanceof Anthropic.RateLimitError) throw new AiError("La IA está muy ocupada en este momento. Inténtalo en un minuto.", 503)
    if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
      logger.error("La clave de Anthropic no es válida o no tiene permisos")
      throw new AiError("La IA no está disponible: la clave configurada no es válida.", 503)
    }
    if (error instanceof Anthropic.APIConnectionError) throw new AiError("No se pudo conectar con el servicio de IA. Inténtalo de nuevo.", 503)
    if (error instanceof Anthropic.APIError) {
      logger.error(`Error de la API de Anthropic ${error.status}: ${error.message}`)
      throw new AiError("El servicio de IA respondió con un error. Inténtalo de nuevo.", 502)
    }
    throw error
  }
}

const askOllama = async <T extends z.ZodType>(schema: T, system: string, content: string): Promise<AiAnswer<z.infer<T>>> => {
  const response = await fetch(`${OLLAMA_URL}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: OLLAMA_MODEL,
      stream: false,
      format: z.toJSONSchema(schema),
      options: { temperature: 0.2 },
      messages: [
        { role: "system", content: system },
        { role: "user", content },
      ],
    }),
    signal: AbortSignal.timeout(120_000),
  })
  if (!response.ok) throw new Error(`Ollama respondió ${response.status}: ${await response.text().catch(() => "")}`)
  const body = (await response.json()) as { message?: { content?: string }; prompt_eval_count?: number; eval_count?: number }
  const parsed = schema.safeParse(JSON.parse(body.message?.content ?? ""))
  if (!parsed.success) throw new Error("Ollama devolvió una respuesta que no calza con el formato pedido")
  return { result: parsed.data, inputTokens: body.prompt_eval_count ?? 0, outputTokens: body.eval_count ?? 0 }
}

export const askStructured = async <T extends z.ZodType>(
  schema: T,
  system: string,
  content: string,
  local: () => z.infer<T>,
): Promise<AiAnswer<z.infer<T>> & { provider: AiProvider }> => {
  const provider = aiProvider()
  if (provider === "anthropic") return { ...(await askAnthropic(schema, system, content)), provider }
  if (provider === "ollama") {
    try {
      return { ...(await askOllama(schema, system, content)), provider }
    } catch (error) {
      logger.warn(`Ollama no respondió bien; se usa el motor local. ${error instanceof Error ? error.message : ""}`)
    }
  }
  return { result: local(), inputTokens: 0, outputTokens: 0, provider: "local" }
}
