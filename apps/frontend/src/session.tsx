import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { request, ApiError, errorText, type Session } from "./api";

type Call = <T>(path: string, init?: RequestInit) => Promise<T>;
type State = {
  session: Session | null;
  signIn: (session: Session) => void;
  signOut: () => void;
  call: Call;
  notify: (message: string) => void;
};
const Context = createContext<State | null>(null);
export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [notice, notify] = useState("");
  useEffect(() => {
    if (!session) return;
    const timer = setTimeout(() => setSession(null), session.expiresIn * 1000);
    return () => clearTimeout(timer);
  }, [session]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => notify(""), 5000);
    return () => clearTimeout(timer);
  }, [notice]);
  const call = useCallback<Call>(
    async <T,>(path: string, init?: RequestInit) => {
      try {
        return await request<T>(path, init, session?.accessToken);
      } catch (e) {
        if (e instanceof ApiError && e.status === 401)
          setSession((current) => (current === session ? null : current));
        throw e;
      }
    },
    [session],
  );
  return (
    <Context.Provider
      value={{
        session,
        signIn: setSession,
        signOut: () => {
          setSession(null);
          notify("");
        },
        call,
        notify,
      }}
    >
      {children}
      <div
        aria-live="polite"
        role="status"
        className={notice ? "toast" : undefined}
      >
        {notice}
      </div>
    </Context.Provider>
  );
}
export function useSession() {
  const ctx = useContext(Context);
  if (!ctx) throw new Error("Missing session provider");
  return ctx;
}
export function useResource<T>(path: string) {
  const { call } = useSession();
  const [version, bump] = useState(0);
  const [result, setResult] = useState<{
    path: string;
    version: number;
    data?: T;
    error?: string;
  } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    call<T>(path, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setResult({ path, version, data });
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setResult({ path, version, error: errorText(error) });
      });
    return () => controller.abort();
  }, [call, path, version]);
  const current =
    result?.path === path && result.version === version ? result : null;
  return {
    data: current?.data,
    error: current?.error,
    reload: () => bump((v) => v + 1),
  };
}
