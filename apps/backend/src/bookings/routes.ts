import type { PrismaClient } from "@prisma/client";
import { Router, type Response } from "express";
import { z } from "zod";
import { ApiError } from "../errors.js";
import { id } from "../events/validation.js";
import {
  bookingHistory,
  cancelBooking,
  presentBooking,
  reserve,
} from "./service.js";
import { pagination } from "../pagination.js";

function userId(res: Response) {
  if (!res.locals.user)
    throw new ApiError(
      401,
      "UNAUTHENTICATED",
      "A valid access token is required.",
    );
  return res.locals.user.id;
}
const bookingBody = z.strictObject({ tickets: z.unknown() });
export function bookingRoutes(db: PrismaClient, clock?: () => Date) {
  const router = Router();
  router.post("/events/:id/book", async (req, res) => {
    const { tickets } = bookingBody.parse(req.body);
    const booking = await reserve(
      db,
      id.parse(req.params.id),
      userId(res),
      tickets,
      clock,
    );
    res.status(201).json({ data: presentBooking(booking) });
  });
  router.get("/bookings/me", async (req, res) => {
    res.json(
      await bookingHistory(db, userId(res), pagination.parse(req.query), clock),
    );
  });
  router.post("/bookings/:id/cancel", async (req, res) => {
    z.strictObject({}).optional().parse(req.body);
    const booking = await cancelBooking(
      db,
      id.parse(req.params.id),
      userId(res),
      clock,
    );
    res.json({ data: { ...presentBooking(booking), canCancel: false } });
  });
  return router;
}
