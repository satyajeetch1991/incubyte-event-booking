import { Prisma, type PrismaClient, type Event } from "@prisma/client";
import { ApiError } from "../errors.js";
import { maxSeats, type NewEvent, type EventMetadata } from "./validation.js";

export const notFound = () =>
  new ApiError(404, "EVENT_NOT_FOUND", "Event not found.");
export const presentEvent = (event: Event) => ({
  ...event,
  ticketPrice: event.ticketPrice.toFixed(2),
});

function requireFuture(start: Date, now: Date) {
  if (start <= now)
    throw new ApiError(400, "INVALID_START", "Choose a future start time.");
}

async function withUniqueCode(write: () => Promise<Event>) {
  try {
    return await write();
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new ApiError(
        409,
        "EVENT_CODE_TAKEN",
        "This event code is already in use.",
      );
    }
    throw error;
  }
}

export async function createEvent(db: PrismaClient, data: NewEvent, now: Date) {
  requireFuture(data.startsAt, now);
  return withUniqueCode(() =>
    db.event.create({ data: { ...data, capacity: data.availableSeats } }),
  );
}
export async function getEvent(db: PrismaClient, id: string) {
  const event = await db.event.findUnique({ where: { id } });
  if (!event) throw notFound();
  return event;
}

// Serialize decisions about booking history with writes to the same event.
export async function lockEvent(tx: Prisma.TransactionClient, id: string) {
  const [event] = await tx.$queryRaw<
    { startsAt: Date }[]
  >`SELECT starts_at AS "startsAt" FROM events WHERE id = ${id}::uuid FOR UPDATE`;
  if (!event) throw notFound();
  return event;
}
const hasHistory = async (tx: Prisma.TransactionClient, eventId: string) =>
  Boolean(
    await tx.booking.findFirst({ where: { eventId }, select: { id: true } }),
  );

export function editEvent(
  db: PrismaClient,
  id: string,
  data: EventMetadata,
  clock: () => Date,
) {
  return withUniqueCode(() =>
    db.$transaction(async (tx) => {
      const current = await lockEvent(tx, id);
      if (current.startsAt.getTime() !== data.startsAt.getTime()) {
        if (await hasHistory(tx, id))
          throw new ApiError(
            409,
            "EVENT_SCHEDULE_LOCKED",
            "Bookings already exist for this start time.",
          );
        requireFuture(data.startsAt, clock());
      }
      return tx.event.update({ where: { id }, data });
    }),
  );
}
export function deleteEvent(db: PrismaClient, id: string) {
  return db.$transaction(async (tx) => {
    await lockEvent(tx, id);
    if (await hasHistory(tx, id))
      throw new ApiError(
        409,
        "EVENT_HAS_BOOKINGS",
        "Events with booking history cannot be deleted.",
      );
    await tx.event.delete({ where: { id } });
  });
}
export async function addSeats(db: PrismaClient, id: string, seats: number) {
  const [event] = await db.event.updateManyAndReturn({
    where: { id, capacity: { lte: maxSeats - seats } },
    data: {
      capacity: { increment: seats },
      availableSeats: { increment: seats },
    },
  });
  if (event) return event;
  await getEvent(db, id);
  throw new ApiError(
    400,
    "CAPACITY_LIMIT",
    "This addition exceeds the maximum capacity.",
  );
}
