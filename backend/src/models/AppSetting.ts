import mongoose, { Schema } from "mongoose"

export interface IAppSetting {
  _id: string
  registrationOpen: boolean
}

const appSettingSchema = new Schema<IAppSetting>(
  {
    _id: { type: String, required: true },
    registrationOpen: { type: Boolean, required: true },
  },
  { timestamps: true },
)

export const AppSetting = mongoose.model<IAppSetting>("AppSetting", appSettingSchema)
