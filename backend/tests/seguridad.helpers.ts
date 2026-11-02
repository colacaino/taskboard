import jwt from "jsonwebtoken"

export const signAs = (userId: string) => jwt.sign({ userId }, process.env.JWT_SECRET as string)
