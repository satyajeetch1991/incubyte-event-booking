const { beforeAll, afterAll, test, expect } = require("@jest/globals");
const request = require("supertest");
const { randomUUID } = require("node:crypto");
const { PrismaClient } = require("@prisma/client");
const { PrismaPg } = require("@prisma/adapter-pg");

const tag = randomUUID().toUpperCase();
const now = new Date("2035-05-01T12:00:00Z");
const input = (suffix, overrides = {}) => ({
  code: tag + suffix,
  name: "Jazz ensemble",
  venue: "Green Hall",
  category: "Music",
  startsAt: "2035-05-03T12:00:00Z",
  ticketPrice: "12.50",
  availableSeats: 3,
  ...overrides,
});
function metadata(event) {
  const details = { ...event };
  delete details.availableSeats;
  return details;
}
let db, app, admin, user, userId;
const call = (method, path, token = admin) =>
  request(app)
    [method]("/api/events" + path)
    .set("Authorization", "Bearer " + token);
const create = (body) => call("post", "").send(body);
async function fixture(suffix, overrides = {}) {
  const data = input(suffix, overrides);
  return db.event.create({
    data: {
      ...data,
      startsAt: new Date(data.startsAt),
      capacity: data.availableSeats,
    },
  });
}
beforeAll(async () => {
  db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.TEST_DATABASE_URL }),
  });
  const { createApp } = await import("../dist/app.js");
  app = createApp(
    db,
    { jwtSecret: process.env.JWT_SECRET, corsOrigin: "http://localhost:5173" },
    () => now,
  );
  for (const role of ["USER", "ADMIN"]) {
    const res = await request(app)
      .post("/api/auth/register")
      .send({
        name: role,
        email: role + "@" + tag + ".test",
        password: "test event passphrase",
      })
      .expect(201);
    if (role === "USER") {
      user = res.body.data.accessToken;
      userId = res.body.data.user.id;
    } else {
      admin = res.body.data.accessToken;
      await db.user.update({
        where: { id: res.body.data.user.id },
        data: { role },
      });
    }
  }
}, 20000);
afterAll(async () => {
  await db.booking.deleteMany({
    where: { event: { code: { startsWith: tag } } },
  });
  await db.event.deleteMany({ where: { code: { startsWith: tag } } });
  await db.user.deleteMany({
    where: { email: { endsWith: "@" + tag.toLowerCase() + ".test" } },
  });
  await db.$disconnect();
});
test("admin creates an event, user reads its details, and price retains two decimals", async () => {
  const data = input("A");
  const res = await create({
    ...data,
    code: " " + data.code.toLowerCase() + " ",
  }).expect(201);
  expect(res.body.data).toMatchObject({
    ...data,
    startsAt: new Date(data.startsAt).toISOString(),
    capacity: 3,
    id: expect.any(String),
  });
  const detail = await call("get", "/" + res.body.data.id, user).expect(200);
  expect(detail.body.data).toEqual(res.body.data);
});
test("concurrent creates with equivalent codes yield one conflict", async () => {
  const data = input("DUPE");
  const result = await Promise.all([
    create(data),
    create({ ...data, code: data.code.toLowerCase() }),
  ]);
  expect(result.map((r) => r.status).sort()).toEqual([201, 409]);
  expect(result.find((r) => r.status === 409).body.error.code).toBe(
    "EVENT_CODE_TAKEN",
  );
});
test.each([
  { startsAt: now.toISOString() },
  { startsAt: "2035-05-04T12:00:00" },
  { availableSeats: 1.5 },
  { availableSeats: -1 },
  { ticketPrice: "-1" },
  { ticketPrice: "1.005" },
  { venue: " " },
  { capacity: 20 },
])("invalid event fields %j", async (fields) => {
  await create(input("INVALID", fields)).expect(400);
});
test("ordinary users cannot create, edit, delete or add inventory", async () => {
  const e = await fixture("RBAC");
  for (const [method, path, body] of [
    ["post", "", input("DENIED")],
    ["put", "/" + e.id, metadata(input("RBAC"))],
    ["delete", "/" + e.id, {}],
    ["post", "/" + e.id + "/add-seats", { seats: 2 }],
  ])
    await call(method, path, user).send(body).expect(403);
  expect(
    (await db.event.findUniqueOrThrow({ where: { id: e.id } })).availableSeats,
  ).toBe(3);
});
test("upcoming discovery uses the exact instant and includes sold-out events", async () => {
  const justBefore = await fixture("PAST", {
    startsAt: "2035-05-01T11:59:59Z",
  });
  const at = await fixture("AT", { startsAt: now.toISOString() });
  const after = await fixture("FUTURE", {
    startsAt: "2035-05-01T12:00:00.001Z",
    availableSeats: 0,
  });
  const res = await call("get", "", user).expect(200);
  const ids = res.body.data.map((e) => e.id);
  expect(ids).toContain(after.id);
  expect(ids).not.toContain(at.id);
  expect(ids).not.toContain(justBefore.id);
});
test("search combines case-insensitive text, exact category, date and price ranges with pagination", async () => {
  const fields = { category: tag, name: "Summer Concert", venue: "West Arena" };
  const a = await fixture("S1", { ...fields, ticketPrice: "0.00" });
  const b = await fixture("S2", { ...fields, ticketPrice: "10.00" });
  await fixture("S3", { ...fields, startsAt: "2035-05-04T00:00:00Z" });
  await fixture("S4", { ...fields, name: "Other" });
  await fixture("S5", { ...fields, venue: "East" });
  await fixture("S6", { ...fields, ticketPrice: "10.01" });
  await fixture("S7", { ...fields, startsAt: "2035-05-02T23:59:59Z" });
  await fixture("S8", { ...fields, category: tag + "X" });
  const filters = {
    name: "concert",
    venue: "west",
    category: tag.toLowerCase(),
    from: "2035-05-03T00:00:00Z",
    to: "2035-05-04T00:00:00Z",
    minPrice: "0",
    maxPrice: "10",
    sort: "-ticketPrice",
    pageSize: 1,
  };
  const first = await call("get", "/search", user).query(filters).expect(200);
  expect(first.body.meta).toEqual({ page: 1, pageSize: 1, total: 2 });
  expect(first.body.data.map((e) => e.id)).toEqual([b.id]);
  const second = await call("get", "/search", user)
    .query({ ...filters, page: 2 })
    .expect(200);
  expect(second.body.data.map((e) => e.id)).toEqual([a.id]);
  const min = await call("get", "/search", user)
    .query({ ...filters, minPrice: "10" })
    .expect(200);
  expect(min.body.meta.total).toBe(1);
});
test.each([
  { minPrice: "2", maxPrice: "1" },
  { from: "2035-01-02T00:00:00Z", to: "2035-01-01T00:00:00Z" },
  { sort: "other" },
  { page: 0 },
  { pageSize: 101 },
])("rejects invalid search %j", async (q) => {
  await call("get", "/search", user).query(q).expect(400);
});
test("update preserves inventory and enforces code uniqueness", async () => {
  const original = await fixture("EDIT");
  const other = await fixture("OTHER");
  const details = metadata(
    input("EDIT", { name: "Renamed", ticketPrice: "9.99" }),
  );
  const path = "/" + original.id;
  const res = await call("put", path).send(details).expect(200);
  expect(res.body.data).toMatchObject({
    name: "Renamed",
    code: original.code,
    ticketPrice: "9.99",
    availableSeats: 3,
  });
  await call("put", path)
    .send({ ...details, availableSeats: 100 })
    .expect(400);
  expect(
    (
      await call("put", path)
        .send({ ...details, code: other.code })
        .expect(409)
    ).body.error.code,
  ).toBe("EVENT_CODE_TAKEN");
});
test("concurrent seat additions increase both counters and reject invalid additions", async () => {
  const e = await fixture("ADD");
  const path = "/" + e.id + "/add-seats";
  for (const seats of [0, -2, 1.5, "3", undefined, 2147483647])
    await call("post", path).send({ seats }).expect(400);
  await Promise.all(
    [2, 3].map((seats) => call("post", path).send({ seats }).expect(200)),
  );
  expect(
    await db.event.findUniqueOrThrow({ where: { id: e.id } }),
  ).toMatchObject({ capacity: 8, availableSeats: 8 });
});
test.each(["CONFIRMED", "CANCELLED"])(
  "existing %s history protects the start time and deletion",
  async (status) => {
    const e = await fixture(status);
    await db.booking.create({
      data: {
        userId,
        eventId: e.id,
        tickets: 1,
        unitPriceAtBooking: "12.50",
        totalPrice: "12.50",
        status,
      },
    });
    expect((await call("delete", "/" + e.id).expect(409)).body.error.code).toBe(
      "EVENT_HAS_BOOKINGS",
    );
    const data = metadata(input(status, { startsAt: "2035-06-01T00:00:00Z" }));
    expect(
      (
        await call("put", "/" + e.id)
          .send(data)
          .expect(409)
      ).body.error.code,
    ).toBe("EVENT_SCHEDULE_LOCKED");
    await call("put", "/" + e.id)
      .send({
        ...data,
        startsAt: e.startsAt.toISOString(),
        ticketPrice: "50.00",
      })
      .expect(200);
  },
);
test("deleting an unbooked event returns 204 and subsequent detail returns 404", async () => {
  const e = await fixture("DELETE");
  await call("delete", "/" + e.id).expect(204);
  await call("get", "/" + e.id, user).expect(404);
  await call("get", "/bad-id", user).expect(400);
});
