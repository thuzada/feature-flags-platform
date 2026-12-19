<script setup lang="ts">
import { onMounted, ref } from "vue";

const status = ref<"carregando" | "online" | "offline">("carregando");

onMounted(async () => {
  try {
    const res = await fetch("/api/health");
    status.value = res.ok ? "online" : "offline";
  } catch {
    status.value = "offline";
  }
});
</script>

<template>
  <header class="topbar">
    <h1><RouterLink to="/">Feature Flags</RouterLink></h1>
    <span class="status" :class="status">API {{ status }}</span>
  </header>

  <main>
    <p v-if="status === 'carregando'">Conectando à API...</p>
    <RouterView v-else-if="status === 'online'" />
    <p v-else>Não consegui falar com a API. Ela está rodando em localhost:3000?</p>
  </main>
</template>

<style scoped>
.topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 24px;
  border-bottom: 1px solid #e3e6ec;
  font-family: system-ui, sans-serif;
}

.topbar h1 {
  margin: 0;
  font-size: 20px;
}

.topbar h1 a {
  color: inherit;
  text-decoration: none;
}
.status {
  font-size: 13px;
  padding: 4px 10px;
  border-radius: 999px;
}

.status.online {
  background: #e3f6ed;
  color: #0f7a4f;
}

.status.offline {
  background: #fdecea;
  color: #d1453b;
}

.status.carregando {
  background: #eef0f4;
  color: #6b7385;
}

main {
  padding: 24px;
  font-family: system-ui, sans-serif;
}
</style>