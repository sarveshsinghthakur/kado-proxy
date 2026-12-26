import crypto from "node:crypto";

export const config = {
  api: {
    bodyParser: false,
  },
};

const UPSTREAM = (process.env.KADO_UPSTREAM || "https://api.kado.so/v1").replace(/\/+$/, "");

// Fixed, non-PII identifier (do NOT rotate per session).
// Derived from KADO_SAFETY_SEED (set this env var on Vercel).
// If the env var is missing, fall back to the original seed so the
// deployed endpoint keeps the same fixed identifier as the local proxy.
function safetyIdentifier() {
  const seed = process.env.KADO_SAFETY_SEED;
  if (seed) {
    return crypto.createHash("sha256").update(seed).digest("hex");
  }
  // Compute dynamically if env is unset to keep the original seed working
  // without embedding a different value.
  return crypto
    .createHash("sha256")
    .update("opencode-local-user-qwerty")
    .digest("hex");
}

function deriveRawPath(req) {
  const qp = req.query && req.query.path;
  if (qp) {
    const joined = Array.isArray(qp) ? qp.join("/") : String(qp);
    let search = "";
    try {
      const url = new URL(req.url || "/", "http://localhost");
      const params = new URLSearchParams(url.search);
      params.delete("path");
      const qs = params.toString();
      search = qs ? `?${qs}` : "";
    } catch {}
    return "/" + joined.replace(/^\/+/, "") + search;
  }

  let pathname = "/";
  let search = "";
  try {
    const url = new URL(req.url || "/", "http://localhost");
    pathname = url.pathname;
    const params = new URLSearchParams(url.search);
    // Vercel catch-all also injects ?path=... in some runtimes; drop it.
    params.delete("path");
    const qs = params.toString();
    search = qs ? `?${qs}` : "";
  } catch {
    pathname = req.url || "/";
  }

  let rawPath = pathname
    .replace(/^\/api\/v1(?=\/|$)/, "")
    .replace(/^\/v1(?=\/|$)/, "");
  if (!rawPath.startsWith("/")) rawPath = "/" + rawPath;
  return rawPath + search;
}

export default async function handler(req, res) {
  try {
    const rawTarget = deriveRawPath(req);
    const qIndex = rawTarget.indexOf("?");
    const rawPath = qIndex >= 0 ? rawTarget.slice(0, qIndex) : rawTarget;
    const search = qIndex >= 0 ? rawTarget.slice(qIndex) : "";
    const targetUrl = `${UPSTREAM}${rawPath}${search}`;

    const chunks = [];
    // In Vercel with bodyParser:false, req is a readable stream.
    // In the local wrapper it is too. Guard for already-parsed bodies.
    if (req.body && typeof req.body === "object" && Object.keys(req.body).length) {
      chunks.push(Buffer.from(JSON.stringify(req.body), "utf8"));
    } else if (req.body && typeof req.body === "string" && req.body.length) {
      chunks.push(Buffer.from(req.body, "utf8"));
    } else if (typeof req[Symbol.asyncIterator] === "function") {
      for await (const chunk of req) chunks.push(chunk);
    }

    let body = chunks.length ? Buffer.concat(chunks) : undefined;

    const headers = { ...req.headers };
    delete headers.host;
    delete headers["content-length"];
    delete headers.connection;

    if (
      req.method === "POST" &&
      rawPath.startsWith("/chat/completions") &&
      body?.length
    ) {
      try {
        const parsed = JSON.parse(body.toString("utf8"));
        if (parsed && typeof parsed === "object" && !parsed.safety_identifier) {
          parsed.safety_identifier = safetyIdentifier();
        }
        body = Buffer.from(JSON.stringify(parsed), "utf8");
        headers["content-type"] = "application/json";
      } catch {
        // Non-JSON body: forward unchanged, as a transparent proxy should.
      }
    }

    const upstreamRes = await fetch(targetUrl, {
      method: req.method,
      headers,
      body: ["GET", "HEAD"].includes(req.method || "") ? undefined : body,
    });

    console.log(`[kado-proxy] ${req.method} ${rawPath} -> ${upstreamRes.status}`);

    res.statusCode = upstreamRes.status;
    upstreamRes.headers.forEach((value, key) => {
      if (!["transfer-encoding", "content-encoding"].includes(key.toLowerCase())) {
        res.setHeader(key, value);
      }
    });

    if (!upstreamRes.body) {
      res.end();
      return;
    }

    const reader = upstreamRes.body.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      res.write(value);
    }
    res.end();
  } catch (err) {
    console.error("[kado-proxy] error:", err);
    if (!res.headersSent) {
      res.statusCode = 502;
      res.setHeader("content-type", "application/json");
    }
    res.end(JSON.stringify({ error: { message: err?.message || "Proxy error" } }));
  }
}
