/**
 * Linha de comando do worker.
 *
 *   npm run match -- [--platform instagram] [--date 2026-12-05] [--manual] [--no-render]
 *       cria (ou retoma) a partida do dia, congela os participantes, calcula o resultado,
 *       grava no banco e gera o vídeo
 *   npm run render -- <match_id>
 *       gera (ou refaz) o vídeo de uma partida já calculada
 *   npm run demo -- [--n 300] [--seed 42] [--out demo.mp4] [--fps 30] [--theme natal|anonovo]
 *       vídeo de teste com participantes fictícios, sem banco
 */
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { outcomeFingerprint, prepareRoster, simulateMatch } from "@follower-arena/game-engine";
import { fakePeople, generateSeed, isPlatformId, parseTheme } from "@follower-arena/shared";
import { loadRootEnv, VIDEO_OVERHEAD_SECONDS } from "./config";
import { renderMatchVideo } from "./render/renderer";

loadRootEnv();

const [command, ...rest] = process.argv.slice(2);

const progress = ({ seconds }: { seconds: number }) => process.stdout.write(`\r  gravando… ${seconds.toFixed(0)}s de vídeo   `);

async function demo() {
  const { values } = parseArgs({
    args: rest,
    options: {
      n: { type: "string", default: "300" },
      seed: { type: "string" },
      out: { type: "string", default: "demo.mp4" },
      fps: { type: "string", default: "30" },
      video: { type: "string", default: "60" },
      "no-sound": { type: "boolean", default: false },
      theme: { type: "string", default: "default" },
    },
  });
  const n = Number(values.n);
  const seed = values.seed ? Number(values.seed) : generateSeed();
  const battleSeconds = Math.max(15, Number(values.video) - VIDEO_OVERHEAD_SECONDS);
  const participants = prepareRoster(
    fakePeople(n, seed).map((p) => ({ id: p.platform_user_id, username: p.username })),
    seed,
  );
  const config = { seed, speed: 1, obstacleCount: 6, battleSeconds };
  const expected = simulateMatch(participants, config);
  const outFile = resolve(process.env.INIT_CWD ?? process.cwd(), values.out!);

  console.log(`Gerando vídeo de teste: ${n} participantes, seed ${seed} → ${outFile}`);
  const started = Date.now();
  const result = await renderMatchVideo({
    match: {
      participants,
      ...config,
      labelThreshold: 250,
      sound: !values["no-sound"],
      volume: 0.7,
      platformLabel: "Instagram",
      handle: "seu_perfil",
      keyword: "ARENA",
      introText: "HOJE: {participantes} SEGUIDORES NA ARENA!",
      championText: "PARABÉNS AO CAMPEÃO!",
      outroText: "Quer participar da próxima batalha? Comente {palavra} no nosso último post!",
      theme: parseTheme({ natal: "christmas", anonovo: "newyear" }[values.theme ?? ""] ?? values.theme),
    },
    outFile,
    fps: Number(values.fps),
    onProgress: progress,
  });
  process.stdout.write("\n");
  const same = result.fingerprint === outcomeFingerprint(expected);
  console.log(
    `✔ ${(result.durationMs / 1000).toFixed(1)}s de vídeo, ${(result.bytes / 1e6).toFixed(1)} MB, ` +
      `gerado em ${((Date.now() - started) / 1000).toFixed(0)}s`,
  );
  console.log(`  pódio: ${result.outcome.podium.join(", ")}`);
  console.log(`  resultado igual ao do servidor: ${same ? "sim" : "NÃO"}`);
  if (!same) process.exitCode = 1;
}

async function match() {
  const { values } = parseArgs({
    args: rest,
    options: {
      platform: { type: "string", default: "instagram" },
      date: { type: "string" },
      manual: { type: "boolean", default: false },
      "no-render": { type: "boolean", default: false },
    },
  });
  if (!isPlatformId(values.platform!)) throw new Error(`Rede desconhecida: ${values.platform}`);
  const { runMatch } = await import("./pipeline");
  await runMatch({ platform: values.platform }, {
    date: values.date,
    kind: values.manual ? "manual" : "daily",
    render: !values["no-render"],
    onProgress: progress,
  });
}

async function render() {
  const matchId = rest[0];
  if (!matchId) throw new Error("Informe o id da partida: npm run render -- <match_id>");
  const { renderMatch } = await import("./pipeline");
  // Pedido manual: libera novas tentativas mesmo se o limite automático já foi atingido
  await renderMatch(matchId, { onProgress: progress, resetAttempts: true });
}

const commands: Record<string, () => Promise<void>> = { demo, match, render };
const fn = command ? commands[command] : undefined;
if (!fn) {
  console.error("Comandos: match | render <match_id> | demo");
  process.exit(1);
}
try {
  await fn();
} catch (err) {
  process.stdout.write("\n");
  console.error(`✖ ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
