import fs from "fs"
import os from "os"
import path from "path"
import { afterAll, beforeAll } from "vitest"
import mongoose from "mongoose"
import { MongoMemoryServer } from "mongodb-memory-server"

process.env.NODE_ENV = "test"
process.env.JWT_SECRET = "test-secret-no-usar-en-produccion"
process.env.MONGODB_URI = "mongodb://placeholder"
delete process.env.STRIPE_SECRET_KEY
delete process.env.SMTP_HOST
delete process.env.AWS_ACCESS_KEY_ID

const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "taskboard-test-"))
process.chdir(workDir)

let mongo: MongoMemoryServer

beforeAll(async () => {
  mongo = await MongoMemoryServer.create()
  await mongoose.connect(mongo.getUri())
})

afterAll(async () => {
  await mongoose.disconnect()
  await mongo?.stop()
  process.chdir(os.tmpdir())
  fs.rmSync(workDir, { recursive: true, force: true })
})
