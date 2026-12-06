import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** Carrega o .env da raiz do projeto (se existir). */
export function loadRootEnv(): void {
  const path = fileURLToPath(new URL("../../../.env", import.meta.url));
  if (existsSync(path)) process.loadEnvFile(path);
}
