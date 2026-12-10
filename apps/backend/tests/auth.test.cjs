const { beforeAll, afterAll, test, expect } = require("@jest/globals");
const request = require("supertest");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const { randomUUID } = require("node:crypto");
const { PrismaClient } = require("@prisma/client");
const { PrismaPg } = require("@prisma/adapter-pg");

const domain = randomUUID() + ".example.test";
const password = "a long test passphrase";
const registration = (prefix) => ({
  name: "Ticket Buyer",
  email: prefix + "@" + domain,
  password,
});
const config = {
  jwtSecret: process.env.JWT_SECRET,
  corsOrigin: "http://localhost:5173",
};
let db, app;
beforeAll(async () => {
  db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.TEST_DATABASE_URL }),
  });
  const { createApp } = await import("../dist/app.js");
  app = createApp(db, config);
});
afterAll(async () => {
  if (db) {
    await db.user.deleteMany({ where: { email: { endsWith: "@" + domain } } });
    await db.$disconnect();
  }
});
const register = (body) => request(app).post("/api/auth/register").send(body);

test("registration persists a bcrypt hash and returns a signed bearer token and safe user", async () => {
  const data = registration("register");
  const res = await register({
    ...data,
    email: " " + data.email.toUpperCase() + " ",
  }).expect(201);
  const stored = await db.user.findUniqueOrThrow({
    where: { email: data.email },
  });
  expect(await bcrypt.compare(password, stored.passwordHash)).toBe(true);
  expect(res.body.data.user).toEqual({
    id: stored.id,
    name: data.name,
    email: data.email,
    role: "USER",
  });
  expect(res.body.data).toMatchObject({ tokenType: "Bearer", expiresIn: 900 });
  const claims = jwt.verify(res.body.data.accessToken, config.jwtSecret, {
    algorithms: ["HS256"],
    issuer: "event-booking-api",
    audience: "event-booking-spa",
  });
  expect(claims.sub).toBe(stored.id);
  expect(claims.exp - claims.iat).toBe(900);
});
test.each([
  { name: " " },
  { email: "bad" },
  { password: "short" },
  { password: "🙂".repeat(19) },
  { role: "ADMIN" },
  { password: undefined },
])("registration rejects invalid fields %j", async (fields) => {
  const data = registration(randomUUID());
  const res = await register({ ...data, ...fields }).expect(400);
  expect(res.body.error.code).toBe("INVALID_INPUT");
  expect(await db.user.count({ where: { email: data.email } })).toBe(0);
});
test("concurrent registrations for the same normalized email create one user", async () => {
  const data = registration("duplicate");
  const results = await Promise.all([
    register(data),
    register({ ...data, email: data.email.toUpperCase() }),
  ]);
  expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  expect(results.find((r) => r.status === 409).body.error.code).toBe(
    "EMAIL_TAKEN",
  );
  expect(await db.user.count({ where: { email: data.email } })).toBe(1);
});
