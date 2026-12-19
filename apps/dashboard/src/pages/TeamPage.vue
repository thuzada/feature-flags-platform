<script setup lang="ts">
import { onMounted, ref } from "vue";
import { createInvite, listUsers, type TeamMember } from "../api";
import { session } from "../session";

const members = ref<TeamMember[]>([]);
const loading = ref(true);
const loadError = ref("");

const inviteLink = ref("");
const inviteExpires = ref("");
const creating = ref(false);
const inviteError = ref("");
const copied = ref(false);

async function load() {
  loading.value = true;
  loadError.value = "";
  try {
    members.value = await listUsers();
  } catch {
    loadError.value = "Não foi possível carregar a equipe.";
  } finally {
    loading.value = false;
  }
}

async function newInvite() {
  inviteError.value = "";
  creating.value = true;
  copied.value = false;
  try {
    const invite = await createInvite();
    inviteLink.value = `${window.location.origin}/convite/${invite.token}`;
    inviteExpires.value = new Date(invite.expiresAt).toLocaleDateString("pt-BR");
  } catch {
    inviteError.value = "Não foi possível gerar o convite.";
  } finally {
    creating.value = false;
  }
}

async function copyLink() {
  try {
    await navigator.clipboard.writeText(inviteLink.value);
    copied.value = true;
  } catch {
    inviteError.value = "Não foi possível copiar. Clique no link para selecioná-lo e use Ctrl+C.";
  }
}

function joinedAt(member: TeamMember) {
  return new Date(member.createdAt).toLocaleDateString("pt-BR");
}

onMounted(load);
</script>

<template>
  <section>
    <h2>Equipe</h2>

    <div class="invite">
      <div>
        <h3>Convidar alguém</h3>
        <p class="hint">
          Gere um link e mande para a pessoa. Cada link vale para uma conta e vence em 7 dias.
        </p>
      </div>
      <button class="primary-button" :disabled="creating" @click="newInvite">
        {{ creating ? "Gerando..." : "Gerar link de convite" }}
      </button>
    </div>

    <div v-if="inviteLink" class="link-box">
      <code class="link">{{ inviteLink }}</code>
      <button type="button" class="copy" @click="copyLink">
        {{ copied ? "Copiado!" : "Copiar" }}
      </button>
      <span class="hint">Vale até {{ inviteExpires }}.</span>
    </div>
    <p v-if="inviteError" class="form-error">{{ inviteError }}</p>

    <p v-if="loading">Carregando...</p>
    <p v-else-if="loadError" class="form-error">{{ loadError }}</p>
    <ul v-else class="members">
      <li v-for="member in members" :key="member.id">
        <strong>{{ member.name }}</strong>
        <span v-if="member.id === session.user?.id" class="you">você</span>
        <span class="email">{{ member.email }}</span>
        <span class="since">desde {{ joinedAt(member) }}</span>
      </li>
    </ul>
  </section>
</template>

<style scoped>
h2 {
  margin: 0 0 16px;
  font-size: 18px;
}

h3 {
  margin: 0 0 4px;
  font-size: 15px;
}

.hint {
  margin: 0;
  font-size: 13px;
  color: #6b7385;
}

.invite {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 16px;
  border: 1px solid #e3e6ec;
  border-radius: 12px;
}

.link-box {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-top: 12px;
  padding: 12px 16px;
  background: #f7f8fa;
  border-radius: 8px;
}

.link {
  flex: 1;
  font-size: 13px;
  overflow-wrap: anywhere;
  user-select: all;
}

.copy {
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  padding: 6px 12px;
  border: 1px solid #d5d9e0;
  border-radius: 8px;
  background: white;
  color: #3b5bdb;
  cursor: pointer;
}

.members {
  list-style: none;
  margin: 24px 0 0;
  padding: 0;
  border: 1px solid #e3e6ec;
  border-radius: 12px;
}

.members li {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 16px;
}

.members li + li {
  border-top: 1px solid #e3e6ec;
}

.you {
  font-size: 12px;
  padding: 2px 8px;
  border-radius: 999px;
  background: #eef0f4;
  color: #6b7385;
}

.email {
  color: #6b7385;
  font-size: 14px;
}

.since {
  margin-left: auto;
  font-size: 13px;
  color: #6b7385;
}
</style>
