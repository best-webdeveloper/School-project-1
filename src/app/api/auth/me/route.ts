import { getSessionUser } from "@/lib/auth";
import { ok, route } from "@/lib/api";

export const GET = route(async () => {
  const user = await getSessionUser();
  return ok({ user });
});
