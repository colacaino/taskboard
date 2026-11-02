import mongoose from "mongoose"
import logger from "../utils/logger"

const connectDB = async (): Promise<void> => {
  try {
    const conn = await mongoose.connect(process.env.MONGODB_URI as string)
    logger.info(`MongoDB conectado: ${conn.connection.host}`)
  } catch (error) {
    logger.error("Error conectando a MongoDB:", error)
    process.exit(1)
  }
}

export default connectDB
