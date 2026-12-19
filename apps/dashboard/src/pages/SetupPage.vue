<script setup lang="ts">
import { ref } from "vue";
import { useRouter } from "vue-router";
import { ApiError, setupAdmin } from "../api";
import { loadSession, signedIn } from "../session";

const router = useRouter();

const name = ref("");
const email = ref("");
const password = ref("");
const saving = ref(false);
const error = ref("");

async function submit() {
  error.value = "";
  saving.value = true;
  try {
    signedIn(
      await setupAdmin({ name: name.value, email: email.value, password: password.value }),
    );
    await router.replace("/");
  } catch (err) {
    if (err instanceof ApiError && err.status === 409) {
      // Alguém criou o admin primeiro (outra aba, outra pessoa): vai para o login.
      await loadSession();
      await router.replace({ name: "login" });
    } else if (err instanceof ApiError && err.status === 400) {
      error.value = "Confira o e-mail e use uma senha com pelo menos 8 caracteres.";
    } else if (err instanceof ApiError && err.status === 429) {
      error.value = "Muitas tentativas. Espere alguns minutos e tente de novo.";
    } else {
      error.value = "Não foi possível criar a conta. A API está no ar?";
    }
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <section class="auth-card">
    <h2>Boas-vindas!</h2>
    <p class="lead">
      Crie a conta de administrador. Depois, você convida o resto da equipe pelo painel.
    </p>

    <form @submit.prevent="submit">
      <label>
        Nome
        <input v-model="name" autocomplete="name" maxlength="100" required />
      </label>
      <label>
        E-mail
        <input v-model="email" type="email" autocomplete="email" required />
      </label>
      <label>
        Senha
        <input
          v-model="password"
          type="password"
          autocomplete="new-password"
          minlength="8"
          maxlength="200"
          required
        />
        <span class="hint">Pelo menos 8 caracteres.</span>
      </label>
      <p v-if="error" class="form-error">{{ error }}</p>
      <button class="primary-button" :disabled="saving">
        {{ saving ? "Criando..." : "Criar conta e entrar" }}
      </button>
    </form>
  </section>
</template>
