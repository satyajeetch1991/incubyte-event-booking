import { connectDatabase } from "./database.js";
import { createAccount } from "./auth/service.js";
import { registration } from "./auth/validation.js";
import { ApiError } from "./errors.js";

async function readInput() {
  if (process.stdin.isTTY) throw new Error("pipe input");
  let text = "";
  process.stdin.setEncoding("utf8");
  for await (const chunk of process.stdin) {
    text += chunk;
    if (Buffer.byteLength(text) > 16384) throw new Error("input too large");
  }
  return registration.parse(JSON.parse(text));
}

async function provision() {
  const input = await readInput().catch(() => {
    throw new ApiError(
      400,
      "INVALID_INPUT",
      "Invalid administrator input. Supply name, email and password as JSON on standard input.",
    );
  });
  const db = connectDatabase(process.env.DATABASE_URL ?? "");
  try {
    await createAccount(db, input, "ADMIN");
    console.info("Administrator created.");
  } catch (error) {
    if (!(error instanceof ApiError && error.code === "EMAIL_TAKEN"))
      throw error;
    const existing = await db.user.findUnique({
      where: { email: input.email },
      select: { role: true },
    });
    if (existing?.role !== "ADMIN")
      throw new ApiError(
        409,
        "EMAIL_TAKEN",
        "This email already belongs to a user. Provision a separate administrator account.",
      );
    console.info("Administrator already exists.");
  } finally {
    await db.$disconnect();
  }
}
provision().catch((error) => {
  console.error(
    error instanceof ApiError
      ? error.message
      : "Administrator provisioning failed.",
  );
  process.exitCode = 1;
});
