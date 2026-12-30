import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { homeFor, useUser } from "../lib/session";
import type { UserRole } from "../types/user";

/** Only for people who are logged in; with `only`, just for these roles. The server checks this again. */
export default function Guard({ only, children }: { only?: UserRole[]; children: ReactNode }) {
  const user = useUser();
  const { pathname, search } = useLocation();
  if (!user) return <Navigate to="/login" replace state={{ from: pathname + search }} />;
  if (only && !only.includes(user.role)) return <Navigate to={homeFor(user.role)} replace />;
  return children;
}
