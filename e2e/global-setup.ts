import { spawn, type ChildProcess } from "child_process"
import fs from "fs"
import os from "os"
import path from "path"
import { MongoMemoryServer } from "mongodb-memory-server"

export const API_PORT = 5099
export const WEB_PORT = 5199
export const STATE_FILE = path.join(os.tmpdir(), "taskboard-e2e-state.json")

const root = path.resolve(__dirname, "..")

const waitFor = async (url: string, timeoutMs = 90_000) => {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(url)
      if (res.ok) return
    } catch {
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  throw new Error(`No respondió a tiempo: ${url}`)
}

const start = (command: string, args: string[], options: { cwd: string; env: NodeJS.ProcessEnv; log: string }): ChildProcess => {
  const out = fs.openSync(options.log, "w")
  return spawn(command, args, { cwd: options.cwd, env: options.env, stdio: ["ignore", out, out], shell: true, detached: false })
}

export default async function globalSetup() {
  const mongo = await MongoMemoryServer.create()
  const mongoUri = mongo.getUri("taskboard-e2e")

  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "taskboard-e2e-"))
  const backend = start(
    `"${path.join(root, "backend", "node_modules", ".bin", process.platform === "win32" ? "ts-node.cmd" : "ts-node")}"`,
    ["--transpile-only", "--project", `"${path.join(root, "backend", "tsconfig.json")}"`, `"${path.join(root, "backend", "src", "server.ts")}"`],
    {
      cwd: workDir,
      log: path.join(workDir, "backend.log"),
      env: {
        ...process.env,
        NODE_PATH: path.join(root, "backend", "node_modules"),
        PORT: String(API_PORT),
        NODE_ENV: "test",
        MONGODB_URI: mongoUri,
        JWT_SECRET: "e2e-secret",
        CORS_ORIGIN: `http://localhost:${WEB_PORT}`,
        SMTP_HOST: "",
        STRIPE_SECRET_KEY: "",
        AWS_ACCESS_KEY_ID: "",
      },
    },
  )

  const web = start("npx", ["vite", "--port", String(WEB_PORT), "--strictPort"], {
    cwd: path.join(root, "frontend"),
    log: path.join(workDir, "vite.log"),
    env: { ...process.env, VITE_API_URL: `http://localhost:${API_PORT}/api` },
  })

  fs.writeFileSync(
    STATE_FILE,
    JSON.stringify({ mongoUri, workDir, pids: [backend.pid, web.pid], mongoPid: (mongo.instanceInfo?.instance as { childProcess?: { pid?: number } })?.childProcess?.pid }),
  )
  ;(globalThis as Record<string, unknown>).__e2eMongo = mongo

  await waitFor(`http://localhost:${API_PORT}/api/health`)
  await waitFor(`http://localhost:${WEB_PORT}/`)
}
