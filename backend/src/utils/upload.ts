import crypto from "crypto"
import fs from "fs"
import path from "path"
import multer from "multer"
import multerS3 from "multer-s3"
import type { RequestHandler } from "express"
import { deleteStoredFiles, s3Bucket, s3Client, uploadedFileUrl, uploadsDir } from "./storage"

const uploadPath = uploadsDir
if (!fs.existsSync(uploadPath)) {
  fs.mkdirSync(uploadPath, { recursive: true })
}

const allowedTypes: Record<string, string[]> = {
  "application/pdf": [".pdf"],
  "image/png": [".png"],
  "image/jpeg": [".jpg", ".jpeg"],
  "application/msword": [".doc"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
}

const buildStoredName = (file: Express.Multer.File) => {
  const ext = allowedTypes[file.mimetype]?.[0] ?? ""
  return `${Date.now()}-${crypto.randomBytes(12).toString("hex")}${ext}`
}

const localStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, uploadPath)
  },
  filename: (_req, file, cb) => {
    cb(null, buildStoredName(file))
  },
})

let s3Storage: multer.StorageEngine | undefined

if (s3Client && s3Bucket) {
  s3Storage = multerS3({
    s3: s3Client,
    bucket: s3Bucket,
    contentType: multerS3.AUTO_CONTENT_TYPE,
    metadata: function (_req, file, cb) {
      cb(null, { fieldName: file.fieldname })
    },
    key: function (_req, file, cb) {
      cb(null, buildStoredName(file))
    },
  })
} else {
  console.warn("⚠️ AWS S3 credentials missing. Using local fallback for uploads.")
}

const fileFilter: multer.Options["fileFilter"] = (_req, file, cb) => {
  const ext = path.extname(file.originalname).toLowerCase()
  const allowedExt = allowedTypes[file.mimetype]
  if (!allowedExt || !allowedExt.includes(ext)) {
    return cb(new Error("UNSUPPORTED_FILE_TYPE"))
  }
  cb(null, true)
}

const imageTypes: Record<string, string[]> = {
  "image/png": [".png"],
  "image/jpeg": [".jpg", ".jpeg"],
  "image/webp": [".webp"],
  "image/gif": [".gif"],
}
const imageName = (file: Express.Multer.File) => `${Date.now()}-${crypto.randomBytes(12).toString("hex")}${imageTypes[file.mimetype]?.[0] ?? ""}`

export const imageUpload = multer({
  storage: s3Client && s3Bucket
    ? multerS3({
        s3: s3Client,
        bucket: s3Bucket,
        contentType: multerS3.AUTO_CONTENT_TYPE,
        key: (_req, file, cb) => cb(null, imageName(file)),
      })
    : multer.diskStorage({ destination: (_req, _file, cb) => cb(null, uploadPath), filename: (_req, file, cb) => cb(null, imageName(file)) }),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase()
    if (!imageTypes[file.mimetype] || (ext && !imageTypes[file.mimetype].includes(ext))) return cb(new Error("UNSUPPORTED_FILE_TYPE"))
    cb(null, true)
  },
})

export const upload = multer({
  storage: s3Storage || localStorage,
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter,
})

export const cleanupUploadOnError: RequestHandler = (req, res, next) => {
  res.on("finish", () => {
    const file = (req as typeof req & { file?: Express.Multer.File & { location?: string } }).file
    if (file && res.statusCode >= 400) void deleteStoredFiles([uploadedFileUrl(file)])
  })
  next()
}
