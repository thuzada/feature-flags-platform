<script setup lang="ts">
defineProps<{ projectKey: string }>();
</script>

<template>
  <section>
    <RouterLink to="/">← Projetos</RouterLink>
    <h2>{{ projectKey }}</h2>
    <p>As flags vão aparecer aqui na 8c.2.</p>
  </section>
</template>