import { Prisma, type PrismaClient, type User } from "@prisma/client";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import type { z } from "zod";
import { ApiError } from "../errors.js";
import type { credentials, registration } from "./validation.js";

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
  const { id, name, email, role } = user;
  return {
    user: { id, name, email, role },
    accessToken,
    tokenType: "Bearer",
    expiresIn,
  };
}

// Unknown users perform the same bcrypt comparison as existing users.
const missingUserHash = bcrypt.hash("unused credential placeholder", 12);
export async function loginUser(
  db: PrismaClient,
  input: z.infer<typeof credentials>,
) {
  const user = await db.user.findUnique({
    where: { email: input.email },
    select: { ...safeUser, passwordHash: true },
  });
  const matches = await bcrypt.compare(
    input.password,
    user?.passwordHash ?? (await missingUserHash),
  );
  if (!user || !matches)
    throw new ApiError(
      401,
      "INVALID_CREDENTIALS",
      "Invalid email or password.",
    );
  return user;
}

export async function createAccount(
  db: PrismaClient,
  input: z.infer<typeof registration>,
  role: User["role"],
) {
  const passwordHash = await bcrypt.hash(input.password, 12);
  try {
    return await db.user.create({
      data: { email: input.email, name: input.name, passwordHash, role },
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
