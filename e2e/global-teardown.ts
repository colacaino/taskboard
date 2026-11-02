import { execSync } from "child_process"
import fs from "fs"
import type { MongoMemoryServer } from "mongodb-memory-server"
import { STATE_FILE } from "./global-setup"

const kill = (pid?: number) => {
  if (!pid) return
  try {
    if (process.platform === "win32") execSync(`taskkill /pid ${pid} /T /F`, { stdio: "ignore" })
    else process.kill(-pid, "SIGTERM")
  } catch {
  }
}

export default async function globalTeardown() {
  const mongo = (globalThis as Record<string, unknown>).__e2eMongo as MongoMemoryServer | undefined
  if (!fs.existsSync(STATE_FILE)) return
  const state = JSON.parse(fs.readFileSync(STATE_FILE, "utf8")) as { pids: number[]; workDir: string }
  state.pids.forEach(kill)
  await mongo?.stop()
  try {
    fs.rmSync(state.workDir, { recursive: true, force: true })
  } catch {
  }
  fs.rmSync(STATE_FILE, { force: true })
}
