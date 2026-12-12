import type { PrismaClient } from "@prisma/client";
import { Router, type RequestHandler } from "express";
import { requireAdmin } from "../auth/authorization.js";
import { listEvents } from "./queries.js";
import {
  addSeats,
  createEvent,
  deleteEvent,
  editEvent,
  getEvent,
  presentEvent,
} from "./service.js";
import {
  discovery,
  id,
  metadata,
  newEvent,
  seatAddition,
} from "./validation.js";

export function eventRoutes(db: PrismaClient, clock: () => Date) {
  const router = Router();
  const discover: RequestHandler = async (req, res) => {
    res.json(await listEvents(db, discovery.parse(req.query), clock()));
  };
  router.get("/", discover);
  router.get("/search", discover);
  router.get("/:id", async (req, res) => {
    res.json({
      data: presentEvent(await getEvent(db, id.parse(req.params.id))),
    });
  });
  router.post("/", requireAdmin, async (req, res) => {
    const event = await createEvent(db, newEvent.parse(req.body), clock());
    res.status(201).json({ data: presentEvent(event) });
  });
  router.put("/:id", requireAdmin, async (req, res) => {
    const event = await editEvent(
      db,
      id.parse(req.params.id),
      metadata.parse(req.body),
      clock,
    );
    res.json({ data: presentEvent(event) });
  });
  router.delete("/:id", requireAdmin, async (req, res) => {
    await deleteEvent(db, id.parse(req.params.id));
    res.sendStatus(204);
  });
  router.post("/:id/add-seats", requireAdmin, async (req, res) => {
    const { seats } = seatAddition.parse(req.body);
    res.json({
      data: presentEvent(await addSeats(db, id.parse(req.params.id), seats)),
    });
  });
  return router;
}
