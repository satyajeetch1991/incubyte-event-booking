import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ArrowUpRight, Eye, EyeOff } from "lucide-react";
import { Brand, Feedback } from "./ui";
import { errorText, request, type Session } from "./api";
import { useSession } from "./session";
const schema = (registering: boolean) =>
  z.object({
    name: registering
      ? z.string().trim().min(1, "Enter your name.").max(100)
      : z.string(),
    email: z.string().trim().pipe(z.email("Enter a valid email address.")),
    password: z
      .string()
      .min(1, "Enter your password.")
      .refine(
        (v) => !registering || Array.from(v).length >= 12,
        "Use at least 12 characters.",
      )
      .refine(
        (v) => new TextEncoder().encode(v).length <= 72,
        "Use at most 72 UTF-8 bytes.",
      ),
  });
export function Auth({ registering }: { registering: boolean }) {
  const { signIn } = useSession(),
    location = useLocation();
  const [visible, show] = useState(false),
    [error, setError] = useState("");
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema(registering)),
    defaultValues: { name: "", email: "", password: "" },
  });
  return (
    <div className="auth-page">
      <section className="auth-panel">
        <Brand />
        <main className="auth-form">
          <h1>{registering ? "Create account" : "Welcome back."}</h1>
          <p>
            {registering
              ? "Create your Boxseat account to reserve tickets."
              : "Sign in to discover events and manage your tickets."}
          </p>
          <form
            noValidate
            onSubmit={handleSubmit(async (values) => {
              setError("");
              try {
                const body = registering
                  ? values
                  : { email: values.email, password: values.password };
                const res = await request<{ data: Session }>(
                  "/auth/" + (registering ? "register" : "login"),
                  { method: "POST", body: JSON.stringify(body) },
                );
                signIn(res.data);
              } catch (e) {
                setError(errorText(e));
              }
            })}
          >
            {registering && (
              <label>
                Name
                <input autoComplete="name" {...register("name")} />
                {errors.name && (
                  <small role="alert">{errors.name.message}</small>
                )}
              </label>
            )}
            <label>
              Email
              <input
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                {...register("email")}
              />
            </label>
            {errors.email && <small role="alert">{errors.email.message}</small>}
            <label htmlFor="password">Password</label>
            <div className="password">
              <input
                id="password"
                type={visible ? "text" : "password"}
                autoComplete={registering ? "new-password" : "current-password"}
                {...register("password")}
              />
              <button
                type="button"
                className="icon"
                aria-label={visible ? "Hide password" : "Show password"}
                onClick={() => show(!visible)}
              >
                {visible ? <EyeOff /> : <Eye />}
              </button>
            </div>
            {errors.password && (
              <small role="alert">{errors.password.message}</small>
            )}
            {error && <Feedback error={error} />}
            <button className="primary wide" disabled={isSubmitting}>
              {isSubmitting
                ? "Please wait…"
                : registering
                  ? "Create account"
                  : "Sign in"}
              <ArrowUpRight />
            </button>
          </form>
          <p className="auth-switch">
            {registering ? "Already have an account?" : "New to Boxseat?"}{" "}
            <Link
              to={registering ? "/login" : "/register"}
              state={location.state}
            >
              {registering ? "Sign in" : "Create account"}
            </Link>
          </p>
        </main>
      </section>
      <aside className="auth-photo" aria-label="Live event photography">
        <div className="poster-type" aria-hidden="true">
          ADMIT
          <br />
          <em>ONE.</em>
        </div>
        <div className="barcode" aria-hidden="true" />
      </aside>
    </div>
  );
}
