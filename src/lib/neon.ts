import { createClient } from "@neon/neon-js";
import type { Database } from "../types";

const authUrl = import.meta.env.VITE_NEON_AUTH_URL?.trim();
const dataApiUrl = import.meta.env.VITE_NEON_DATA_API_URL?.trim();

export const neonClient = authUrl && dataApiUrl
  ? createClient<Database>({
      auth: {
        url: authUrl,
        allowAnonymous: true,
      },
      dataApi: {
        url: dataApiUrl,
      },
    })
  : null;
