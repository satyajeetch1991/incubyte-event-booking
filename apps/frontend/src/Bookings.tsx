import { useState } from "react";
import { Link } from "react-router-dom";
import { Ticket } from "lucide-react";
import { type Booking, type Page, errorText, dateTime, money } from "./api";
import { useSession, useResource } from "./session";
import { Pager, Loading, Feedback, Modal, useNow } from "./ui";

export function Bookings() {
  const [page, setPage] = useState(1),
    [selected, select] = useState<Booking | null>(null),
    [failure, fail] = useState(""),
    [busy, setBusy] = useState(false);
  const { data, error, reload } = useResource<Page<Booking>>(
    "/bookings/me?pageSize=12&page=" + page,
  );
  const now = useNow(data?.data.map((b) => b.event.startsAt) ?? []);
  const { call, notify } = useSession();
  return (
    <main className="container">
      <header className="page-title">
        <Ticket />
        <h1>My bookings</h1>
      </header>
      {error ? (
        <Feedback error={error} retry={reload} />
      ) : !data ? (
        <Loading label="bookings" />
      ) : !data.data.length ? (
        <div className="empty">
          <Ticket />
          <h2>No bookings yet</h2>
          <Link to="/events">Explore events</Link>
        </div>
      ) : (
        <div className="stack">
          {data.data.map((b) => (
            <article key={b.id} className="booking-row">
              <div className="ticket-stub">
                <Ticket />
              </div>
              <div>
                <span className={"pill " + b.status.toLowerCase()}>
                  {b.status === "CONFIRMED" ? "Confirmed" : "Cancelled"}
                </span>
                <h2>
                  <Link to={"/events/" + b.event.id}>{b.event.name}</Link>
                </h2>
                <p>
                  {dateTime(b.event.startsAt)} · {b.event.venue}
                </p>
                <small>Booked {dateTime(b.bookedAt)}</small>
                <small className="ref">Reference {b.id}</small>
              </div>
              <div className="booking-total">
                <strong>{money(b.totalPrice)}</strong>
                <small>
                  {b.tickets} {b.tickets === 1 ? "ticket" : "tickets"}
                </small>
                {b.canCancel && Date.parse(b.event.startsAt) > now && (
                  <button
                    className="secondary"
                    onClick={() => {
                      select(b);
                      fail("");
                    }}
                  >
                    Cancel booking
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
      {data && <Pager meta={data.meta} onPage={setPage} />}
      {selected && (
        <Modal
          title="Cancel this booking?"
          busy={busy}
          close={() => select(null)}
        >
          <p>
            Your {selected.tickets}{" "}
            {selected.tickets === 1 ? "ticket" : "tickets"} for{" "}
            {selected.event.name} will be released.
          </p>
          {failure && <Feedback error={failure} />}
          <div className="actions">
            <button
              className="secondary"
              disabled={busy}
              onClick={() => select(null)}
            >
              Keep booking
            </button>
            <button
              className="danger"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await call("/bookings/" + selected.id + "/cancel", {
                    method: "POST",
                  });
                  select(null);
                  notify("Booking cancelled.");
                  reload();
                } catch (e) {
                  fail(errorText(e));
                  reload();
                } finally {
                  setBusy(false);
                }
              }}
            >
              Confirm cancellation
            </button>
          </div>
        </Modal>
      )}
    </main>
  );
}
