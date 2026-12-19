<script setup lang="ts">
import { ref } from "vue";
import { ApiError, createFlag } from "../api";
import { slugify } from "../slug";

const props = defineProps<{ projectKey: string }>();
const emit = defineEmits<{ created: [] }>();

const name = ref("");
const key = ref("");
const description = ref("");
const keyEdited = ref(false);
const saving = ref(false);
const error = ref("");

function onNameInput() {
  if (!keyEdited.value) {
    key.value = slugify(name.value, 80);
  }
}

function onKeyInput() {
  keyEdited.value = key.value !== "";
}

async function submit() {
  error.value = "";
  saving.value = true;
  try {
    const text = description.value.trim();
    await createFlag(props.projectKey, {
      key: key.value.trim(),
      name: name.value.trim(),
      description: text === "" ? undefined : text,
    });
    name.value = "";
    key.value = "";
    description.value = "";
    keyEdited.value = false;
    emit("created");
  } catch (err) {
    error.value = errorMessage(err);
  } finally {
    saving.value = false;
  }
}

function errorMessage(err: unknown): string {
  if (err instanceof ApiError && err.status === 409) {
    return "Já existe uma flag com essa chave neste projeto.";
  }
  if (err instanceof ApiError && err.status === 400) {
    return "Chave inválida: use letras minúsculas, números e hífen (mínimo 2 caracteres).";
  }
  return "Não foi possível criar a flag. A API está no ar?";
}
</script>

<template>
  <form class="new-flag" @submit.prevent="submit">
    <div class="row">
      <input
        v-model="name"
        placeholder="Nome (ex.: Novo checkout)"
        maxlength="100"
        required
        @input="onNameInput"
      />
      <input
        v-model="key"
        placeholder="Chave (ex.: novo-checkout)"
        maxlength="80"
        required
        @input="onKeyInput"
      />
      <button :disabled="saving">
        {{ saving ? "Criando..." : "Criar flag" }}
      </button>
    </div>
    <input
      v-model="description"
      class="description"
      placeholder="Descrição (opcional)"
      maxlength="500"
    />
    <p v-if="error" class="error">{{ error }}</p>
  </form>
</template>

<style scoped>
.new-flag {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 24px;
}

.row {
  display: flex;
  gap: 8px;
}

input {
  flex: 1;
  font: inherit;
  padding: 8px 12px;
  border: 1px solid #d5d9e0;
  border-radius: 8px;
}

button {
  font: inherit;
  font-weight: 600;
  padding: 8px 16px;
  border: 0;
  border-radius: 8px;
  background: #3b5bdb;
  color: white;
  cursor: pointer;
}

button:disabled {
  opacity: 0.6;
  cursor: wait;
}

.error {
  margin: 0;
  color: #d1453b;
  font-size: 14px;
}
</style>
