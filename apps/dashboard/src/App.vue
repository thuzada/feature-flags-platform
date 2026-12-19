<script setup lang="ts">
import { onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import { logout } from "./api";
import { session, signedOut } from "./session";

const router = useRouter();

const status = ref<"carregando" | "online" | "offline">("carregando");

onMounted(async () => {
  try {
    const res = await fetch("/api/health");
    status.value = res.ok ? "online" : "offline";
  } catch {
    status.value = "offline";
  }
});

async function signOut() {
  try {
    await logout();
  } finally {
    signedOut();
    await router.replace({ name: "login" });
  }
}
</script>

<template>
  <header class="topbar">
    <div class="brand">
      <h1><RouterLink to="/">Feature Flags</RouterLink></h1>
      <nav v-if="session.user">
        <RouterLink to="/">Projetos</RouterLink>
        <RouterLink to="/equipe">Equipe</RouterLink>
      </nav>
    </div>
    <div class="right">
      <span class="status" :class="status">API {{ status }}</span>
      <template v-if="session.user">
        <span class="user">{{ session.user.name }}</span>
        <button type="button" class="sign-out" @click="signOut">Sair</button>
      </template>
    </div>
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

.brand,
.right {
  display: flex;
  align-items: center;
  gap: 24px;
}

.right {
  gap: 12px;
}

nav {
  display: flex;
  gap: 16px;
  font-size: 14px;
}

nav a {
  color: #6b7385;
  text-decoration: none;
}

nav a.router-link-exact-active {
  color: #1f2533;
  font-weight: 600;
}

.user {
  font-size: 14px;
  font-weight: 600;
}

.sign-out {
  font: inherit;
  font-size: 13px;
  padding: 4px 10px;
  border: 1px solid #d5d9e0;
  border-radius: 8px;
  background: white;
  cursor: pointer;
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