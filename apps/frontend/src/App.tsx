import {
  Link,
  NavLink,
  Navigate,
  Routes,
  Route,
  Outlet,
  useLocation,
} from "react-router-dom";
import { LogOut } from "lucide-react";
import { Auth } from "./Auth";
import { Admin } from "./Admin";
import { Bookings } from "./Bookings";
import { Catalog, EventDetail } from "./Events";
import { SessionProvider, useSession } from "./session";
import { Brand, Boundary } from "./ui";
function Shell() {
  const { session, signOut } = useSession(),
    location = useLocation();
  if (!session)
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: location.pathname + location.search }}
      />
    );
  return (
    <>
      <header className="nav">
        <div className="nav-inner">
          <Link to="/events" aria-label="Boxseat home">
            <Brand />
          </Link>
          <nav aria-label="Main navigation">
            <NavLink to="/events">Discover</NavLink>
            <NavLink to="/bookings">My bookings</NavLink>
            {session.user.role === "ADMIN" && (
              <NavLink to="/admin/events">Manage events</NavLink>
            )}
          </nav>
          <button className="logout" aria-label="Sign out" onClick={signOut}>
            <LogOut size={17} />
            <span>Sign out</span>
          </button>
        </div>
      </header>
      <Outlet />
    </>
  );
}
function Entry({ registering }: { registering: boolean }) {
  const { session } = useSession(),
    location = useLocation();
  const from = location.state?.from;
  return session ? (
    <Navigate
      replace
      to={
        typeof from === "string" &&
        /^\/(events|bookings|admin)(\/|\?|$)/.test(from)
          ? from
          : "/events"
      }
    />
  ) : (
    <Auth key={String(registering)} registering={registering} />
  );
}
function AdminRoute() {
  return useSession().session?.user.role === "ADMIN" ? (
    <Admin />
  ) : (
    <Navigate replace to="/events" />
  );
}
export function App() {
  return (
    <Boundary>
      <SessionProvider>
        <Routes>
          <Route path="/login" element={<Entry registering={false} />} />
          <Route path="/register" element={<Entry registering />} />
          <Route element={<Shell />}>
            <Route path="/events" element={<Catalog />} />
            <Route path="/events/:id" element={<EventDetail />} />
            <Route path="/bookings" element={<Bookings />} />
            <Route path="/admin/events" element={<AdminRoute />} />
          </Route>
          <Route path="*" element={<Navigate replace to="/events" />} />
        </Routes>
      </SessionProvider>
    </Boundary>
  );
}
