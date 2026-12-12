import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";

const require = createRequire(import.meta.url);
let url = process.env.TEST_DATABASE_URL;
let cluster;
let databaseDir;
try {
  if (!url) {
    const port = Number(process.env.TEST_POSTGRES_PORT ?? 55432);
    const password = randomBytes(24).toString("hex");
    databaseDir = await mkdtemp(join(tmpdir(), "booking-pg-"));
    cluster = new EmbeddedPostgres({
      databaseDir,
      port,
      password,
      user: "postgres",
      authMethod: "scram-sha-256",
      postgresFlags: ["-h", "127.0.0.1"],
      initdbFlags: ["--encoding=UTF8", "--locale=C"],
      persistent: true,
      onLog() {},
    });
    await cluster.initialise();
    await cluster.start();
    await cluster.createDatabase("event_booking_test");
    url = `postgresql://postgres:${password}@127.0.0.1:${port}/event_booking_test`;
  }
  if (!new URL(url).pathname.endsWith("_test")) {
    throw new Error(
      "TEST_DATABASE_URL must identify a dedicated database ending in _test.",
    );
  }
  const options = {
    env: {
      ...process.env,
      DATABASE_URL: url,
      TEST_DATABASE_URL: url,
      JWT_SECRET: randomBytes(32).toString("hex"),
    },
    stdio: "inherit",
  };
  const prismaCli = join(
    dirname(require.resolve("prisma/package.json")),
    require("prisma/package.json").bin.prisma,
  );
  execFileSync(process.execPath, [prismaCli, "migrate", "deploy"], options);
  execFileSync(
    process.execPath,
    [
      prismaCli,
      "migrate",
      "diff",
      "--from-config-datasource",
      "--to-schema",
      "prisma/schema.prisma",
      "--exit-code",
    ],
    options,
  );
  if (process.argv[2] === "--browser") {
    const frontend = join(process.cwd(), "../frontend");
    const browserRequire = createRequire(join(frontend, "package.json"));
    execFileSync(
      process.execPath,
      [browserRequire.resolve("@playwright/test/cli"), "test"],
      { ...options, cwd: frontend },
    );
  } else
    execFileSync(
      process.execPath,
      [
        "--experimental-vm-modules",
        require.resolve("jest/bin/jest"),
        "--runInBand",
        ...process.argv.slice(2),
      ],
      options,
    );
} finally {
  if (cluster) await cluster.stop();
  // Windows can hold file handles briefly after the server exits.
  if (databaseDir)
    await rm(databaseDir, {
      recursive: true,
      force: true,
      maxRetries: 12,
      retryDelay: 250,
    });
}
