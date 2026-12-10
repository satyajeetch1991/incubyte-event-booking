import express from "express";
import type { PrismaClient } from "@prisma/client";
import { registerUser, session } from "./auth/service.js";
import { registration } from "./auth/validation.js";
import { handleError } from "./errors.js";

export function createApp(
  db: PrismaClient,
  config: { jwtSecret: string; corsOrigin: string },
) {
  const app = express();
  app.use(express.json({ limit: "16kb" }));
  app.post("/api/auth/register", async (req, res) => {
    const user = await registerUser(db, registration.parse(req.body));
    res.status(201).json({ data: session(user, config.jwtSecret) });
  });
  app.use(handleError);
  return app;
}
