import { z } from "zod";
import { pageFields, validOffset } from "../pagination.js";

export const maxSeats = 2147483647;
const text = z.string().trim().min(1).max(200);
const instant = z.iso
  .datetime({ offset: true })
  .transform((value) => new Date(value))
  .refine((date) => Number.isFinite(date.getTime()));
const money = z
  .string()
  .regex(
    /^(0|[1-9]\d{0,9})(\.\d{1,2})?$/,
    "Use a nonnegative decimal price with up to two fractional digits.",
  );
export const id = z.uuid();
export const metadata = z.strictObject({
  code: text.toUpperCase(),
  name: text,
  venue: text,
  category: text,
  startsAt: instant,
  ticketPrice: money,
});
export const newEvent = metadata.extend({
  availableSeats: z.int().min(0).max(maxSeats),
});
export const seatAddition = z.strictObject({
  seats: z.int().positive().max(maxSeats),
});
export const discovery = z
  .strictObject({
    name: text.optional(),
    venue: text.optional(),
    category: text.optional(),
    from: instant.optional(),
    to: instant.optional(),
    minPrice: money.optional(),
    maxPrice: money.optional(),
    sort: z
      .enum(["startsAt", "-startsAt", "ticketPrice", "-ticketPrice"])
      .default("startsAt"),
    ...pageFields,
  })
  .refine(
    (q) => !q.from || !q.to || q.from < q.to,
    "Date range must end after it starts.",
  )
  .refine(
    (q) =>
      q.minPrice === undefined ||
      q.maxPrice === undefined ||
      Number(q.minPrice) <= Number(q.maxPrice),
    "Invalid price range.",
  )
  .refine(validOffset, "Page offset is too large.");
export type EventMetadata = z.infer<typeof metadata>;
export type NewEvent = z.infer<typeof newEvent>;
export type Discovery = z.infer<typeof discovery>;
