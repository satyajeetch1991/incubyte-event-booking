import { z } from "zod";
import { createApp } from "./app.js";
import { connectDatabase, databaseUrl } from "./database.js";

const settings = z
  .object({
    DATABASE_URL: databaseUrl,
    JWT_SECRET: z.string().trim().min(32),
    CORS_ORIGIN: z
      .url({ protocol: /^https?$/ })
      .refine((value) => new URL(value).origin === value),
    PORT: z.coerce.number().int().min(0).max(65535).default(3000),
  })
  .safeParse(process.env);

async function start() {
  if (!settings.success) throw new Error("Invalid server configuration");
  const { DATABASE_URL, JWT_SECRET, CORS_ORIGIN, PORT } = settings.data;
  const db = connectDatabase(DATABASE_URL);
  try {
    await db.$connect();
    const app = createApp(db, {
      jwtSecret: JWT_SECRET,
      corsOrigin: CORS_ORIGIN,
    });
    const server = app.listen(PORT, process.env.BIND_HOST ?? "0.0.0.0", () => {
      const address = server.address();
      if (address && typeof address === "object")
        console.info("Listening on port " + address.port);
    });
    server.once("error", async () => {
      console.error("API listener failed.");
      process.exitCode = 1;
      await db.$disconnect();
    });
    const stop = () =>
      server.close(() => {
        void db.$disconnect();
      });
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
  } catch (error) {
    await db.$disconnect();
    throw error;
  }
}
start().catch(() => {
  console.error(
    settings.success ? "API startup failed." : "Invalid server configuration.",
  );
  process.exitCode = 1;
});
