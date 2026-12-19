<script setup lang="ts">
import { ref, watch } from "vue";
import {
  ApiError,
  getProject,
  listFlags,
  updateFlagState,
  type Flag,
  type FlagState,
  type ProjectDetail,
} from "../api";
import CreateFlagForm from "../components/CreateFlagForm.vue";
import SdkKeys from "../components/SdkKeys.vue";

const props = defineProps<{ projectKey: string }>();

const project = ref<ProjectDetail | null>(null);
const flags = ref<Flag[]>([]);
const loading = ref(true);
const loadError = ref("");
const pending = ref(new Set<string>());
const actionError = ref("");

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
    document.title = `${projectData.name} · Feature Flags`;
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

async function reloadFlags() {
  try {
    flags.value = await listFlags(props.projectKey);
  } catch {
    actionError.value = "A flag foi criada, mas não foi possível recarregar a lista. Atualize a página.";
  }
}

function stateFor(flag: Flag, envKey: string): FlagState | undefined {
  return flag.states.find((state) => state.environment.key === envKey);
}

function describe(state: FlagState | undefined): string {
  if (state === undefined) return "—";
  return state.enabled ? "Ligada" : "Desligada";
}

type StateChanges = { enabled?: boolean; rolloutPercentage?: number | null };

async function save(flag: Flag, envKey: string, changes: StateChanges) {
  const state = stateFor(flag, envKey);
  const id = `${flag.key}:${envKey}`;
  if (state === undefined || pending.value.has(id)) return;

  const previous = {
    enabled: state.enabled,
    rolloutPercentage: state.rolloutPercentage,
  };
  Object.assign(state, changes);
  pending.value.add(id);
  actionError.value = "";

  try {
    await updateFlagState(props.projectKey, flag.key, envKey, changes);
  } catch {
    Object.assign(state, previous);
    actionError.value = `Não foi possível alterar "${flag.name}" em ${envKey}.`;
  } finally {
    pending.value.delete(id);
  }
}

function toggle(flag: Flag, envKey: string) {
  const state = stateFor(flag, envKey);
  if (state === undefined) return;
  return save(flag, envKey, { enabled: !state.enabled });
}

function changeRollout(flag: Flag, envKey: string, event: Event) {
  const state = stateFor(flag, envKey);
  if (state === undefined) return;

  const input = event.target as HTMLInputElement;
  const text = input.value.trim();

  if (text === "") {
    return save(flag, envKey, { rolloutPercentage: null });
  }

  const value = Number(text);
  if (!Number.isInteger(value) || value < 0 || value > 100) {
    actionError.value =
      "O percentual deve ser um número inteiro de 0 a 100 (vazio = todos).";
    input.value =
      state.rolloutPercentage === null ? "" : String(state.rolloutPercentage);
    return;
  }

  return save(flag, envKey, { rolloutPercentage: value });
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
      <CreateFlagForm :project-key="project.key" @created="reloadFlags" />

      <p v-if="actionError" class="error">{{ actionError }}</p>

      <p v-if="flags.length === 0">
        Este projeto ainda não tem flags. Crie a primeira acima.
      </p>
      <table v-else class="flags">
        <thead>
          <tr>
            <th>Flag</th>
            <th v-for="env in project.environments" :key="env.id">
              {{ env.name }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="flag in flags" :key="flag.id">
            <td>
              <strong>{{ flag.name }}</strong>
              <code>{{ flag.key }}</code>
              <p v-if="flag.description" class="description">
                {{ flag.description }}
              </p>
            </td>
            <td v-for="env in project.environments" :key="env.id">
              <div class="cell">
                <button
                  type="button"
                  class="pill"
                  :class="stateFor(flag, env.key)?.enabled ? 'on' : 'off'"
                  :disabled="
                    stateFor(flag, env.key) === undefined ||
                    pending.has(`${flag.key}:${env.key}`)
                  "
                  :title="
                    stateFor(flag, env.key)?.enabled
                      ? 'Clique para desligar'
                      : 'Clique para ligar'
                  "
                  @click="toggle(flag, env.key)"
                >
                  {{ describe(stateFor(flag, env.key)) }}
                </button>

                <label
                  class="rollout"
                  title="Percentual de usuários que recebem a flag (vazio = todos)"
                >
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="1"
                    placeholder="todos"
                    :value="stateFor(flag, env.key)?.rolloutPercentage ?? ''"
                    :disabled="
                      stateFor(flag, env.key) === undefined ||
                      pending.has(`${flag.key}:${env.key}`)
                    "
                    @change="changeRollout(flag, env.key, $event)"
                  />
                  %
                </label>
              </div>
            </td>
          </tr>
        </tbody>
      </table>

      <SdkKeys :environments="project.environments" />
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

.description {
  margin: 6px 0 0;
  max-width: 360px;
  font-size: 13px;
  color: #3d4455;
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

button.pill {
  border: 0;
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}

button.pill:hover:not(:disabled) {
  filter: brightness(0.95);
}

button.pill:disabled {
  opacity: 0.6;
  cursor: wait;
}

.cell {
  display: flex;
  align-items: center;
  gap: 12px;
}

.rollout {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 13px;
  color: #6b7385;
}

.rollout input {
  width: 64px;
  font: inherit;
  padding: 4px 6px;
  border: 1px solid #d5d9e0;
  border-radius: 6px;
}
</style>
