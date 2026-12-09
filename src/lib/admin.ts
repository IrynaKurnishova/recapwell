import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

/**
 * Is the signed-in user a Recapwell super admin? Asked as the user (RPC reads
 * their own profile), never trusted from the client. Pages that use the secret
 * key for cross-tenant reads must call this first.
 */
export const isSuperAdmin = cache(async () => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("is_super_admin");
  return !error && data === true;
});
