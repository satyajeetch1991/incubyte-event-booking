import { z } from "zod";

export const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
export const password = z
  .string()
  .min(1)
  .refine(
    (value) => Buffer.byteLength(value, "utf8") <= 72,
    "Password exceeds 72 UTF-8 bytes.",
  );
export const registration = z.strictObject({
  name: z.string().trim().min(1).max(100),
  email,
  password: password.refine(
    (value) => Array.from(value).length >= 12,
    "Use at least 12 characters.",
  ),
});
export const credentials = z.strictObject({ email, password });
