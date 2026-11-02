import dotenv from "dotenv"
dotenv.config()

import connectDB from "./config/database"
import logger from "./utils/logger"
import { httpServer, io } from "./app"
import { scheduleBillingJobs } from "./utils/billing"
import { schedulePilotJobs } from "./utils/pilot"

const PORT = process.env.PORT || 5000

process.on("unhandledRejection", (reason) => logger.error("Promesa rechazada sin manejar", reason))

const shutdown = (signal: string) => {
  logger.info(`${signal} recibido, cerrando servidor`)
  io.close()
  httpServer.close(() => process.exit(0))
  setTimeout(() => process.exit(1), 10_000).unref()
}
process.on("SIGTERM", () => shutdown("SIGTERM"))
process.on("SIGINT", () => shutdown("SIGINT"))

connectDB().then(() => {
  httpServer.listen(PORT, () => {
    logger.info(`Servidor corriendo en puerto ${PORT} [${process.env.NODE_ENV ?? "development"}]`)
  })
  scheduleBillingJobs()
  schedulePilotJobs(io)
})
