import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../site/", import.meta.url));
const port = Number(process.env.PORT || 4173);
const contentTypes = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8", ".webp": "image/webp",
  ".jpg": "image/jpeg", ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, "http://localhost");
    const relative = decodeURIComponent(url.pathname).replace(/^\/torre-dos-eletros(?=\/)/, "").replace(/^\/+/, "");
    const file = path.resolve(root, relative || "index.html");
    if (path.relative(root, file).startsWith("..")) throw new Error("outside root");
    const buffer = await readFile(file);
    response.writeHead(200, { "Content-Type": contentTypes[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
    response.end(buffer);
  } catch {
    response.writeHead(404);
    response.end("Arquivo não encontrado");
  }
});
server.listen(port, "127.0.0.1", () => console.log("http://127.0.0.1:" + port + "/torre-dos-eletros/"));
