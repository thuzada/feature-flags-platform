import { createApp } from "vue";
import App from "./App.vue";
import { setUnauthorizedHandler } from "./api";
import { router } from "./router";
import { signedOut } from "./session";
import "./forms.css";

// Se a API responder 401 no meio do uso (sessão vencida), volta para o login
// e, depois de entrar, para a página onde a pessoa estava.
setUnauthorizedHandler(() => {
  signedOut();
  const current = router.currentRoute.value;
  if (!current.meta.guest) {
    void router.push({ name: "login", query: { redirect: current.fullPath } });
  }
});

createApp(App).use(router).mount("#app");
