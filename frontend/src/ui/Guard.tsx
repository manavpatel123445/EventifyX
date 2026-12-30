import { useEffect, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Navigate, useLocation } from "react-router-dom";
import { homeFor, saveUser, useUser } from "../lib/session";
import { getProfile } from "../services/userService";
import type { User } from "../types/user";

/** Pages that need a login, and some that need a role. */
export default function Guard({ children, only }: { children: ReactNode; only?: string[] }) {
  const user = useUser();
  const { pathname, search } = useLocation();
  const allowed = !only || (!!user && only.includes(user.role));

  /* The role in this browser can be old: an admin may have changed it. Ask the server before we say no. */
  const { data, isPending } = useQuery({ queryKey: ["me"], queryFn: getProfile, enabled: !!user && !allowed, staleTime: 60_000 });
  const role = data?.user.role;
  useEffect(() => {
    if (user && data && role !== user.role) saveUser({ ...user, ...data.user } as User);
  }, [data, role, user]);

  if (!user) return <Navigate to="/login" replace state={{ from: pathname + search }} />;
  if (allowed) return children;
  if (isPending || (role && only!.includes(role))) return <div className="min-h-svh" role="status" aria-label="Loading" />;
  return <Navigate to={homeFor(user.role)} replace />;
}
