import http from "node:http";
import https from "node:https";
import tls from "node:tls";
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
  const agent = new https.Agent({ keepAlive: false });
  // Self-signed upstream: CA check is replaced by SHA-256 pinning. The socket is
  // handed to the HTTP layer only after the pin matched, so no request bytes
  // (incl. Authorization) are sent to an unpinned peer.
  agent.createConnection = (opts, cb) => {
    if (!expectedFp) {
      cb(new Error("UNIFI_TLS_FINGERPRINT_SHA256 not set"));
      return undefined;
    }
    const s = tls.connect({
      ...opts,
      servername: u.hostname,
      rejectUnauthorized: false,
    });
    let done = false;
    s.once("secureConnect", () => {
      const cert = s.getPeerCertificate();
      const fp = normalizeFingerprintSha256(cert?.fingerprint256 ?? "");
      done = true;
      if (fp !== expectedFp) {
        s.destroy();
        cb(
          new Error(
            "TLS fingerprint mismatch: got " + (cert?.fingerprint256 ?? "none"),
          ),
        );
      } else {
        cb(null, s);
      }
    });
    s.once("error", (e) => {
      if (!done) {
        done = true;
        cb(e);
      }
    });
    return undefined;
  };
  return agent;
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