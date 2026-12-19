import { createRouter, createWebHistory } from "vue-router";
import ProjectsPage from "./pages/ProjectsPage.vue";
import ProjectPage from "./pages/ProjectPage.vue";

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: "/", name: "projects", component: ProjectsPage },
    { path: "/projects/:projectKey", name: "project", component: ProjectPage, props: true },
  ],
});