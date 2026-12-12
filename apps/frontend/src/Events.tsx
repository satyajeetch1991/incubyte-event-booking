import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import {
  Search,
  SlidersHorizontal,
  MapPin,
  ArrowLeft,
  Ticket,
  CalendarDays,
} from "lucide-react";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  money,
  dateTime,
  errorText,
  ApiError,
  type EventRecord,
  type Page,
} from "./api";
import { Feedback, Loading, Modal, Pager, useNow } from "./ui";
import { useResource, useSession } from "./session";

const seats = (n: number) => n + " seat" + (n === 1 ? "" : "s") + " left";
function BookButton({
  event,
  now,
  select,
}: {
  event: EventRecord;
  now: number;
  select: () => void;
}) {
  const started = Date.parse(event.startsAt) <= now;
  return (
    <button
      className="primary"
      disabled={started || !event.availableSeats}
      onClick={select}
    >
      {started ? "Event started" : !event.availableSeats ? "Sold out" : "Book"}
      <Ticket size={16} />
    </button>
  );
}
function Reserve({ event, close }: { event: EventRecord; close: () => void }) {
  const { call, notify } = useSession();
  const [error, setError] = useState(""),
    [conflict, setConflict] = useState(false);
  const now = useNow([event.startsAt]);
  const limit = event.availableSeats;
  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(
      z.object({
        tickets: z
          .number()
          .int()
          .min(1)
          .max(limit, "Only " + limit + " tickets available."),
      }),
    ),
    defaultValues: { tickets: 1 },
  });
  const quantity = watch("tickets");
  return (
    <Modal title="Book tickets" busy={isSubmitting} close={close}>
      <p className="lead">{event.name}</p>
      <p>
        {dateTime(event.startsAt)} · {event.venue}
      </p>
      <form
        noValidate
        onSubmit={handleSubmit(async ({ tickets }) => {
          setError("");
          try {
            await call("/events/" + event.id + "/book", {
              method: "POST",
              body: JSON.stringify({ tickets }),
            });
            notify("Booking confirmed.");
            close();
          } catch (e) {
            setError(errorText(e));
            if (e instanceof ApiError && [404, 409].includes(e.status))
              setConflict(true);
          }
        })}
      >
        <label>
          Tickets
          <input
            type="number"
            min="1"
            max={limit}
            {...register("tickets", { valueAsNumber: true })}
          />
        </label>
        {errors.tickets && <small role="alert">{errors.tickets.message}</small>}
        <p className="total">
          <span>Total</span>
          <strong>
            {Number.isSafeInteger(quantity) && quantity > 0 && quantity <= limit
              ? money(event.ticketPrice, quantity)
              : "—"}
          </strong>
        </p>
        {error && <Feedback error={error} />}
        <button
          className="primary wide"
          disabled={
            isSubmitting || conflict || Date.parse(event.startsAt) <= now
          }
        >
          {isSubmitting ? "Booking…" : "Confirm booking"}
        </button>
      </form>
    </Modal>
  );
}
function Filters({
  params,
  apply,
}: {
  params: URLSearchParams;
  apply: (p: URLSearchParams) => void;
}) {
  const advanced = [
    "category",
    "venue",
    "startDate",
    "endDate",
    "minPrice",
    "maxPrice",
    "sort",
  ];
  const [expanded, expand] = useState(advanced.some((k) => params.has(k))),
    [error, setError] = useState("");
  return (
    <form
      className="filters"
      onSubmit={(e) => {
        e.preventDefault();
        const next = new URLSearchParams();
        const data = new FormData(e.currentTarget);
        for (const [k, v] of data) {
          const s = String(v).trim();
          if (s) next.set(k, s);
        }
        if (
          (next.get("endDate") || "9999") < (next.get("startDate") || "") ||
          (next.has("minPrice") &&
            next.has("maxPrice") &&
            Number(next.get("minPrice")) > Number(next.get("maxPrice")))
        ) {
          setError("Check the filter range.");
          return;
        }
        setError("");
        apply(next);
      }}
    >
      <div className="filter-bar">
        <label className="search-field">
          <Search />
          <span className="sr-only">Event name</span>
          <input
            name="name"
            defaultValue={params.get("name") || ""}
            placeholder="Search events by name"
          />
        </label>
        <button
          className="secondary"
          type="button"
          aria-expanded={expanded}
          onClick={() => expand((v) => !v)}
        >
          <SlidersHorizontal size={17} />
          Filters
        </button>
        <button className="primary">Search</button>
      </div>
      <div className="filter-grid" hidden={!expanded}>
        {[
          ["venue", "Venue", "text"],
          ["category", "Category", "text"],
          ["startDate", "From date", "date"],
          ["endDate", "Through date", "date"],
          ["minPrice", "Minimum price", "number"],
          ["maxPrice", "Maximum price", "number"],
        ].map(([key, label, type]) => (
          <label key={key}>
            {label}
            <input
              name={key}
              type={type}
              min={type === "number" ? "0" : undefined}
              step={type === "number" ? ".01" : undefined}
              defaultValue={params.get(key!) || ""}
            />
          </label>
        ))}
        <label>
          Sort by
          <select name="sort" defaultValue={params.get("sort") || ""}>
            <option value="">Soonest first</option>
            <option value="-startsAt">Latest first</option>
            <option value="ticketPrice">Lowest price</option>
            <option value="-ticketPrice">Highest price</option>
          </select>
        </label>
      </div>
      {error && <Feedback error={error} />}
    </form>
  );
}
function searchPath(params: URLSearchParams) {
  const q = new URLSearchParams(params);
  q.set("pageSize", "12");
  for (const [key, target, days] of [
    ["startDate", "from", 0],
    ["endDate", "to", 1],
  ] as const) {
    const value = q.get(key);
    q.delete(key);
    if (!value) continue;
    const d = new Date(value + "T00:00:00");
    if (!Number.isFinite(d.getTime())) continue;
    d.setDate(d.getDate() + days);
    q.set(target, d.toISOString());
  }
  return "/events/search?" + q;
}
export function Catalog() {
  const [params, setParams] = useSearchParams();
  const { data, error, reload } = useResource<Page<EventRecord>>(
    searchPath(params),
  );
  const [selected, select] = useState<EventRecord | null>(null);
  const now = useNow(data?.data.map((e) => e.startsAt) ?? []);
  return (
    <main className="container">
      <section className="hero">
        <div>
          <div className="hero-icon">
            <Ticket />
          </div>
          <h1>
            Upcoming
            <br />
            <em>events.</em>
          </h1>
        </div>
      </section>
      <Filters key={params.toString()} params={params} apply={setParams} />
      <div className="section-title">
        <h2>Event listings</h2>
        {data && (
          <span>
            {data.meta.total} {data.meta.total === 1 ? "event" : "events"}
          </span>
        )}
        {params.size > 0 && (
          <button className="link" onClick={() => setParams({})}>
            Clear filters
          </button>
        )}
      </div>
      {error ? (
        <Feedback error={error} retry={reload} />
      ) : !data ? (
        <Loading label="events" />
      ) : !data.data.length ? (
        <div className="empty">
          <CalendarDays />
          <h3>No events found</h3>
          <p>
            {params.size
              ? "Try changing your filters."
              : "Upcoming events will appear here when they are published."}
          </p>
        </div>
      ) : (
        <div className="cards">
          {data.data.map((e) => (
            <article className="event-card" key={e.id}>
              <div className="card-top">
                <span className="category">{e.category}</span>
                <span className="code">{e.code}</span>
              </div>
              <h3>
                <Link to={"/events/" + e.id}>{e.name}</Link>
              </h3>
              <p>
                <CalendarDays />
                {dateTime(e.startsAt)}
              </p>
              <p>
                <MapPin />
                {e.venue}
              </p>
              <div className="card-bottom">
                <div>
                  <b>{money(e.ticketPrice)}</b>
                  <small>{seats(e.availableSeats)}</small>
                </div>
                <BookButton event={e} now={now} select={() => select(e)} />
              </div>
            </article>
          ))}
        </div>
      )}
      {data && (
        <Pager
          meta={data.meta}
          onPage={(p) => {
            const q = new URLSearchParams(params);
            q.set("page", String(p));
            setParams(q);
          }}
        />
      )}
      {selected && (
        <Reserve
          event={selected}
          close={() => {
            select(null);
            reload();
          }}
        />
      )}
    </main>
  );
}
export function EventDetail() {
  const { id } = useParams();
  const { data, error, reload } = useResource<{ data: EventRecord }>(
    "/events/" + encodeURIComponent(id ?? ""),
  );
  const [buy, setBuy] = useState(false);
  const e = data?.data;
  const now = useNow(e ? [e.startsAt] : []);
  return (
    <main className="container">
      <Link className="back" to="/events">
        <ArrowLeft size={16} />
        All events
      </Link>
      {error ? (
        <Feedback error={error} retry={reload} />
      ) : !e ? (
        <Loading label="event" />
      ) : (
        <section className="detail">
          <div className="detail-art">
            <Ticket size={80} />
          </div>
          <div>
            <span className="category">{e.category}</span>
            <h1>{e.name}</h1>
            <p>
              <MapPin />
              {e.venue}
            </p>
            <p>
              <CalendarDays />
              {dateTime(e.startsAt)}
            </p>
            <hr />
            <h2>{money(e.ticketPrice)}</h2>
            <p>{seats(e.availableSeats)}</p>
            <BookButton event={e} now={now} select={() => setBuy(true)} />
          </div>
        </section>
      )}
      {buy && e && (
        <Reserve
          event={e}
          close={() => {
            setBuy(false);
            reload();
          }}
        />
      )}
    </main>
  );
}
