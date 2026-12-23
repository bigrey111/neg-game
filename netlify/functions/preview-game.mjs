import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff"
    }
  });

function isPrivateIPv4(ip) {
  const p = ip.split(".").map(Number);
  if (p.length !== 4 || p.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a,b] = p;
  return a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51) ||
    (a === 203 && b === 0);
}

function isPrivateIPv6(ip) {
  const value = ip.toLowerCase().split("%")[0];
  if (value === "::" || value === "::1") return true;
  if (value.startsWith("fc") || value.startsWith("fd") || value.startsWith("fe8") ||
      value.startsWith("fe9") || value.startsWith("fea") || value.startsWith("feb") ||
      value.startsWith("ff")) return true;
  const mapped = value.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPrivateIPv4(mapped[1]);
  return false;
}

async function assertPublicHttps(url) {
  if (url.protocol !== "https:") throw new Error("Chỉ hỗ trợ link HTTPS.");
  if (url.username || url.password) throw new Error("URL không được chứa thông tin đăng nhập.");
  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!hostname || hostname === "localhost" || hostname.endsWith(".localhost") ||
      hostname.endsWith(".local") || hostname.endsWith(".internal")) {
    throw new Error("Tên miền không hợp lệ.");
  }
  const ipType = isIP(hostname);
  if (ipType === 4 && isPrivateIPv4(hostname)) throw new Error("Không cho phép địa chỉ IP nội bộ.");
  if (ipType === 6 && isPrivateIPv6(hostname)) throw new Error("Không cho phép địa chỉ IP nội bộ.");
  if (!ipType) {
    const addresses = await lookup(hostname, { all: true, verbatim: true });
    if (!addresses.length || addresses.some(a => a.family === 4 ? isPrivateIPv4(a.address) : isPrivateIPv6(a.address))) {
      throw new Error("Tên miền không trỏ tới máy chủ công khai hợp lệ.");
    }
  }
}

async function readLimited(response, maxBytes) {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const chunks = [];
  let total = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new Error("Trang web quá lớn để đọc thông tin xem trước.");
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }
  return new TextDecoder("utf-8").decode(merged);
}

function decodeHtml(s = "") {
  return s
    .replace(/&amp;/gi, "&").replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'").replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
}

function attributes(tag) {
  const result = {};
  const re = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g;
  let match;
  while ((match = re.exec(tag))) result[match[1].toLowerCase()] = decodeHtml(match[2] ?? match[3] ?? match[4] ?? "");
  return result;
}

function metadata(html, pageUrl) {
  const metas = {};
  for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
    const a = attributes(tag);
    const key = (a.property || a.name || a.itemprop || "").toLowerCase();
    if (key && a.content) metas[key] = a.content.trim();
  }
  const titleTag = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "";
  const title = metas["og:title"] || metas["twitter:title"] || metas["title"] ||
    decodeHtml(titleTag.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
  const description = metas["og:description"] || metas["description"] || metas["twitter:description"] || "";
  let image = metas["og:image"] || metas["og:image:secure_url"] || metas["twitter:image"] || "";
  if (image) {
    try {
      const imageUrl = new URL(image, pageUrl);
      image = imageUrl.protocol === "https:" ? imageUrl.href : "";
    } catch { image = ""; }
  }
  return {
    title: decodeHtml(title).slice(0, 160),
    description: decodeHtml(description).slice(0, 600),
    image,
    source: new URL(pageUrl).hostname
  };
}

export default async (request) => {
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
  try {
    const body = await request.json();
    if (typeof body.url !== "string" || body.url.length > 2048) return json({ error: "Link không hợp lệ." }, 400);

    let current = new URL(body.url);
    let response;
    for (let redirects = 0; redirects <= 3; redirects++) {
      await assertPublicHttps(current);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 9000);
      try {
        response = await fetch(current, {
          method: "GET",
          redirect: "manual",
          signal: controller.signal,
          headers: {
            "user-agent": "GameToanMetadataBot/1.0",
            "accept": "text/html,application/xhtml+xml"
          }
        });
      } finally {
        clearTimeout(timer);
      }

      if ([301,302,303,307,308].includes(response.status)) {
        const location = response.headers.get("location");
        if (!location || redirects === 3) return json({ error: "Trang web chuyển hướng quá nhiều lần." }, 422);
        current = new URL(location, current);
        continue;
      }
      break;
    }

    if (!response?.ok) return json({ error: `Không đọc được trang game (HTTP ${response?.status || "?"}).` }, 422);
    const contentType = response.headers.get("content-type") || "";
    if (!contentType.toLowerCase().includes("text/html")) return json({ error: "Link này không trả về trang HTML." }, 422);
    const html = await readLimited(response, 1024 * 1024);
    const data = metadata(html, current.href);
    if (!data.title && !data.description && !data.image) {
      return json({ error: "Không tìm thấy Open Graph/title/description trong trang. Bạn có thể nhập thông tin thủ công." }, 422);
    }
    return json(data);
  } catch (error) {
    const message = error.name === "AbortError" ? "Trang web phản hồi quá lâu." : error.message || "Không thể đọc metadata.";
    return json({ error: message }, 400);
  }
};
