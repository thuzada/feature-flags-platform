<script setup lang="ts">
import { onBeforeUnmount, ref } from "vue";
import type { Environment } from "../api";

defineProps<{ environments: Environment[] }>();

// Endereço que o SDK deve usar: a API responde em /api neste mesmo site.
const baseUrl = `${window.location.origin}/api`;

const copied = ref<string | null>(null);
const copyError = ref("");
let timer: ReturnType<typeof setTimeout> | undefined;

async function copy(env: Environment) {
  copyError.value = "";
  try {
    await navigator.clipboard.writeText(env.sdkKey);
    copied.value = env.id;
    clearTimeout(timer);
    timer = setTimeout(() => {
      copied.value = null;
    }, 2000);
  } catch {
    copyError.value = "Não foi possível copiar. Clique na chave para selecioná-la e use Ctrl+C.";
  }
}

onBeforeUnmount(() => clearTimeout(timer));
</script>

<template>
  <section class="sdk-keys">
    <h3>Chaves de SDK</h3>
    <p class="hint">
      Use a chave do ambiente ao criar o <code>FlagsClient</code> no seu app.
    </p>
    <ul>
      <li v-for="env in environments" :key="env.id">
        <span class="env">{{ env.name }}</span>
        <code class="key">{{ env.sdkKey }}</code>
        <button type="button" @click="copy(env)">
          {{ copied === env.id ? "Copiado!" : "Copiar" }}
        </button>
      </li>
    </ul>
    <p v-if="copyError" class="error">{{ copyError }}</p>

    <pre class="snippet"><code>import { FlagsClient } from "@ffp/sdk";

const flags = new FlagsClient({
  sdkKey: "CHAVE_DO_AMBIENTE",
  baseUrl: "{{ baseUrl }}",
  streaming: true,
});
await flags.start();

if (flags.isEnabled("minha-flag", false, { userId: usuario.id })) {
  // ...
}</code></pre>
  </section>
</template>

<style scoped>
.sdk-keys {
  margin-top: 32px;
}

h3 {
  margin: 0 0 4px;
  font-size: 16px;
}

.hint {
  margin: 0 0 12px;
  font-size: 14px;
  color: #6b7385;
}

ul {
  list-style: none;
  margin: 0;
  padding: 0;
  border: 1px solid #e3e6ec;
  border-radius: 12px;
}

li {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
}

li + li {
  border-top: 1px solid #e3e6ec;
}

.env {
  width: 110px;
  font-weight: 600;
  font-size: 14px;
}

.key {
  flex: 1;
  font-size: 13px;
  color: #3d4455;
  overflow-wrap: anywhere;
  user-select: all;
}

button {
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  min-width: 84px;
  padding: 6px 12px;
  border: 1px solid #d5d9e0;
  border-radius: 8px;
  background: white;
  color: #3b5bdb;
  cursor: pointer;
}

button:hover {
  background: #f3f5ff;
}

.snippet {
  margin: 12px 0 0;
  padding: 14px 16px;
  background: #1f2533;
  color: #e3e6ec;
  border-radius: 12px;
  font-size: 13px;
  line-height: 1.5;
  overflow-x: auto;
}

.error {
  color: #d1453b;
  font-size: 14px;
}
</style>
