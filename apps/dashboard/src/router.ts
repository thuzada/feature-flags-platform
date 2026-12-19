import { createRouter, createWebHistory } from "vue-router";
import ProjectsPage from "./pages/ProjectsPage.vue";
import ProjectPage from "./pages/ProjectPage.vue";
import NotFoundPage from "./pages/NotFoundPage.vue";
import LoginPage from "./pages/LoginPage.vue";
import SetupPage from "./pages/SetupPage.vue";
import InvitePage from "./pages/InvitePage.vue";
import TeamPage from "./pages/TeamPage.vue";
import { loadSession, session } from "./session";

declare module "vue-router" {
  interface RouteMeta {
    title?: string;
    // Página para quem ainda não entrou (login, primeiro acesso, convite).
    guest?: boolean;
  }
}

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: "/", name: "projects", component: ProjectsPage, meta: { title: "Projetos" } },
    { path: "/projects/:projectKey", name: "project", component: ProjectPage, props: true },
    { path: "/equipe", name: "team", component: TeamPage, meta: { title: "Equipe" } },
    { path: "/login", name: "login", component: LoginPage, meta: { title: "Entrar", guest: true } },
    {
      path: "/primeiro-acesso",
      name: "setup",
      component: SetupPage,
      meta: { title: "Primeiro acesso", guest: true },
    },
    {
      path: "/convite/:token",
      name: "invite",
      component: InvitePage,
      props: true,
      meta: { title: "Convite", guest: true },
    },
    { path: "/:pathMatch(.*)*", name: "not-found", component: NotFoundPage, meta: { title: "Página não encontrada" } },
  ],
});

router.beforeEach(async (to) => {
  if (!session.loaded) {
    try {
      await loadSession();
    } catch {
      // API fora do ar: o App.vue já mostra o aviso.
      return true;
    }
  }

  // Banco vazio: a única página possível é a de criar o primeiro admin.
  if (session.setupRequired) {
    return to.name === "setup" ? true : { name: "setup" };
  }
  if (to.name === "setup") {
    return { name: session.user ? "projects" : "login" };
  }
  if (session.user === null && !to.meta.guest) {
    return { name: "login", query: to.fullPath === "/" ? {} : { redirect: to.fullPath } };
  }
  if (session.user !== null && to.meta.guest) {
    return { name: "projects" };
  }
  return true;
});

// A página do projeto troca o título sozinha quando sabe o nome do projeto.
router.afterEach((to) => {
  document.title = to.meta.title ? `${to.meta.title} · Feature Flags` : "Feature Flags";
});
