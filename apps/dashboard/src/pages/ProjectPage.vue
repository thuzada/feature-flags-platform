<script setup lang="ts">
import { ref, watch } from "vue";
import {
  ApiError,
  getProject,
  listFlags,
  type Flag,
  type FlagState,
  type ProjectDetail,
} from "../api";

const props = defineProps<{ projectKey: string }>();

const project = ref<ProjectDetail | null>(null);
const flags = ref<Flag[]>([]);
const loading = ref(true);
const loadError = ref("");

async function load() {
  loading.value = true;
  loadError.value = "";
  try {
    const [projectData, flagsData] = await Promise.all([
      getProject(props.projectKey),
      listFlags(props.projectKey),
    ]);
    project.value = projectData;
    flags.value = flagsData;
  } catch (error) {
    project.value = null;
    loadError.value =
      error instanceof ApiError && error.status === 404
        ? "Projeto não encontrado."
        : "Não foi possível carregar o projeto.";
  } finally {
    loading.value = false;
  }
}

function stateFor(flag: Flag, envKey: string): FlagState | undefined {
  return flag.states.find((state) => state.environment.key === envKey);
}

function describe(state: FlagState | undefined): string {
  if (state === undefined) return "—";
  if (!state.enabled) return "Desligada";
  return state.rolloutPercentage === null
    ? "Ligada"
    : `Ligada · ${state.rolloutPercentage}%`;
}

watch(() => props.projectKey, load, { immediate: true });
</script>

<template>
  <section>
    <RouterLink to="/" class="back">← Projetos</RouterLink>

    <p v-if="loading">Carregando...</p>
    <p v-else-if="loadError" class="error">{{ loadError }}</p>
    <template v-else-if="project">
      <h2>
        {{ project.name }} <code>{{ project.key }}</code>
      </h2>

      <p v-if="flags.length === 0">Este projeto ainda não tem flags.</p>
      <table v-else class="flags">
        <thead>
          <tr>
            <th>Flag</th>
            <th v-for="env in project.environments" :key="env.id">{{ env.name }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="flag in flags" :key="flag.id">
            <td>
              <strong>{{ flag.name }}</strong>
              <code>{{ flag.key }}</code>
            </td>
            <td v-for="env in project.environments" :key="env.id">
              <span class="pill" :class="stateFor(flag, env.key)?.enabled ? 'on' : 'off'">
                {{ describe(stateFor(flag, env.key)) }}
              </span>
            </td>
          </tr>
        </tbody>
      </table>
    </template>
  </section>
</template>

<style scoped>
.back {
  display: inline-block;
  margin-bottom: 16px;
  color: #3b5bdb;
  text-decoration: none;
  font-size: 14px;
}

h2 {
  margin: 0 0 16px;
  font-size: 18px;
}

h2 code,
td code {
  color: #6b7385;
  font-size: 13px;
  font-weight: normal;
}

td code {
  display: block;
  margin-top: 2px;
}

.error {
  color: #d1453b;
  font-size: 14px;
}

.flags {
  width: 100%;
  border-collapse: collapse;
  border: 1px solid #e3e6ec;
}

.flags th,
.flags td {
  padding: 12px 16px;
  text-align: left;
  border-bottom: 1px solid #e3e6ec;
}

.flags th {
  font-size: 13px;
  color: #6b7385;
  font-weight: 600;
  background: #f7f8fa;
}

.pill {
  font-size: 13px;
  padding: 4px 10px;
  border-radius: 999px;
}

.pill.on {
  background: #e3f6ed;
  color: #0f7a4f;
}

.pill.off {
  background: #eef0f4;
  color: #6b7385;
}
</style>