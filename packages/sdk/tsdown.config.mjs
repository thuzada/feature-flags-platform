// Arquivo .mjs (e não .ts): o tsdown carrega sem precisar de um carregador de TypeScript.
import { defineConfig } from "tsdown";

// Compila o SDK para quem instala o pacote fora do monorepo.
export default defineConfig({
  entry: ["src/index.ts"],
  // ESM para projetos modernos e CommonJS para quem ainda usa require().
  format: ["esm", "cjs"],
  // Tipos (.d.ts), para autocompletar no editor de quem usa TypeScript.
  dts: true,
  // Node 18 é a primeira versão com fetch nativo.
  target: "node18",
  platform: "neutral",
  // O @ffp/core não é publicado: o código dele vai embutido no SDK.
  // Assim o pacote final não tem nenhuma dependência.
  deps: { alwaysBundle: ["@ffp/core"] },
  tsconfig: "tsconfig.build.json",
  clean: true,
});
