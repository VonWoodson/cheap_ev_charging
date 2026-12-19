import { createClient } from "@neon/neon-js";
import type { Database } from "../types";

const databaseUrl = import.meta.env.VITE_NEON_DATABASE_URL?.trim();

export const neonClient = databaseUrl
  ? createClient<Database>(databaseUrl, {
      auth: {
        allowAnonymous: true,
      },
    })
  : null;
