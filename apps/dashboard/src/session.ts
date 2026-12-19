import { reactive } from "vue";
import { getSession, type User } from "./api";

// Quem está logado, compartilhado entre o cabeçalho, as páginas e o router.
export const session = reactive({
  loaded: false,
  user: null as User | null,
  setupRequired: false,
});

export async function loadSession() {
  const info = await getSession();
  session.user = info.user;
  session.setupRequired = info.setupRequired;
  session.loaded = true;
}

export function signedIn(user: User) {
  session.user = user;
  session.setupRequired = false;
  session.loaded = true;
}

export function signedOut() {
  session.user = null;
}
