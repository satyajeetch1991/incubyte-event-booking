import express from "express";
import type { PrismaClient } from "@prisma/client";
import { loginUser, createAccount, session } from "./auth/service.js";
import cors from "cors";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { credentials, registration } from "./auth/validation.js";
import { authenticate } from "./auth/authorization.js";
import { handleError } from "./errors.js";
import { eventRoutes } from "./events/routes.js";
import { bookingRoutes } from "./bookings/routes.js";

export function createApp(
  db: PrismaClient,
  config: { jwtSecret: string; corsOrigin: string },
  clock?: () => Date,
) {
  const app = express();
  app.use(helmet());
  app.use(cors({ origin: [config.corsOrigin] }));
  app.use(
    "/api/auth",
    (_req, res, next) => {
      res.set("Cache-Control", "no-store");
      next();
    },
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 30,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: {
        error: {
          code: "RATE_LIMITED",
          message: "Too many authentication requests. Try again later.",
        },
      },
    }),
  );
  app.use(express.json({ limit: "16kb" }));
  app.post("/api/auth/register", async (req, res) => {
    const user = await createAccount(db, registration.parse(req.body), "USER");
    res.status(201).json({ data: session(user, config.jwtSecret) });
  });
  app.post("/api/auth/login", async (req, res) => {
    const user = await loginUser(db, credentials.parse(req.body));
    res.json({ data: session(user, config.jwtSecret) });
  });
  app.use(["/api/events", "/api/bookings"], authenticate(db, config.jwtSecret));
  app.use("/api/events", eventRoutes(db, clock ?? (() => new Date())));
  app.use("/api", bookingRoutes(db, clock));
  app.use((_req, res) => {
    res
      .status(404)
      .json({ error: { code: "NOT_FOUND", message: "Resource not found." } });
  });
  app.use(handleError);
  return app;
}
