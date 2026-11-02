import fs from "fs"
import path from "path"
import { fileURLToPath } from "url"
import { createRequire } from "module"

const backendDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..")
const require = createRequire(path.join(backendDir, "package.json"))
const { MongoClient, BSON } = require("mongodb")

const envFile = path.join(backendDir, ".env")
const envUri = fs.existsSync(envFile) ? fs.readFileSync(envFile, "utf8").match(/^MONGODB_URI=(.+)$/m)?.[1].trim() : undefined
const uri = process.env.MONGODB_URI || envUri || "mongodb://localhost:27017/taskboard"

const args = process.argv.slice(2)
const dbFlag = args.indexOf("--db")
const dbName = dbFlag >= 0 ? args.splice(dbFlag, 2)[1] : undefined

const client = await MongoClient.connect(uri)
const db = client.db(dbName)
console.log(`Base: ${db.databaseName}`)

if (args[0] === "--restore") {
  const data = BSON.EJSON.parse(fs.readFileSync(args[1], "utf8"))
  for (const [name, docs] of Object.entries(data.collections)) {
    await db.collection(name).deleteMany({})
    if (docs.length) await db.collection(name).insertMany(docs)
    console.log(`restaurada ${name}: ${docs.length}`)
  }
} else {
  const out = { database: db.databaseName, createdAt: new Date().toISOString(), collections: {} }
  for (const { name } of await db.listCollections().toArray()) {
    out.collections[name] = await db.collection(name).find({}).toArray()
    console.log(`${name}: ${out.collections[name].length}`)
  }
  fs.writeFileSync(args[0], BSON.EJSON.stringify(out, { relaxed: false }, 2))
  console.log("Respaldo en", args[0])
}
await client.close()
