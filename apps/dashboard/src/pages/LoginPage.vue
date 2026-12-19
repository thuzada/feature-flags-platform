<script setup lang="ts">
import { ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { ApiError, login } from "../api";
import { signedIn } from "../session";

const route = useRoute();
const router = useRouter();

const email = ref("");
const password = ref("");
const saving = ref(false);
const error = ref("");

async function submit() {
  error.value = "";
  saving.value = true;
  try {
    signedIn(await login({ email: email.value, password: password.value }));
    // Só aceita voltar para caminhos internos do painel ("/algo", nunca "//site.com").
    const redirect = route.query.redirect;
    const target =
      typeof redirect === "string" && redirect.startsWith("/") && !redirect.startsWith("//")
        ? redirect
        : "/";
    await router.replace(target);
  } catch (err) {
    password.value = "";
    if (err instanceof ApiError && err.status === 401) {
      error.value = "E-mail ou senha incorretos.";
    } else if (err instanceof ApiError && err.status === 429) {
      error.value = "Muitas tentativas. Espere alguns minutos e tente de novo.";
    } else {
      error.value = "Não foi possível entrar. A API está no ar?";
    }
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <section class="auth-card">
    <h2>Entrar</h2>
    <p class="lead">Use o e-mail e a senha da sua conta.</p>

    <form @submit.prevent="submit">
      <label>
        E-mail
        <input v-model="email" type="email" autocomplete="email" required />
      </label>
      <label>
        Senha
        <input v-model="password" type="password" autocomplete="current-password" required />
      </label>
      <p v-if="error" class="form-error">{{ error }}</p>
      <button class="primary-button" :disabled="saving">
        {{ saving ? "Entrando..." : "Entrar" }}
      </button>
    </form>
  </section>
</template>
