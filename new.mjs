// Local-only wrapper: run the same Vercel handler as a standalone server.
// Usage:  KADO_SAFETY_SEED=your-seed node new.mjs
// Listens on http://127.0.0.1:8787/v1 -> https://api.kado.so/v1
import http from "node:http";
import handler from "./api/v1/[...path].js";

const PORT = process.env.PORT ? Number(process.env.PORT) : 8787;
const HOST = process.env.HOST || "127.0.0.1";

const server = http.createServer((req, res) => {
  handler(req, res);
});

server.listen(PORT, HOST, () => {
  console.log(`Kado proxy listening on http://${HOST}:${PORT}/v1`);
});
