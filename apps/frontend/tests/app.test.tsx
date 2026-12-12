import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { expect, test, vi } from "vitest";
import { App } from "../src/App";

const session = (role = "USER") => ({
  user: { id: "u1", name: "Ada", email: "ada@example.test", role },
  accessToken: "test-token",
  expiresIn: 900,
  tokenType: "Bearer",
});
const empty = { data: [], meta: { page: 1, pageSize: 12, total: 0 } };
function mockApi(
  handler: (path: string, init: RequestInit) => unknown | Promise<unknown>,
  role = "USER",
) {
  const fetcher = vi.fn(async (url: string, init: RequestInit = {}) => {
    const path = String(url).replace(/^.*\/api\//, "/");
    const result =
      path === "/auth/login" || path === "/auth/register"
        ? { data: session(role) }
        : await handler(path, init);
    return result instanceof Response ? result : Response.json(result);
  });
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}
function open(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
  return userEvent.setup();
}
async function signIn(path = "/events") {
  const user = open(path);
  await user.type(await screen.findByLabelText("Email"), "ada@example.test");
  await user.type(
    screen.getByLabelText("Password", { exact: true }),
    "example passphrase",
  );
  await user.click(screen.getByRole("button", { name: "Sign in" }));
  return user;
}
test("protected pages require login and invalid credentials never reach the API", async () => {
  const fetcher = mockApi(() => empty);
  const user = open("/bookings");
  await user.click(await screen.findByRole("button", { name: "Sign in" }));
  expect(await screen.findByText("Enter a valid email address.")).toBeVisible();
  expect(screen.getByText("Enter your password.")).toBeVisible();
  expect(fetcher).not.toHaveBeenCalled();
});
test("registration validates the password, toggles visibility and creates a session", async () => {
  const fetcher = mockApi(() => empty);
  const user = open("/register");
  await user.type(await screen.findByLabelText("Name"), "Ada");
  await user.type(screen.getByLabelText("Email"), "ada@example.test");
  const password = screen.getByLabelText("Password", { exact: true });
  await user.type(password, "short");
  await user.click(screen.getByRole("button", { name: "Show password" }));
  expect(password).toHaveAttribute("type", "text");
  await user.click(screen.getByRole("button", { name: "Create account" }));
  expect(await screen.findByText("Use at least 12 characters.")).toBeVisible();
  await user.type(password, " and longer");
  await user.click(screen.getByRole("button", { name: "Create account" }));
  await screen.findByRole("link", { name: "My bookings" });
  expect(
    fetcher.mock.calls.some(([url]) => String(url).endsWith("/auth/register")),
  ).toBe(true);
  expect(localStorage.length).toBe(0);
});
test("ordinary users cannot open admin tools and signing out clears the session", async () => {
  mockApi(() => empty);
  const user = await signIn("/admin/events");
  await screen.findByRole("link", { name: "My bookings" });
  expect(screen.queryByRole("link", { name: "Manage events" })).toBeNull();
  await user.click(screen.getByRole("button", { name: "Sign out" }));
  expect(await screen.findByRole("button", { name: "Sign in" })).toBeVisible();
});
test("an expired token clears the private view", async () => {
  mockApi(() =>
    Response.json({ error: { message: "Session expired" } }, { status: 401 }),
  );
  await signIn();
  expect(await screen.findByRole("button", { name: "Sign in" })).toBeVisible();
});

const event = {
  id: "e1",
  name: "Night at the Museum",
  code: "MUSEUM",
  venue: "City Hall",
  category: "Arts",
  startsAt: "2099-09-10T18:30:00Z",
  ticketPrice: "12.35",
  capacity: 5,
  availableSeats: 3,
};
const page = (rows: unknown[]) => ({
  data: rows,
  meta: { page: 1, pageSize: 12, total: rows.length },
});
test("discovery filters and reserves a validated quantity", async () => {
  let reserved = 0;
  const api = mockApi((path, init) => {
    if (path === "/events/e1/book") {
      reserved = JSON.parse(String(init.body)).tickets;
      return { data: { id: "b1", tickets: reserved, totalPrice: "24.70" } };
    }
    return page([{ ...event, availableSeats: 3 - reserved }]);
  });
  const user = await signIn();
  await screen.findByRole("link", { name: event.name });
  await user.type(screen.getByLabelText("Event name"), "Museum");
  await user.click(screen.getByRole("button", { name: "Filters" }));
  await user.type(screen.getByLabelText("Venue"), "Hall");
  await user.type(screen.getByLabelText("Category"), "Arts");
  await user.type(screen.getByLabelText("Maximum price"), "25");
  await user.click(screen.getByRole("button", { name: "Search" }));
  await waitFor(() =>
    expect(
      api.mock.calls.some(
        ([url]) =>
          String(url).includes("venue=Hall") &&
          String(url).includes("name=Museum") &&
          String(url).includes("maxPrice=25"),
      ),
    ).toBe(true),
  );
  await user.click(await screen.findByRole("button", { name: "Book" }));
  const dialog = within(screen.getByRole("dialog"));
  const qty = dialog.getByLabelText("Tickets");
  await user.clear(qty);
  await user.type(qty, "4");
  await user.click(dialog.getByRole("button", { name: "Confirm booking" }));
  expect(reserved).toBe(0);
  await user.clear(qty);
  await user.type(qty, "2");
  await user.click(dialog.getByRole("button", { name: "Confirm booking" }));
  expect(await screen.findByText("Booking confirmed.")).toBeVisible();
  expect(reserved).toBe(2);
  expect(await screen.findByText("1 seat left")).toBeVisible();
});
test("sold out and started events disable booking", async () => {
  mockApi(() =>
    page([
      { ...event, availableSeats: 0 },
      { ...event, id: "past", startsAt: "2000-01-01T00:00:00Z" },
    ]),
  );
  await signIn();
  expect(
    await screen.findByRole("button", { name: "Sold out" }),
  ).toBeDisabled();
  expect(screen.getByRole("button", { name: "Event started" })).toBeDisabled();
});
test("detail errors support retry", async () => {
  let failed = true;
  mockApi(() =>
    failed
      ? Response.json(
          { error: { message: "Service unavailable" } },
          { status: 503 },
        )
      : { data: event },
  );
  const user = await signIn("/events/e1");
  expect(await screen.findByText("Service unavailable")).toBeVisible();
  failed = false;
  await user.click(screen.getByRole("button", { name: "Try again" }));
  expect(
    await screen.findByRole("heading", { name: event.name }),
  ).toBeVisible();
});
test("discovery displays loading and empty results", async () => {
  let resolve: (data: unknown) => void = () => {};
  mockApi(
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  await signIn();
  expect(await screen.findByLabelText("Loading events")).toBeVisible();
  resolve(empty);
  expect(await screen.findByText("No events found")).toBeVisible();
});
test("history shows historical totals and requires confirmation to cancel", async () => {
  let cancelled = false;
  mockApi((path) => {
    if (path === "/bookings/b1/cancel") {
      cancelled = true;
      return { data: {} };
    }
    return page([
      {
        id: "b1",
        eventId: "e1",
        event,
        tickets: 2,
        totalPrice: "24.70",
        bookedAt: "2025-01-01T12:00:00Z",
        status: cancelled ? "CANCELLED" : "CONFIRMED",
        canCancel: !cancelled,
      },
    ]);
  });
  const user = await signIn("/bookings");
  await user.click(
    await screen.findByRole("button", { name: "Cancel booking" }),
  );
  await user.click(
    within(screen.getByRole("dialog")).getByRole("button", {
      name: "Keep booking",
    }),
  );
  expect(cancelled).toBe(false);
  await user.click(screen.getByRole("button", { name: "Cancel booking" }));
  await user.click(
    within(screen.getByRole("dialog")).getByRole("button", {
      name: "Confirm cancellation",
    }),
  );
  expect(await screen.findByText("Cancelled", { exact: true })).toBeVisible();
  expect(screen.getByText(/24\.70/)).toBeVisible();
});
test("admin sees all event management tools", async () => {
  mockApi(() => page([event]), "ADMIN");
  await signIn("/admin/events");
  expect(
    await screen.findByRole("heading", { name: "Manage events" }),
  ).toBeVisible();
  for (const name of ["Create event", "Edit", "Add seats", "Delete"])
    expect(await screen.findByRole("button", { name })).toBeVisible();
});
