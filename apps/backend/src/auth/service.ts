import { Prisma, type PrismaClient, type User } from "@prisma/client";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import type { z } from "zod";
import { ApiError } from "../errors.js";
import type { registration } from "./validation.js";

export const tokenIssuer = "event-booking-api";
export const tokenAudience = "event-booking-spa";
const expiresIn = 900;
export const safeUser = {
  id: true,
  name: true,
  email: true,
  role: true,
} as const;

export function session(
  user: Pick<User, keyof typeof safeUser>,
  secret: string,
) {
  const accessToken = jwt.sign({}, secret, {
    algorithm: "HS256",
    subject: user.id,
    issuer: tokenIssuer,
    audience: tokenAudience,
    expiresIn,
  });
  return { user, accessToken, tokenType: "Bearer", expiresIn };
}

export async function registerUser(
  db: PrismaClient,
  input: z.infer<typeof registration>,
) {
  const passwordHash = await bcrypt.hash(input.password, 12);
  try {
    return await db.user.create({
      data: { email: input.email, name: input.name, passwordHash },
      select: safeUser,
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new ApiError(
        409,
        "EMAIL_TAKEN",
        "This email is already registered.",
      );
    }
    throw error;
  }
}
