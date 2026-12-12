import { Prisma, type PrismaClient } from "@prisma/client";
import type { Discovery } from "./validation.js";
import { presentEvent } from "./service.js";

// PostgreSQL ILIKE treats these characters as patterns even in bound parameters.
const literal = (value: string) => value.replace(/[\\%_]/g, "\\$&");

export async function listEvents(db: PrismaClient, q: Discovery, now: Date) {
  const where: Prisma.EventWhereInput = {
    startsAt: {
      gt: now,
      ...(q.from && { gte: q.from }),
      ...(q.to && { lt: q.to }),
    },
    ...(q.name && { name: { contains: literal(q.name), mode: "insensitive" } }),
    ...(q.venue && {
      venue: { contains: literal(q.venue), mode: "insensitive" },
    }),
    ...(q.category && {
      category: { equals: literal(q.category), mode: "insensitive" },
    }),
    ticketPrice: {
      ...(q.minPrice && { gte: q.minPrice }),
      ...(q.maxPrice && { lte: q.maxPrice }),
    },
  };
  const field = q.sort.endsWith("ticketPrice") ? "ticketPrice" : "startsAt";
  const direction = q.sort.startsWith("-") ? "desc" : "asc";
  const [events, total] = await db.$transaction(
    [
      db.event.findMany({
        where,
        orderBy: [{ [field]: direction }, { id: "asc" }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      db.event.count({ where }),
    ],
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  );
  return {
    data: events.map(presentEvent),
    meta: { page: q.page, pageSize: q.pageSize, total },
  };
}
