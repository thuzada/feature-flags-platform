<script setup lang="ts">
import { onMounted, ref } from "vue";
import {
  ApiError,
  createProject,
  listProjects,
  type ProjectSummary,
} from "../api";
import { slugify } from "../slug";

const projects = ref<ProjectSummary[]>([]);
const loading = ref(true);
const loadError = ref("");

const newName = ref("");
const newKey = ref("");
const keyEdited = ref(false);
const saving = ref(false);
const formError = ref("");

function onNameInput() {
  if (!keyEdited.value) {
    newKey.value = slugify(newName.value, 50);
  }
}

function onKeyInput() {
  keyEdited.value = newKey.value !== "";
}

async function load() {
  loading.value = true;
  loadError.value = "";
  try {
    projects.value = await listProjects();
  } catch {
    loadError.value = "Não foi possível carregar os projetos.";
  } finally {
    loading.value = false;
  }
}

async function submit() {
  formError.value = "";
  saving.value = true;
  try {
    await createProject({
      key: newKey.value.trim(),
      name: newName.value.trim(),
    });
    newName.value = "";
    newKey.value = "";
    keyEdited.value = false;
    await load();
  } catch (error) {
    formError.value = errorMessage(error);
  } finally {
    saving.value = false;
  }
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiError && error.status === 409) {
    return "Já existe um projeto com essa chave.";
  }
  if (error instanceof ApiError && error.status === 400) {
    return "Chave inválida: use letras minúsculas, números e hífen (mínimo 2 caracteres).";
  }
  return "Não foi possível criar o projeto. A API está no ar?";
}

onMounted(load);
</script>

<template>
  <section>
    <h2>Projetos</h2>

    <form class="new-project" @submit.prevent="submit">
      <input
        v-model="newName"
        placeholder="Nome (ex.: App Delivery)"
        maxlength="100"
        required
        @input="onNameInput"
      />
      <input
        v-model="newKey"
        placeholder="Chave (ex.: app-delivery)"
        maxlength="50"
        required
        @input="onKeyInput"
      />
      <button :disabled="saving">
        {{ saving ? "Criando..." : "Criar projeto" }}
      </button>
    </form>
    <p v-if="formError" class="error">{{ formError }}</p>

    <p v-if="loading">Carregando...</p>
    <p v-else-if="loadError" class="error">{{ loadError }}</p>
    <p v-else-if="projects.length === 0">
      Nenhum projeto ainda. Crie o primeiro acima.
    </p>
    <ul v-else class="projects">
      <li v-for="project in projects" :key="project.id">
        <RouterLink
          :to="{ name: 'project', params: { projectKey: project.key } }"
        >
          <strong>{{ project.name }}</strong>
        </RouterLink>
        <code>{{ project.key }}</code>
        <span class="count"
          >{{ project._count.flags }}
          {{ project._count.flags === 1 ? "flag" : "flags" }}</span
        >
      </li>
    </ul>
  </section>
</template>

<style scoped>
h2 {
  margin: 0 0 16px;
  font-size: 18px;
}

.new-project {
  display: flex;
  gap: 8px;
  margin-bottom: 8px;
}

.new-project input {
  flex: 1;
  font: inherit;
  padding: 8px 12px;
  border: 1px solid #d5d9e0;
  border-radius: 8px;
}

.new-project button {
  font: inherit;
  font-weight: 600;
  padding: 8px 16px;
  border: 0;
  border-radius: 8px;
  background: #3b5bdb;
  color: white;
  cursor: pointer;
}

.new-project button:disabled {
  opacity: 0.6;
  cursor: wait;
}

.error {
  color: #d1453b;
  font-size: 14px;
}

.projects {
  list-style: none;
  margin: 24px 0 0;
  padding: 0;
  border: 1px solid #e3e6ec;
  border-radius: 12px;
}

.projects li {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 16px;
}

.projects li + li {
  border-top: 1px solid #e3e6ec;
}

.projects code {
  color: #6b7385;
  font-size: 13px;
}

.count {
  margin-left: auto;
  font-size: 13px;
  color: #6b7385;
}
</style>
