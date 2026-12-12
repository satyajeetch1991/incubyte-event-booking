import type { Booking, Prisma, PrismaClient } from "@prisma/client";
import { z } from "zod";
import { ApiError } from "../errors.js";
import { lockEvent } from "../events/service.js";
import { maxSeats } from "../events/validation.js";
import type { Page } from "../pagination.js";

type Clock = () => Date;
const ticketCount = z.int().positive().max(maxSeats);

async function decisionTime(tx: Prisma.TransactionClient, clock?: Clock) {
  if (clock) return clock();
  const [row] = await tx.$queryRaw<
    [{ now: Date }]
  >`SELECT clock_timestamp() AS now`;
  return row.now;
}

function ensureUpcoming(start: Date, now: Date) {
  if (start <= now)
    throw new ApiError(409, "EVENT_STARTED", "This event has already started.");
}

export function presentBooking(booking: Booking) {
  return {
    ...booking,
    unitPriceAtBooking: booking.unitPriceAtBooking.toFixed(2),
    totalPrice: booking.totalPrice.toFixed(2),
  };
}

export async function reserve(
  db: PrismaClient,
  eventId: string,
  userId: string,
  quantity: unknown,
  clock?: Clock,
) {
  const tickets = ticketCount.parse(quantity);
  return db.$transaction(async (tx) => {
    const event = await lockEvent(tx, eventId);
    const now = await decisionTime(tx, clock);
    ensureUpcoming(event.startsAt, now);
    // PostgreSQL multiplies NUMERIC values exactly, including large group totals.
    const [price] = await tx.$queryRaw<
      { unit: Prisma.Decimal; total: Prisma.Decimal }[]
    >`
      UPDATE events SET available_seats = available_seats - ${tickets}::integer
      WHERE id = ${eventId}::uuid AND available_seats >= ${tickets}::integer AND starts_at > ${now}
      RETURNING ticket_price AS unit, ticket_price * ${tickets}::integer AS total`;
    if (!price)
      throw new ApiError(
        409,
        "INSUFFICIENT_SEATS",
        "There are too few seats available.",
      );
    return tx.booking.create({
      data: {
        eventId,
        userId,
        tickets,
        bookedAt: now,
        unitPriceAtBooking: price.unit,
        totalPrice: price.total,
      },
    });
  });
}

export function cancelBooking(
  db: PrismaClient,
  id: string,
  userId: string,
  clock?: Clock,
) {
  return db.$transaction(async (tx) => {
    const owned = await tx.booking.findFirst({
      where: { id, userId },
      select: { eventId: true },
    });
    if (!owned)
      throw new ApiError(404, "BOOKING_NOT_FOUND", "Booking not found.");
    const event = await lockEvent(tx, owned.eventId);
    ensureUpcoming(event.startsAt, await decisionTime(tx, clock));
    const [cancelled] = await tx.booking.updateManyAndReturn({
      where: { id, userId, status: "CONFIRMED" },
      data: { status: "CANCELLED" },
    });
    if (!cancelled)
      throw new ApiError(
        409,
        "ALREADY_CANCELLED",
        "This booking has already been cancelled.",
      );
    await tx.event.update({
      where: { id: owned.eventId },
      data: { availableSeats: { increment: cancelled.tickets } },
    });
    return cancelled;
  });
}

export function bookingHistory(
  db: PrismaClient,
  userId: string,
  { page, pageSize }: Page,
  clock?: Clock,
) {
  return db.$transaction(
    async (tx) => {
      const now = await decisionTime(tx, clock);
      const where = { userId };
      const bookings = await tx.booking.findMany({
        where,
        orderBy: [{ bookedAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          event: {
            select: {
              id: true,
              code: true,
              name: true,
              venue: true,
              category: true,
              startsAt: true,
            },
          },
        },
      });
      const total = await tx.booking.count({ where });
      const data = bookings.map(({ event, ...booking }) => ({
        ...presentBooking(booking),
        event,
        canCancel: booking.status === "CONFIRMED" && now < event.startsAt,
      }));
      return { data, meta: { page, pageSize, total } };
    },
    { isolationLevel: "RepeatableRead" },
  );
}
