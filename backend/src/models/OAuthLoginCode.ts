import mongoose, { Schema } from "mongoose"

export interface IOAuthLoginCode {
  codeHash: string
  user: mongoose.Types.ObjectId
  createdAt: Date
}

const oauthLoginCodeSchema = new Schema<IOAuthLoginCode>(
  {
    codeHash: { type: String, required: true, unique: true },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    createdAt: { type: Date, default: Date.now, expires: 120 },
  },
  { versionKey: false },
)

export const OAuthLoginCode = mongoose.model<IOAuthLoginCode>("OAuthLoginCode", oauthLoginCodeSchema)
