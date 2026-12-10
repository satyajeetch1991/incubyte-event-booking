import express from "express";
import type { PrismaClient } from "@prisma/client";
import { loginUser, registerUser, session } from "./auth/service.js";
import { credentials, registration } from "./auth/validation.js";
import { authenticate } from "./auth/authorization.js";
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
  app.post("/api/auth/login", async (req,res)=>{
    const user = await loginUser(db,credentials.parse(req.body));
    res.json({data:session(user,config.jwtSecret)});
  });
  app.use(["/api/events","/api/bookings"],authenticate(db,config.jwtSecret));
  app.use(handleError);
  return app;
}
