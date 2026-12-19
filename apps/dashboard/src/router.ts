import { createRouter, createWebHistory } from "vue-router";
import ProjectsPage from "./pages/ProjectsPage.vue";
import ProjectPage from "./pages/ProjectPage.vue";
import NotFoundPage from "./pages/NotFoundPage.vue";

declare module "vue-router" {
  interface RouteMeta {
    title?: string;
  }
}

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: "/", name: "projects", component: ProjectsPage, meta: { title: "Projetos" } },
    { path: "/projects/:projectKey", name: "project", component: ProjectPage, props: true },
    { path: "/:pathMatch(.*)*", name: "not-found", component: NotFoundPage, meta: { title: "Página não encontrada" } },
  ],
});

// A página do projeto troca o título sozinha quando sabe o nome do projeto.
router.afterEach((to) => {
  document.title = to.meta.title ? `${to.meta.title} · Feature Flags` : "Feature Flags";
});
