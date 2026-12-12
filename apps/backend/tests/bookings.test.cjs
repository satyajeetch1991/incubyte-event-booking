const {
  beforeAll,
  beforeEach,
  afterAll,
  test,
  expect,
} = require("@jest/globals");
const request = require("supertest");
const { randomUUID } = require("node:crypto");
const { setTimeout: delay } = require("node:timers/promises");
const { Client } = require("pg");
const { PrismaClient } = require("@prisma/client");
const { PrismaPg } = require("@prisma/adapter-pg");
const tag = randomUUID();
const connectionString = process.env.TEST_DATABASE_URL;
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString, application_name: tag }),
});
const config = {
  jwtSecret: process.env.JWT_SECRET,
  corsOrigin: "http://localhost:5173",
};
const start = new Date("2035-07-20T14:00:00Z");
let now, app, owner, other;
beforeEach(() => {
  now = new Date(start.getTime() - 1000);
});
beforeAll(async () => {
  const { createApp } = await import("../dist/app.js");
  app = createApp(db, config, () => now);
  async function register(name) {
    const res = await request(app)
      .post("/api/auth/register")
      .send({
        name,
        email: name + "@" + tag + ".test",
        password: "a booking passphrase",
      })
      .expect(201);
    return res.body.data;
  }
  owner = await register("owner");
  other = await register("other");
}, 20000);
afterAll(async () => {
  const where = { code: { startsWith: tag.toUpperCase() } };
  await db.booking.deleteMany({ where: { event: where } });
  await db.event.deleteMany({ where });
  await db.user.deleteMany({
    where: { email: { endsWith: "@" + tag + ".test" } },
  });
  await db.$disconnect();
});
function event(capacity = 3, ticketPrice = "12.35") {
  return db.event.create({
    data: {
      code: (tag + randomUUID()).toUpperCase(),
      name: "Concert",
      venue: "Hall",
      category: "Music",
      startsAt: start,
      ticketPrice,
      capacity,
      availableSeats: capacity,
    },
  });
}
const book = (id, tickets, account = owner) =>
  request(app)
    .post("/api/events/" + id + "/book")
    .set("Authorization", "Bearer " + account.accessToken)
    .send({ tickets });
async function inventory(id, available) {
  const row = await db.event.findUniqueOrThrow({ where: { id } });
  const sold = await db.booking.aggregate({
    where: { eventId: id, status: "CONFIRMED" },
    _sum: { tickets: true },
  });
  expect(row.availableSeats).toBe(available);
  expect(row.availableSeats + (sold._sum.tickets ?? 0)).toBe(row.capacity);
}
// A third connection holds the row until PostgreSQL reports the contenders waiting.
async function contend(eventId, operations, onBlocked = () => {}) {
  const gate = new Client({ connectionString });
  await gate.connect();
  let responses;
  try {
    await gate.query("BEGIN");
    await gate.query("SELECT id FROM events WHERE id=$1 FOR UPDATE", [eventId]);
    responses = Promise.all(operations.map((op) => op.then((res) => res)));
    const deadline = Date.now() + 3500;
    for (;;) {
      const result = await gate.query(
        "SELECT count(*)::int AS n FROM pg_stat_activity WHERE application_name=$1 AND wait_event_type='Lock'",
        [tag],
      );
      if (result.rows[0].n >= operations.length) break;
      if (Date.now() > deadline)
        throw new Error(
          "Requests did not reach concurrent PostgreSQL lock waits",
        );
      await gate.query("SELECT pg_stat_clear_snapshot()");
      await delay(10);
    }
    onBlocked();
  } finally {
    await gate.query("ROLLBACK");
    await gate.end();
    if (responses) await responses;
  }
  return responses;
}
test("two users competing for the last seat produce exactly one confirmed booking", async () => {
  const e = await event(1);
  const result = await contend(e.id, [book(e.id, 1), book(e.id, 1, other)]);
  expect(result.map((r) => r.status).sort()).toEqual([201, 409]);
  expect(result.find((r) => r.status === 409).body.error.code).toBe(
    "INSUFFICIENT_SEATS",
  );
  expect(await db.booking.count({ where: { eventId: e.id } })).toBe(1);
  await inventory(e.id, 0);
}, 15000);
test("multi-ticket booking snapshots the price and decision time", async () => {
  const e = await event();
  const r = await book(e.id, 2).expect(201);
  expect(r.body.data).toMatchObject({
    id: expect.any(String),
    eventId: e.id,
    userId: owner.user.id,
    tickets: 2,
    unitPriceAtBooking: "12.35",
    totalPrice: "24.70",
    bookedAt: now.toISOString(),
    status: "CONFIRMED",
  });
  await inventory(e.id, 1);
  expect((await book(e.id, 2).expect(409)).body.error.code).toBe(
    "INSUFFICIENT_SEATS",
  );
  await inventory(e.id, 1);
});
test("maximum supported quantity and price retain every cent", async () => {
  const quantity = 2147483647;
  const e = await event(quantity, "9999999999.99");
  const r = await book(e.id, quantity).expect(201);
  const cents = String(BigInt(quantity) * 999999999999n);
  expect(r.body.data.totalPrice).toBe(
    cents.slice(0, -2) + "." + cents.slice(-2),
  );
});
test.each([0, -1, 1.5, "2", undefined, null, 2147483648])(
  "invalid ticket count %j leaves inventory untouched",
  async (tickets) => {
    const e = await event();
    await book(e.id, tickets).expect(400);
    await inventory(e.id, 3);
  },
);
test("anonymous users cannot reserve seats", async () => {
  const e = await event();
  await request(app)
    .post("/api/events/" + e.id + "/book")
    .send({ tickets: 1 })
    .expect(401);
  await inventory(e.id, 3);
});
test.each([0, 1])(
  "booking closes at or after the start (%i milliseconds)",
  async (offset) => {
    const e = await event();
    now = new Date(start.getTime() + offset);
    expect((await book(e.id, 1).expect(409)).body.error.code).toBe(
      "EVENT_STARTED",
    );
    await inventory(e.id, 3);
  },
);
test("time spent waiting for inventory counts towards the cutoff", async () => {
  const e = await event();
  const [result] = await contend(e.id, [book(e.id, 1)], () => {
    now = start;
  });
  expect(result.status).toBe(409);
  expect(result.body.error.code).toBe("EVENT_STARTED");
  await inventory(e.id, 3);
}, 15000);
test("mixed simultaneous quantities never exceed capacity", async () => {
  const e = await event(5);
  const results = await Promise.all([2, 3, 2, 3, 1].map((n) => book(e.id, n)));
  expect(results.every((r) => [201, 409].includes(r.status))).toBe(true);
  const sold = results
    .filter((r) => r.status === 201)
    .reduce((sum, r) => sum + r.body.data.tickets, 0);
  expect(sold).toBeGreaterThan(0);
  expect(sold).toBeLessThanOrEqual(5);
  await inventory(e.id, 5 - sold);
});
test("a booking insert rejected by the user foreign key rolls back the decrement", async () => {
  const { reserve } = await import("../dist/bookings/service.js");
  const e = await event();
  await expect(
    reserve(db, e.id, randomUUID(), 1, () => now),
  ).rejects.toMatchObject({ code: "P2003" });
  await inventory(e.id, 3);
});
const cancel = (id, account = owner) =>
  request(app)
    .post("/api/bookings/" + id + "/cancel")
    .set("Authorization", "Bearer " + account.accessToken);
const history = (account = owner) =>
  request(app)
    .get("/api/bookings/me")
    .set("Authorization", "Bearer " + account.accessToken);
test("only the owner can cancel, and seats return exactly once", async () => {
  const e = await event();
  const reservation = (await book(e.id, 2).expect(201)).body.data;
  await request(app)
    .post("/api/bookings/" + reservation.id + "/cancel")
    .expect(401);
  expect((await cancel(reservation.id, other).expect(404)).body).toEqual(
    (await cancel(randomUUID(), other).expect(404)).body,
  );
  await inventory(e.id, 1);
  const res = await cancel(reservation.id).expect(200);
  expect(res.body.data).toMatchObject({
    id: reservation.id,
    status: "CANCELLED",
    tickets: 2,
    totalPrice: "24.70",
    canCancel: false,
  });
  expect((await cancel(reservation.id).expect(409)).body.error.code).toBe(
    "ALREADY_CANCELLED",
  );
  await inventory(e.id, 3);
});
test("two simultaneous cancellations restore seats once", async () => {
  const e = await event(2);
  const { id } = (await book(e.id, 2).expect(201)).body.data;
  const results = await contend(e.id, [cancel(id), cancel(id)]);
  expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  expect(results.find((r) => r.status === 409).body.error.code).toBe(
    "ALREADY_CANCELLED",
  );
  expect((await db.booking.findUniqueOrThrow({ where: { id } })).status).toBe(
    "CANCELLED",
  );
  await inventory(e.id, 2);
}, 15000);
test("a cancellation waiting when the event starts preserves the booking", async () => {
  const e = await event();
  const { id } = (await book(e.id, 2).expect(201)).body.data;
  const [result] = await contend(e.id, [cancel(id)], () => {
    now = start;
  });
  expect(result.status).toBe(409);
  expect(result.body.error.code).toBe("EVENT_STARTED");
  now = new Date(start.getTime() + 1);
  await cancel(id).expect(409);
  await inventory(e.id, 1);
}, 15000);
test("restoration failure rolls back the status transition", async () => {
  const e = await event(1);
  const { id } = (await book(e.id, 1).expect(201)).body.data;
  // Simulate inconsistent legacy inventory so PostgreSQL rejects the increment.
  await db.event.update({ where: { id: e.id }, data: { capacity: 0 } });
  await cancel(id).expect(500);
  expect((await db.booking.findUniqueOrThrow({ where: { id } })).status).toBe(
    "CONFIRMED",
  );
  expect(
    (await db.event.findUniqueOrThrow({ where: { id: e.id } })).availableSeats,
  ).toBe(0);
  await db.event.update({ where: { id: e.id }, data: { capacity: 1 } });
  await inventory(e.id, 0);
});
test("cancellation and a competing reservation reconcile with inventory", async () => {
  const e = await event(1);
  const { id } = (await book(e.id, 1).expect(201)).body.data;
  const [released, reserved] = await contend(e.id, [
    cancel(id),
    book(e.id, 1, other),
  ]);
  expect(released.status).toBe(200);
  expect([201, 409]).toContain(reserved.status);
  await inventory(e.id, reserved.status === 201 ? 0 : 1);
}, 15000);
test("history is private, newest first, paginated, and preserves purchase prices", async () => {
  const customer = (
    await request(app)
      .post("/api/auth/register")
      .send({
        name: "History",
        email: "history@" + tag + ".test",
        password: "a booking passphrase",
      })
      .expect(201)
  ).body.data;
  const e = await event(5);
  const first = (await book(e.id, 2, customer).expect(201)).body.data;
  await cancel(first.id, customer).expect(200);
  await db.event.update({
    where: { id: e.id },
    data: { ticketPrice: "19.99" },
  });
  now = new Date(start.getTime() - 1);
  const last = (await book(e.id, 1, customer).expect(201)).body.data;
  await book(e.id, 1, other).expect(201);
  const page = await history(customer).query({ pageSize: 1 }).expect(200);
  expect(page.body.meta).toEqual({ page: 1, pageSize: 1, total: 2 });
  expect(page.body.data).toHaveLength(1);
  expect(page.body.data[0]).toMatchObject({
    id: last.id,
    userId: customer.user.id,
    status: "CONFIRMED",
    unitPriceAtBooking: "19.99",
    canCancel: true,
    event: { id: e.id, name: e.name, startsAt: start.toISOString() },
  });
  const older = await history(customer)
    .query({ page: 2, pageSize: 1 })
    .expect(200);
  expect(older.body.data[0]).toMatchObject({
    id: first.id,
    status: "CANCELLED",
    unitPriceAtBooking: "12.35",
    totalPrice: "24.70",
    canCancel: false,
  });
  now = start;
  expect((await history(customer).expect(200)).body.data[0].canCancel).toBe(
    false,
  );
  await history(customer).query({ pageSize: 101 }).expect(400);
  await history(customer).query({ userId: other.user.id }).expect(400);
  await request(app).get("/api/bookings/me").expect(401);
});
test("signed-in users get safe errors for missing events and invalid identifiers", async () => {
  expect((await book(randomUUID(), 1).expect(404)).body.error.code).toBe(
    "EVENT_NOT_FOUND",
  );
  await book("invalid", 1).expect(400);
  await cancel("invalid").expect(400);
});
test("admin additions and deletion serialize with reservations", async () => {
  await db.user.update({
    where: { id: other.user.id },
    data: { role: "ADMIN" },
  });
  try {
    const e = await event(1);
    const adminCall = (method, path) =>
      request(app)
        [method]("/api/events/" + e.id + path)
        .set("Authorization", "Bearer " + other.accessToken);
    const [added, reserved] = await contend(e.id, [
      adminCall("post", "/add-seats").send({ seats: 2 }),
      book(e.id, 2),
    ]);
    expect(added.status).toBe(200);
    expect([201, 409]).toContain(reserved.status);
    await inventory(e.id, reserved.status === 201 ? 1 : 3);
    const empty = await event(1);
    const deletion = request(app)
      .delete("/api/events/" + empty.id)
      .set("Authorization", "Bearer " + other.accessToken);
    const [removed, booked] = await contend(empty.id, [
      deletion,
      book(empty.id, 1),
    ]);
    if (booked.status === 201) {
      expect(removed.status).toBe(409);
      await inventory(empty.id, 0);
    } else {
      expect([removed.status, booked.status]).toEqual([204, 404]);
      expect(await db.booking.count({ where: { eventId: empty.id } })).toBe(0);
    }
  } finally {
    await db.user.update({
      where: { id: other.user.id },
      data: { role: "USER" },
    });
  }
}, 20000);
test("default server clock records real purchase time from PostgreSQL", async () => {
  const { createApp } = await import("../dist/app.js");
  const live = createApp(db, config);
  const e = await event(1);
  const [before] = await db.$queryRaw`SELECT clock_timestamp() AS now`;
  await db.event.update({
    where: { id: e.id },
    data: { startsAt: new Date(before.now.getTime() + 3600000) },
  });
  const response = await request(live)
    .post("/api/events/" + e.id + "/book")
    .set("Authorization", "Bearer " + owner.accessToken)
    .send({ tickets: 1 })
    .expect(201);
  const [after] = await db.$queryRaw`SELECT clock_timestamp() AS now`;
  const booked = new Date(response.body.data.bookedAt).getTime();
  expect(booked).toBeGreaterThanOrEqual(before.now.getTime());
  expect(booked).toBeLessThanOrEqual(after.now.getTime());
});
