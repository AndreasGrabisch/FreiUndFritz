export type RequestContext = {
  ipHash: string | null;
  userAgentShort: string | null;
  clientIp: string | null;
};

const UA_MAX = 120;

export function clientIpFromRequest(request: Request): string | null {
  const cf = request.headers.get("CF-Connecting-IP");
  if (cf) return cf.trim();
  const xff = request.headers.get("X-Forwarded-For");
  if (xff) return xff.split(",")[0]!.trim();
  return null;
}

export async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function ipHashForAudit(ip: string | null, salt = "ff-buchung-audit"): Promise<string | null> {
  if (!ip) return null;
  return sha256Hex(`${salt}:${ip}`);
}

export function shortenUserAgent(ua: string | null): string | null {
  if (!ua) return null;
  const cleaned = ua.replace(/[\x00-\x1f]/g, " ").trim();
  if (!cleaned) return null;
  return cleaned.length > UA_MAX ? cleaned.slice(0, UA_MAX) : cleaned;
}

export async function requestContextFrom(request: Request): Promise<RequestContext> {
  const clientIp = clientIpFromRequest(request);
  return {
    clientIp,
    ipHash: await ipHashForAudit(clientIp),
    userAgentShort: shortenUserAgent(request.headers.get("User-Agent")),
  };
}