import type { PrismaClient, User } from "@prisma/client";
import type { RequestHandler } from "express";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { ApiError } from "../errors.js";
import { safeUser, tokenAudience, tokenIssuer } from "./service.js";

declare module "express-serve-static-core" {
  interface Locals {
    user?: Pick<User, keyof typeof safeUser>;
  }
}
const subject = z.uuid();
const unauthorized = () =>
  new ApiError(401, "UNAUTHENTICATED", "A valid access token is required.");

export function authenticate(db: PrismaClient, secret: string): RequestHandler {
  return async (req, res, next) => {
    const token = /^Bearer ([^\s]+)$/i.exec(
      req.get("authorization") ?? "",
    )?.[1];
    if (!token) throw unauthorized();
    let claims;
    try {
      claims = jwt.verify(token, secret, {
        algorithms: ["HS256"],
        issuer: tokenIssuer,
        audience: tokenAudience,
        maxAge: "15m",
      });
    } catch {
      throw unauthorized();
    }
    if (typeof claims === "string" || typeof claims.exp !== "number")
      throw unauthorized();
    const id = subject.safeParse(claims.sub);
    if (!id.success) throw unauthorized();
    const user = await db.user.findUnique({
      where: { id: id.data },
      select: safeUser,
    });
    if (!user) throw unauthorized();
    res.locals.user = user;
    next();
  };
}
export const requireAdmin: RequestHandler = (_req, res, next) => {
  if (!res.locals.user) throw unauthorized();
  if (res.locals.user.role !== "ADMIN")
    throw new ApiError(403, "FORBIDDEN", "Administrator access is required.");
  next();
};
