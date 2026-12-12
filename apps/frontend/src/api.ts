export interface Session {
  user: { id: string; name: string; email: string; role: "USER" | "ADMIN" };
  accessToken: string;
  expiresIn: number;
}
export interface EventRecord {
  id: string;
  code: string;
  name: string;
  venue: string;
  category: string;
  startsAt: string;
  ticketPrice: string;
  capacity: number;
  availableSeats: number;
}
export interface Booking {
  id: string;
  tickets: number;
  totalPrice: string;
  unitPriceAtBooking: string;
  status: "CONFIRMED" | "CANCELLED";
  bookedAt: string;
  canCancel: boolean;
  event: Pick<
    EventRecord,
    "id" | "code" | "name" | "venue" | "category" | "startsAt"
  >;
}
export interface Page<T> {
  data: T[];
  meta: { page: number; pageSize: number; total: number };
}
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
const base = (import.meta.env.VITE_API_BASE_URL || "/api").replace(/\/$/, "");
export async function request<T>(
  path: string,
  init: RequestInit = {},
  token?: string,
): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body) headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", "Bearer " + token);
  const response = await fetch(base + path, { ...init, headers });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new ApiError(
      response.status,
      body?.error?.message || "The request could not be completed.",
    );
  }
  if (response.status === 204) return undefined as T;
  return response.json();
}
export const errorText = (error: unknown) =>
  error instanceof ApiError
    ? error.message
    : "Unable to reach the server. Please try again.";
const moneyFormat = new Intl.NumberFormat(undefined, {
  style: "currency",
  currency: import.meta.env.VITE_CURRENCY || "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
export function money(decimal: string, quantity = 1) {
  const [whole = "0", fraction = ""] = decimal.split(".");
  const cents =
    (BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"))) * BigInt(quantity);
  return moneyFormat
    .formatToParts(cents / 100n)
    .map((part) =>
      part.type === "fraction"
        ? String(cents % 100n).padStart(2, "0")
        : part.value,
    )
    .join("");
}
export const dateTime = (iso: string) =>
  new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(new Date(iso));
