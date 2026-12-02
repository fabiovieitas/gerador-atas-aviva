interface ApiRequest {
  method?: string;
}

interface ApiResponse {
  status: (code: number) => { json: (body: unknown) => void };
}

const SUPABASE_URL =
  process.env.VITE_SUPABASE_URL &&
  !process.env.VITE_SUPABASE_URL.includes("tkdtagdpqipdvwceqkoa") &&
  !process.env.VITE_SUPABASE_URL.includes("pnxssrrfgmmcxvrwzkvh")
    ? process.env.VITE_SUPABASE_URL
    : "https://elarbdbtymfqdboufama.supabase.co";

const SUPABASE_ANON_KEY =
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVsYXJiZGJ0eW1mcWRib3VmYW1hIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTM3MTQ4NjEsImV4cCI6MjEwOTI5MDg2MX0.Al8WNbTH7QBtBn6uwXazWIEVzZ7_3MddglDeoHWCUJM";

/**
 * Rota leve de keep-alive executada periodicamente pelo Vercel Cron
 * para impedir que o projeto gratuito no Supabase entre em pausa por inatividade.
 */
export default async function handler(_req: ApiRequest, res: ApiResponse) {
  const startedAt = new Date().toISOString();

  try {
    // Executa consulta mínima de leitura no PostgreSQL via RPC pública segura
    const rpcResp = await fetch(`${SUPABASE_URL}/rest/v1/rpc/has_any_profile`, {
      method: "POST",
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        "Content-Type": "application/json",
      },
      body: "{}",
    });

    if (rpcResp.ok) {
      return res.status(200).json({
        ok: true,
        source: "rpc/has_any_profile",
        checkedAt: startedAt,
      });
    }

    // Fallback: consulta leve na tabela churches ou health do Auth
    const healthResp = await fetch(`${SUPABASE_URL}/auth/v1/health`, {
      headers: { apikey: SUPABASE_ANON_KEY },
    });

    return res.status(healthResp.ok ? 200 : 502).json({
      ok: healthResp.ok,
      source: "auth/v1/health",
      status: healthResp.status,
      checkedAt: startedAt,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Erro desconhecido";
    return res.status(500).json({
      ok: false,
      error: message,
      checkedAt: startedAt,
    });
  }
}
