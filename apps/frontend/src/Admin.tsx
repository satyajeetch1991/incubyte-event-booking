import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Settings2 } from "lucide-react";
import { type EventRecord, type Page, errorText, dateTime, money } from "./api";
import { useResource, useSession } from "./session";
import { Feedback, Loading, Modal, Pager } from "./ui";
type Task =
  { kind: "create" } | { kind: "edit" | "add" | "delete"; event: EventRecord };
const text = z.string().trim().min(1, "This field is required.").max(200);
function localInput(iso: string) {
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}
function Editor({
  task,
  close,
  saved,
}: {
  task: Task;
  close: () => void;
  saved: (message: string) => void;
}) {
  const event = "event" in task ? task.event : undefined;
  const title = {
    create: "Create event",
    edit: "Edit event",
    add: "Add seats",
    delete: "Delete event",
  }[task.kind];
  const { call } = useSession();
  const [error, setError] = useState("");
  const quantity = z
    .string()
    .regex(/^\d+$/, "Enter a whole number.")
    .refine((v) => Number(v) <= 2147483647, "Quantity is too large.");
  const schema = z.object({
    name: text,
    code: text,
    venue: text,
    category: text,
    startsAt: z
      .string()
      .refine((v) => Number.isFinite(Date.parse(v)), "Choose a date and time."),
    ticketPrice: z
      .string()
      .regex(
        /^(0|[1-9]\d{0,9})(\.\d{1,2})?$/,
        "Enter a nonnegative price with up to two decimal places.",
      ),
    availableSeats: quantity,
    seats: quantity.refine((v) => Number(v) > 0, "Add at least one seat."),
  });
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      name: event?.name ?? "",
      code: event?.code ?? "",
      venue: event?.venue ?? "",
      category: event?.category ?? "",
      startsAt: event ? localInput(event.startsAt) : "",
      ticketPrice: event?.ticketPrice ?? "",
      availableSeats: String(event?.availableSeats ?? 0),
      seats: "1",
    },
  });
  const edit = task.kind === "create" || task.kind === "edit";
  const fields = [
    ["name", "Event name", "text"],
    ["code", "Event code", "text"],
    ["venue", "Venue", "text"],
    ["category", "Category", "text"],
    ["startsAt", "Start time", "datetime-local"],
    ["ticketPrice", "Ticket price", "text"],
    ["availableSeats", "Available seats", "number"],
    ["seats", "Seats to add", "number"],
  ] as const;
  return (
    <Modal title={title} busy={isSubmitting} close={close}>
      <form
        noValidate
        onSubmit={handleSubmit(async (v) => {
          setError("");
          try {
            if (task.kind === "delete")
              await call("/events/" + task.event.id, { method: "DELETE" });
            else if (task.kind === "add")
              await call("/events/" + task.event.id + "/add-seats", {
                method: "POST",
                body: JSON.stringify({ seats: Number(v.seats) }),
              });
            else {
              const startsAt =
                event && localInput(event.startsAt) === v.startsAt
                  ? event.startsAt
                  : new Date(v.startsAt).toISOString();
              const body = {
                code: v.code,
                name: v.name,
                venue: v.venue,
                category: v.category,
                startsAt,
                ticketPrice: v.ticketPrice,
                ...(task.kind === "create"
                  ? { availableSeats: Number(v.availableSeats) }
                  : {}),
              };
              await call(
                task.kind === "create" ? "/events" : "/events/" + task.event.id,
                {
                  method: task.kind === "create" ? "POST" : "PUT",
                  body: JSON.stringify(body),
                },
              );
            }
            saved(
              {
                create: "Event created.",
                edit: "Event updated.",
                add: "Seats added.",
                delete: "Event deleted.",
              }[task.kind],
            );
          } catch (e) {
            setError(errorText(e));
          }
        })}
      >
        {task.kind === "delete" ? (
          <p>
            Delete <strong>{event?.name}</strong>? This action is permanent.
          </p>
        ) : (
          <div className="form-grid">
            {fields
              .filter(([key]) =>
                edit
                  ? key !== "seats" &&
                    (key !== "availableSeats" || task.kind === "create")
                  : key === "seats",
              )
              .map(([key, label, type]) => (
                <div key={key}>
                  <label>
                    {label}
                    <input type={type} {...register(key)} />
                  </label>
                  {errors[key] && (
                    <small role="alert">{errors[key]?.message}</small>
                  )}
                </div>
              ))}
          </div>
        )}
        {error && <Feedback error={error} />}
        <div className="actions">
          <button
            type="button"
            className="secondary"
            disabled={isSubmitting}
            onClick={close}
          >
            Cancel
          </button>
          <button
            className={task.kind === "delete" ? "danger" : "primary"}
            disabled={isSubmitting}
          >
            {isSubmitting ? "Saving…" : edit ? "Save event" : title}
          </button>
        </div>
      </form>
    </Modal>
  );
}
export function Admin() {
  const [page, setPage] = useState(1),
    [task, setTask] = useState<Task | null>(null);
  const { notify } = useSession();
  const { data, error, reload } = useResource<Page<EventRecord>>(
    "/events?page=" + page + "&pageSize=12",
  );
  return (
    <main className="container">
      <header className="page-title">
        <Settings2 />
        <h1>Manage events</h1>
        <button className="primary" onClick={() => setTask({ kind: "create" })}>
          <Plus />
          Create event
        </button>
      </header>
      {error ? (
        <Feedback error={error} retry={reload} />
      ) : !data ? (
        <Loading label="events" />
      ) : data.data.length === 0 ? (
        <div className="empty">
          <h2>No upcoming events</h2>
          <p>Create an event to open it for bookings.</p>
        </div>
      ) : (
        <div className="stack">
          {data.data.map((e) => (
            <article className="admin-row" key={e.id}>
              <div>
                <span className="category">{e.category}</span>
                <h2>{e.name}</h2>
                <p>
                  {e.venue} · {dateTime(e.startsAt)}
                </p>
                <small>
                  {money(e.ticketPrice)} · {e.availableSeats} of {e.capacity}{" "}
                  seats available
                </small>
              </div>
              <div className="actions">
                {(["edit", "add", "delete"] as const).map((kind) => (
                  <button
                    className="secondary"
                    key={kind}
                    onClick={() => setTask({ kind, event: e })}
                  >
                    {{ edit: "Edit", add: "Add seats", delete: "Delete" }[kind]}
                  </button>
                ))}
              </div>
            </article>
          ))}
        </div>
      )}
      {data && <Pager meta={data.meta} onPage={setPage} />}
      {task && (
        <Editor
          task={task}
          close={() => setTask(null)}
          saved={(message) => {
            setTask(null);
            notify(message);
            if (task.kind === "delete" && data?.data.length === 1 && page > 1)
              setPage(page - 1);
            else reload();
          }}
        />
      )}
    </main>
  );
}
