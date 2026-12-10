const { Client } = require("pg");
const {
  beforeAll,
  beforeEach,
  afterEach,
  afterAll,
  test,
  expect,
} = require("@jest/globals");

let db;
beforeAll(async () => {
  db = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  await db.connect();
});
beforeEach(() => db.query("BEGIN"));
afterEach(() => db.query("ROLLBACK"));
afterAll(() => db.end());

async function user(email = "owner@example.test") {
  const result = await db.query(
    "INSERT INTO users (name,email,password_hash) VALUES ('Owner',$1,'fixture') RETURNING *",
    [email],
  );
  return result.rows[0];
}
async function event(code = "GIG") {
  const result = await db.query(
    "INSERT INTO events (code,name,venue,category,starts_at,ticket_price,capacity,available_seats) VALUES ($1,'Gig','Hall','Music','2030-01-01T12:00:00Z',12.35,5,5) RETURNING *",
    [code],
  );
  return result.rows[0];
}
async function book(owner, show, tickets = 2, unit = "12.35", total = "24.70") {
  const result = await db.query(
    "INSERT INTO bookings (user_id,event_id,tickets,unit_price_at_booking,total_price) VALUES ($1,$2,$3,$4,$5) RETURNING *",
    [owner, show, tickets, unit, total],
  );
  return result.rows[0];
}

test("new users receive distinct UUIDs and the USER role", async () => {
  const first = await user();
  expect(first.role).toBe("USER");
  expect(first.created_at).toBeInstanceOf(Date);
  expect((await user("second@example.test")).id).not.toBe(first.id);
});
test("email must be unique", async () => {
  await user();
  await expect(user()).rejects.toMatchObject({ code: "23505" });
});
test("email must be canonical", async () => {
  await expect(user(" Owner@example.test ")).rejects.toMatchObject({
    code: "23514",
  });
});
test("event codes must be canonical", async () => {
  await expect(event(" gig ")).rejects.toMatchObject({ code: "23514" });
});
test("event codes must be unique on insert", async () => {
  await event();
  await expect(event()).rejects.toMatchObject({ code: "23505" });
});
test("event codes must be unique on update", async () => {
  await event();
  const second = await event("OTHER");
  await expect(
    db.query("UPDATE events SET code='GIG' WHERE id=$1", [second.id]),
  ).rejects.toMatchObject({ code: "23505" });
});
test.each([
  "available_seats=-1",
  "available_seats=6",
  "capacity=-1",
  "ticket_price=-1",
])("event rejects %s", async (assignment) => {
  const show = await event();
  await expect(
    db.query(`UPDATE events SET ${assignment} WHERE id=$1`, [show.id]),
  ).rejects.toMatchObject({ code: "23514" });
});
test.each([
  [0, "0", "0"],
  [-1, "0", "0"],
  [2, "-1", "-2"],
  [2, "12.35", "24.69"],
])(
  "invalid booking values %s × %s = %s are rejected",
  async (tickets, unit, total) => {
    const owner = await user();
    const show = await event();
    await expect(
      book(owner.id, show.id, tickets, unit, total),
    ).rejects.toMatchObject({ code: "23514" });
  },
);
test("history retains exact amounts after a price change", async () => {
  const owner = await user();
  const show = await event();
  const booking = await book(owner.id, show.id);
  await db.query("UPDATE events SET ticket_price=13 WHERE id=$1", [show.id]);
  const result = await db.query("SELECT * FROM bookings WHERE id=$1", [
    booking.id,
  ]);
  expect(result.rows[0]).toMatchObject({
    user_id: owner.id,
    event_id: show.id,
    status: "CONFIRMED",
    tickets: 2,
    unit_price_at_booking: "12.35",
    total_price: "24.70",
    booked_at: expect.any(Date),
  });
});
test.each(["CONFIRMED", "CANCELLED"])(
  "event deletion preserves %s booking history",
  async (status) => {
    const owner = await user();
    const show = await event();
    const booking = await book(owner.id, show.id);
    await db.query("UPDATE bookings SET status=$1 WHERE id=$2", [
      status,
      booking.id,
    ]);
    await db.query("SAVEPOINT before_delete");
    await expect(
      db.query("DELETE FROM events WHERE id=$1", [show.id]),
    ).rejects.toMatchObject({
      code: expect.stringMatching(/^(23001|23503)$/),
      constraint: "bookings_event_id_fkey",
    });
    await db.query("ROLLBACK TO SAVEPOINT before_delete");
    const history = await db.query(
      "SELECT event_id, status FROM bookings WHERE id=$1",
      [booking.id],
    );
    expect(history.rows).toEqual([{ event_id: show.id, status }]);
  },
);
test("users with bookings cannot be deleted", async () => {
  const owner = await user();
  const show = await event();
  await book(owner.id, show.id);
  await expect(
    db.query("DELETE FROM users WHERE id=$1", [owner.id]),
  ).rejects.toMatchObject({
    code: expect.stringMatching(/^(23001|23503)$/),
    constraint: "bookings_user_id_fkey",
  });
});
