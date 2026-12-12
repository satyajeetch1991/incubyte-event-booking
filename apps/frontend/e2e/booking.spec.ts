import { test, expect, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

async function capture(page: Page, filename: string) {
  if (process.env.CAPTURE_UI !== "1") return;
  const directory = fileURLToPath(
    new URL("../../../screenshots/", import.meta.url),
  );
  await mkdir(directory, { recursive: true });
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.screenshot({ path: join(directory, filename), fullPage: true });
}

test("an admin publishes an event and a mobile customer books and cancels it", async ({
  page,
  browser,
}) => {
  const id = randomUUID().slice(0, 8);
  const name = "Open Studio " + id,
    email = "admin-" + id + "@example.test",
    customer = "guest-" + id + "@example.test",
    password = "test studio passphrase";
  execFileSync(
    process.execPath,
    [
      fileURLToPath(
        new URL("../../backend/dist/provision-admin.js", import.meta.url),
      ),
    ],
    {
      input: JSON.stringify({ email, name: "Operator", password }),
      stdio: ["pipe", "pipe", "pipe"],
    },
  );
  await page.goto("/login");
  await expect(
    page.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
  await capture(page, "sign-in.png");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByRole("link", { name: "Manage events" }).click();
  await page.getByRole("button", { name: "Create event" }).click();
  let dialog = page.getByRole("dialog");
  for (const [label, value] of Object.entries({
    "Event name": name,
    "Event code": "STUDIO-" + id,
    Venue: "Main Hall",
    Category: "Arts",
    "Start time": "2099-03-15T18:30",
    "Ticket price": "12.35",
    "Available seats": "5",
  })) {
    await dialog.getByLabel(label, { exact: true }).fill(value);
  }
  await dialog.getByRole("button", { name: "Save event" }).click();
  const row = page
    .getByRole("article")
    .filter({ has: page.getByText(name, { exact: true }) });
  await row.getByRole("button", { name: "Edit" }).click();
  await page
    .getByRole("dialog")
    .getByLabel("Venue", { exact: true })
    .fill("North Hall");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Save event" })
    .click();
  await row.getByRole("button", { name: "Add seats" }).click();
  await page.getByRole("dialog").getByLabel("Seats to add").fill("2");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Add seats" })
    .click();
  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
    baseURL: "http://127.0.0.1:4186",
  });
  try {
    const guest = await mobile.newPage();
    await guest.goto("/register");
    await guest.getByLabel("Name", { exact: true }).fill("Guest");
    await guest.getByLabel("Email", { exact: true }).fill(customer);
    await guest.getByLabel("Password", { exact: true }).fill(password);
    await guest
      .getByRole("button", { name: "Create account", exact: true })
      .click();
    await guest.getByRole("button", { name: "Sign out" }).click();
    await guest.getByLabel("Email", { exact: true }).fill(customer);
    await guest.getByLabel("Password", { exact: true }).fill(password);
    await guest.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(
      guest.getByRole("link", { name: "Manage events" }),
    ).toHaveCount(0);
    await guest.getByLabel("Event name", { exact: true }).fill(name);
    await guest.getByRole("button", { name: "Search", exact: true }).click();
    await expect(guest.getByRole("link", { name, exact: true })).toBeVisible();
    await capture(guest, "discovery-mobile.png");
    await guest.getByRole("link", { name, exact: true }).click();
    await expect(
      guest.getByText("7 seats left", { exact: true }),
    ).toBeVisible();
    await guest.getByRole("button", { name: "Book", exact: true }).click();
    await guest.getByRole("dialog").getByLabel("Tickets").fill("2");
    await guest.getByRole("button", { name: "Confirm booking" }).click();
    await expect(
      guest.getByText("5 seats left", { exact: true }),
    ).toBeVisible();
    await guest.getByRole("link", { name: "My bookings" }).click();
    await expect(guest.getByText(/24\.70/)).toBeVisible();
    await capture(guest, "my-bookings-mobile.png");
    await guest.getByRole("button", { name: "Cancel booking" }).click();
    await guest.getByRole("button", { name: "Confirm cancellation" }).click();
    await expect(guest.getByText("Cancelled", { exact: true })).toBeVisible();
    await guest.getByRole("link", { name, exact: true }).click();
    await expect(
      guest.getByText("7 seats left", { exact: true }),
    ).toBeVisible();
    expect(
      await guest.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    const signed = await guest.request.post("/api/auth/login", {
      data: { email: customer, password },
    });
    const token = (await signed.json()).data.accessToken;
    expect(
      (
        await guest.request.post("/api/events", {
          headers: { Authorization: "Bearer " + token },
          data: {},
        })
      ).status(),
    ).toBe(403);
  } finally {
    await mobile.close();
  }
  await row.getByRole("button", { name: "Delete" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Delete event" }).click();
  await expect(dialog.getByRole("alert")).toContainText(
    "Events with booking history cannot be deleted",
  );
});
