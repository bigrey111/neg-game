import { createHash } from "node:crypto";

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff"
    }
  });

export default async (request) => {
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const origin = request.headers.get("origin");
  const requestOrigin = new URL(request.url).origin;
  if (origin && origin !== requestOrigin) return json({ error: "Origin không hợp lệ." }, 403);

  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const salt = process.env.PLAY_HASH_SALT;
  if (!supabaseUrl || !serviceKey || !salt) return json({ error: "Thiếu cấu hình server." }, 503);

  try {
    const body = await request.json();
    const gameId = String(body.gameId || "");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(gameId)) {
      return json({ error: "Mã game không hợp lệ." }, 400);
    }

    const netlifyIp = request.headers.get("x-nf-client-connection-ip");
    const forwardedIp = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
    const ip = netlifyIp || forwardedIp || "unknown";
    const ipHash = createHash("sha256").update(`${salt}:${ip}`).digest("hex");

    const endpoint = `${supabaseUrl.replace(/\/$/, "")}/rest/v1/rpc/record_game_play_secure`;
    const result = await fetch(endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "apikey": serviceKey,
        "authorization": `Bearer ${serviceKey}`
      },
      body: JSON.stringify({ p_game_id: gameId, p_ip_hash: ipHash })
    });

    if (!result.ok) return json({ error: "Không ghi nhận được lượt chơi." }, 502);
    const counted = await result.json();
    return json({ counted: counted === true });
  } catch {
    return json({ error: "Yêu cầu không hợp lệ." }, 400);
  }
};
