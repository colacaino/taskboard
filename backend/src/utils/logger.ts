const isDev = process.env.NODE_ENV !== "production"

type LogLevel = "info" | "warn" | "error" | "debug"

const LEVEL_PREFIX: Record<LogLevel, string> = {
    info: "[INFO]",
    warn: "[WARN]",
    error: "[ERROR]",
    debug: "[DEBUG]",
}

function log(level: LogLevel, message: string, meta?: unknown): void {
    const ts = new Date().toISOString()
    const prefix = `${ts} ${LEVEL_PREFIX[level]}`
    const out = `${prefix} ${message}`

    if (meta !== undefined) {
        const metaStr =
            meta instanceof Error
                ? `\n${meta.stack ?? meta.message}`
                : `\n${JSON.stringify(meta, null, isDev ? 2 : 0)}`
        level === "error" ? console.error(out, metaStr) : console.log(out, metaStr)
    } else {
        level === "error" ? console.error(out) : console.log(out)
    }
}

const logger = {
    info: (message: string, meta?: unknown) => log("info", message, meta),
    warn: (message: string, meta?: unknown) => log("warn", message, meta),
    error: (message: string, meta?: unknown) => log("error", message, meta),
    debug: (message: string, meta?: unknown) => {
        if (isDev) log("debug", message, meta)
    },
    stream: {
        write: (message: string) => log("info", message.trim()),
    },
}

export default logger
