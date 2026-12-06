import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, join, normalize, sep } from "node:path";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".json": "application/json",
};

/**
 * Servidor HTTP mínimo, só em 127.0.0.1, para o navegador abrir o build do jogo.
 * `mounts` publica outras pastas em prefixos (ex.: { "/avatars/": pastaDasFotos }).
 * `ports` > 1 abre o mesmo conteúdo em mais portas. (Testado para as fotos: não ajudou, pois o
 * limite é a decodificação das imagens no navegador, não as conexões.)
 */
export async function serveDirectory(
  root: string,
  mounts: Record<string, string> = {},
  ports = 1,
): Promise<{ url: string; urls: string[]; close: () => Promise<void> }> {
  const handler = (req: IncomingMessage, res: ServerResponse) => {
    const pathname = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
    const prefix = Object.keys(mounts).find((p) => pathname.startsWith(p));
    const base = normalize(prefix ? mounts[prefix]! : root);
    const rel = prefix ? pathname.slice(prefix.length) : pathname === "/" ? "index.html" : pathname;
    const file = normalize(join(base, rel));
    if (!file.startsWith(base.endsWith(sep) ? base : base + sep) || !existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, {
      "content-type": TYPES[extname(file)] ?? "application/octet-stream",
      // As outras portas são outra "origem" para o navegador
      "access-control-allow-origin": "*",
    });
    createReadStream(file).pipe(res);
  };

  const servers: Server[] = [];
  const urls: string[] = [];
  for (let i = 0; i < Math.max(1, ports); i++) {
    const server = createServer(handler);
    server.keepAliveTimeout = 5_000;
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    servers.push(server);
    urls.push(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
  }
  return {
    url: urls[0]!,
    urls,
    close: () =>
      Promise.all(
        servers.map(
          (s) =>
            new Promise<void>((resolve) => {
              s.closeAllConnections();
              s.close(() => resolve());
            }),
        ),
      ).then(() => undefined),
  };
}
