<script setup lang="ts">
import { onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import { ApiError, checkInvite, registerWithInvite } from "../api";
import { signedIn } from "../session";

const props = defineProps<{ token: string }>();
const router = useRouter();

const status = ref<"checking" | "valid" | "invalid">("checking");
const name = ref("");
const email = ref("");
const password = ref("");
const saving = ref(false);
const error = ref("");

onMounted(async () => {
  try {
    status.value = (await checkInvite(props.token)) ? "valid" : "invalid";
  } catch {
    status.value = "invalid";
  }
});

async function submit() {
  error.value = "";
  saving.value = true;
  try {
    signedIn(
      await registerWithInvite({
        token: props.token,
        name: name.value,
        email: email.value,
        password: password.value,
      }),
    );
    await router.replace("/");
  } catch (err) {
    if (err instanceof ApiError && err.status === 410) {
      status.value = "invalid";
    } else if (err instanceof ApiError && err.status === 409) {
      error.value = "Já existe uma conta com esse e-mail. Tente entrar pelo login.";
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
    <p v-if="status === 'checking'">Conferindo o convite...</p>

    <template v-else-if="status === 'invalid'">
      <h2>Convite inválido</h2>
      <p class="lead">
        Este link já foi usado ou venceu (os convites valem 7 dias). Peça um novo link
        para quem te convidou.
      </p>
      <RouterLink to="/login">Já tenho conta</RouterLink>
    </template>

    <template v-else>
      <h2>Você foi convidado!</h2>
      <p class="lead">Crie sua conta para entrar no painel de feature flags.</p>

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
    </template>
  </section>
</template>
