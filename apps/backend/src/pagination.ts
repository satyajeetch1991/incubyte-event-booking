import { z } from "zod";

const pgIntMax = 2147483647;
const positiveInteger = z
  .string()
  .regex(/^[1-9]\d*$/)
  .transform(Number)
  .pipe(z.int().positive());
export const pageFields = {
  page: positiveInteger.pipe(z.number().max(pgIntMax)).default(1),
  pageSize: positiveInteger.pipe(z.number().max(100)).default(20),
};
export type Page = { page: number; pageSize: number };
export const validOffset = (q: Page) => (q.page - 1) * q.pageSize <= pgIntMax;
export const pagination = z
  .strictObject(pageFields)
  .refine(validOffset, "Page offset is too large.");
