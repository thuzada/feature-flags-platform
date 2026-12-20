// Testa o SDK do jeito que um projeto de fora vai usar: gera o .tgz, instala
// com npm numa pasta vazia (fora do monorepo) e roda três consumidores:
// um com import (ESM), um com require (CommonJS) e um em TypeScript.
//
// Uso: pnpm --filter @ffp/sdk test:package

import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const sdkDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repoDir = resolve(sdkDir, "../..");
const work = mkdtempSync(join(tmpdir(), "ffp-sdk-pack-"));
const isWindows = process.platform === "win32";

function run(command, args, cwd) {
  execFileSync(command, args, { cwd, stdio: "inherit", shell: isWindows });
}

try {
  // 1. Compila e empacota, exatamente como seria publicado.
  run("pnpm", ["build"], sdkDir);
  run("pnpm", ["pack", "--pack-destination", work], sdkDir);
  const tarball = join(work, readdirSync(work).find((f) => f.endsWith(".tgz")));

  // 2. Um projeto vazio que instala o pacote com npm, sem nada do monorepo.
  const app = join(work, "app");
  mkdirSync(app);
  writeFileSync(join(app, "package.json"), JSON.stringify({ name: "app", private: true }));
  run("npm", ["install", "--no-audit", "--no-fund", "--loglevel=error", tarball], app);

  // 3. Uma API de mentira: responde as flags e manda uma mudança pelo stream.
  const server = await startFakeApi();
  const baseUrl = `http://localhost:${server.address().port}`;

  try {
    writeFileSync(join(app, "esm.mjs"), consumer("import"));
    writeFileSync(join(app, "cjs.cjs"), consumer("require"));
    await runNode(app, "esm.mjs", baseUrl);
    await runNode(app, "cjs.cjs", baseUrl);
  } finally {
    server.closeAllConnections();
    server.close();
  }

  // 4. Os tipos funcionam para quem usa TypeScript (com a resolução do Node).
  writeFileSync(
    join(app, "types.ts"),
    `import { FlagsClient, type FlagsClientOptions, type EvaluationContext } from "@ffp/sdk";
const options: FlagsClientOptions = { sdkKey: "k", baseUrl: "http://x", streaming: true };
const context: EvaluationContext = { userId: "u1" };
const enabled: boolean = new FlagsClient(options).isEnabled("flag", false, context);
// @ts-expect-error: sdkKey é obrigatória
new FlagsClient({ baseUrl: "http://x" });
export { enabled };
`,
  );
  writeFileSync(
    join(app, "tsconfig.json"),
    JSON.stringify({
      compilerOptions: { module: "nodenext", moduleResolution: "nodenext", strict: true, noEmit: true },
      files: ["types.ts"],
    }),
  );
  run(join(repoDir, "node_modules", ".bin", "tsc"), ["-p", "tsconfig.json"], app);

  console.log("\n✔ O pacote instala e funciona fora do monorepo (ESM, CommonJS e tipos).");
} finally {
  rmSync(work, { recursive: true, force: true });
}

// O mesmo teste nos dois formatos: lê as flags, depois recebe a mudança pelo stream.
function consumer(kind) {
  const load =
    kind === "import"
      ? `import { FlagsClient } from "@ffp/sdk";`
      : `const { FlagsClient } = require("@ffp/sdk");`;
  return `${load}
const fail = (msg) => { console.error("✘ [${kind}] " + msg); process.exit(1); };
const flags = new FlagsClient({
  sdkKey: "ffp_sdk_teste",
  baseUrl: process.env.BASE_URL,
  streaming: true,
  onError: (e) => fail("erro do SDK: " + e),
});
(async () => {
  await flags.start();
  if (flags.isEnabled("nova-home", false) !== false) fail("a flag devia começar desligada");
  if (flags.isEnabled("nao-existe", true) !== true) fail("flag desconhecida devia usar o padrão");
  const started = Date.now();
  while (!flags.isEnabled("nova-home", false)) {
    if (Date.now() - started > 5000) fail("a mudança não chegou pelo stream");
    await new Promise((r) => setTimeout(r, 20));
  }
  flags.close();
  console.log("✔ [${kind}] leu as flags e recebeu a mudança pelo stream em " + (Date.now() - started) + " ms");
})();
`;
}

function runNode(cwd, file, baseUrl) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(process.execPath, [file], {
      cwd,
      stdio: "inherit",
      env: { ...process.env, BASE_URL: baseUrl },
    });
    const timer = setTimeout(() => child.kill(), 15_000);
    child.on("exit", (code) => {
      clearTimeout(timer);
      code === 0 ? resolvePromise() : reject(new Error(`${file} terminou com código ${code}`));
    });
  });
}

function startFakeApi() {
  const off = { flags: { "nova-home": { key: "nova-home", enabled: false } } };
  const on = { flags: { "nova-home": { key: "nova-home", enabled: true } } };

  const server = createServer((req, res) => {
    if (req.headers.authorization !== "Bearer ffp_sdk_teste") {
      res.writeHead(401).end();
      return;
    }
    if (req.url === "/sdk/flags") {
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(off));
      return;
    }
    if (req.url === "/sdk/stream") {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(`event: flags\ndata: ${JSON.stringify(off)}\n\n`);
      // Como se alguém ligasse a flag no painel logo depois.
      setTimeout(() => res.write(`event: flags\ndata: ${JSON.stringify(on)}\n\n`), 200);
      return;
    }
    res.writeHead(404).end();
  });
  return new Promise((r) => server.listen(0, () => r(server)));
}
