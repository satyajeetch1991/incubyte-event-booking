import EmbeddedPostgres from "embedded-postgres";
import { randomBytes } from "node:crypto";
import { spawn, execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const backend = fileURLToPath(new URL("../", import.meta.url));
const frontend = resolve(backend, "../frontend");
const local = resolve(backend, "../../.local");
await mkdir(local, { recursive: true, mode: 0o700 });
const envFile = join(local, "development.env");
if (!existsSync(envFile)) {
  const password = randomBytes(32).toString("hex");
  await writeFile(
    envFile,
    [
      "DATABASE_URL=postgresql://postgres:" +
        password +
        "@127.0.0.1:55433/event_booking",
      "JWT_SECRET=" + randomBytes(48).toString("hex"),
      "CORS_ORIGIN=http://localhost:5173",
      "PORT=3000",
    ].join("\n") + "\n",
    { mode: 0o600, flag: "wx" },
  );
}
const settings = Object.fromEntries(
  (await readFile(envFile, "utf8"))
    .trim()
    .split(/\r?\n/)
    .map((line) => {
      const i = line.indexOf("=");
      return [line.slice(0, i), line.slice(i + 1)];
    }),
);
const env = {
  ...process.env,
  ...settings,
  BIND_HOST: "127.0.0.1",
  API_TARGET: "http://127.0.0.1:3000",
};
const databaseDir = join(local, "postgres");
const pg = new EmbeddedPostgres({
  databaseDir,
  port: 55433,
  user: "postgres",
  password: new URL(settings.DATABASE_URL).password,
  authMethod: "scram-sha-256",
  postgresFlags: ["-h", "127.0.0.1"],
  initdbFlags: ["--encoding=UTF8", "--locale=C"],
  persistent: true,
  onLog() {},
});
const children = [];
let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill();
  await pg.stop();
}
process.once("SIGTERM", () => void stop());
process.once("SIGINT", () => void stop());
try {
  if (!existsSync(join(databaseDir, "PG_VERSION"))) await pg.initialise();
  await pg.start();
  const client = pg.getPgClient("postgres", "127.0.0.1");
  await client.connect();
  let exists;
  try {
    exists = (
      await client.query(
        "SELECT 1 FROM pg_database WHERE datname='event_booking'",
      )
    ).rowCount;
  } finally {
    await client.end();
  }
  if (!exists) await pg.createDatabase("event_booking");
  const require = createRequire(import.meta.url);
  const prisma = join(
    dirname(require.resolve("prisma/package.json")),
    require("prisma/package.json").bin.prisma,
  );
  execFileSync(process.execPath, [prisma, "migrate", "deploy"], {
    cwd: backend,
    env,
    stdio: "inherit",
  });
  const viteRequire = createRequire(join(frontend, "package.json"));
  const vite = join(
    dirname(viteRequire.resolve("vite/package.json")),
    viteRequire("vite/package.json").bin.vite,
  );
  function launch(args, cwd) {
    const child = spawn(process.execPath, args, {
      cwd,
      env,
      stdio: "inherit",
      windowsHide: true,
    });
    children.push(child);
    return new Promise((resolve, reject) => {
      child.once("error", reject);
      child.once("exit", (code) => resolve(code));
    });
  }
  const code = await Promise.race([
    launch(["dist/server.js"], backend),
    launch(
      [vite, "--host", "localhost", "--port", "5173", "--strictPort"],
      frontend,
    ),
  ]);
  if (!stopping && code !== 0) process.exitCode = 1;
} finally {
  await stop();
}
