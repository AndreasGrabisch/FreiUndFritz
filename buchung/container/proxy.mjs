import http from "node:http";
import https from "node:https";
import { URL } from "node:url";

const PORT = Number(process.env.PORT || 8080);

function normalizeFingerprintSha256(input) {
  return String(input)
    .trim()
    .toUpperCase()
    .replace(/[^0-9A-F]/g, "");
}

const expectedFp = normalizeFingerprintSha256(
  process.env.UNIFI_TLS_FINGERPRINT_SHA256 || "",
);

function pinnedAgent(upstreamBase) {
  const u = new URL(upstreamBase);
  return new https.Agent({
    checkServerIdentity(_hostname, cert) {
      const fp = normalizeFingerprintSha256(cert.fingerprint256 ?? "");
      if (!expectedFp) {
        return new Error("UNIFI_TLS_FINGERPRINT_SHA256 not set");
      }
      if (fp !== expectedFp) {
        return new Error(
          `TLS fingerprint mismatch: got ${cert.fingerprint256}`,
        );
      }
      return undefined;
    },
    servername: u.hostname,
  });
}

const server = http.createServer((req, res) => {
  const upstreamBase = req.headers["x-upstream-base"];
  if (!upstreamBase || typeof upstreamBase !== "string") {
    res.writeHead(400);
    res.end("Missing X-Upstream-Base");
    return;
  }

  const targetPath = req.url || "/";
  const target = new URL(upstreamBase);
  const agent = pinnedAgent(upstreamBase);

  const headers = { ...req.headers };
  delete headers.host;
  delete headers["x-upstream-base"];
  headers.host = target.host;

  const proxyReq = https.request(
    {
      protocol: target.protocol,
      hostname: target.hostname,
      port: target.port || 443,
      path: targetPath,
      method: req.method,
      headers,
      agent,
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode ?? 502, proxyRes.headers);
      proxyRes.pipe(res);
    },
  );

  proxyReq.on("error", (err) => {
    res.writeHead(502);
    res.end(err.message);
  });

  req.pipe(proxyReq);
});

server.listen(PORT, () => {
  console.log(`UniFi TLS proxy listening on ${PORT}`);
});