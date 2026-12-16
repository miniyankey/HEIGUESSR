<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import NavBar from '@/components/NavBar.vue'
import { useHashRoute } from '@/composable/useHashRoute.js'
import { goTo } from '@/utils/navigation.js'
import { isAdmin, isLoggedIn, loadUser, logout, session } from '@/store/useSession.js'
import { routes } from '@/store/useRoutes.js'

const { currentComponent, currentRoute } = useHashRoute(routes)

// Wait for the profile (and its role) before showing a page
const ready = ref(false)

/** Page to go to when the current one is not allowed, or null. */
const redirect = computed(() => {
  const { access } = currentRoute.value
  if (access === 'guest' && isLoggedIn.value) return '#home'
  if (access !== 'guest' && !isLoggedIn.value) return '#login'
  if (access === 'admin' && !isAdmin.value) return '#home'
  return null
})

// Hidden when logged out and during a game (routes with hideNav)
const showNav = computed(
  () => ready.value && !redirect.value && isLoggedIn.value && !currentRoute.value.hideNav,
)

watch([redirect, ready], () => {
  if (ready.value && redirect.value) {
    goTo(redirect.value)
  }
})

onMounted(async () => {
  if (session.token) {
    try {
      await loadUser()
    } catch {
      // 401: the session store already logged out; other errors: show the login page
      logout()
    }
  }
  ready.value = true
})
</script>

<template>
  <main v-if="ready && !redirect" :class="{ 'with-nav': showNav }">
    <component :is="currentComponent" :key="currentRoute.hash" />
  </main>
  <NavBar v-if="showNav" :current-hash="currentRoute.hash" :is-admin="isAdmin" />
</template>

<style>
main {
  max-width: 1000px;
  margin: 0 auto;
  padding: var(--space-16);
}
/* Keeps the end of the page visible above the floating navigation bar */
main.with-nav {
  padding-bottom: calc(var(--nav-height) + var(--space-24) * 2);
}
form {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  max-width: 400px;
}
label {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}
.actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 1rem;
  margin: 1rem 0;
}
.error {
  color: var(--color-primaire);
}
table {
  border-collapse: collapse;
}
th,
td {
  padding: 0.25rem 0.5rem;
  border: 1px solid #ccc;
  text-align: left;
}
</style>
