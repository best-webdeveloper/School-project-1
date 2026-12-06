import { getSessionUser } from "@/lib/auth";
import { AuthGate } from "@/components/app/auth-gate";

export default async function Page() {
  const user = await getSessionUser();
  // AuthGate renders the app from the server session cookie, or bootstraps
  // from the client token when cookies are unavailable (iframe previews).
  return <AuthGate serverUser={user} />;
}
