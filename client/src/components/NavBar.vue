<script setup>
// Floating navigation bar at the bottom of the screen (Figma: Navigation/Étudiant
// and Navigation/Admin). Its tabs come from the routes (store/useRoutes.js):
// every route with a navIcon is a tab, admin tabs only for admins. App.vue
// hides the bar during a game.
import { computed } from 'vue'
import { routes } from '@/store/useRoutes.js'

const props = defineProps({
  /** Route of the current page */
  currentRoute: { type: Object, required: true },
  /** Shows the admin tabs */
  isAdmin: { type: Boolean, default: false },
})

const tabs = computed(() =>
  routes.filter((route) => route.navIcon && (route.access !== 'admin' || props.isAdmin)),
)

// A sub-page highlights its parent tab (route.tab), a tab highlights itself
const activeHash = computed(() => props.currentRoute.tab ?? props.currentRoute.hash)
</script>

<template>
  <nav class="nav-bar" aria-label="Navigation principale">
    <a
      v-for="tab in tabs"
      :key="tab.hash"
      :href="tab.hash"
      class="nav-bar__tab"
      :class="{ 'nav-bar__tab--active': tab.hash === activeHash }"
      :aria-current="tab.hash === activeHash ? 'page' : undefined"
    >
      <!-- The SVG files use currentColor: the icon follows the text color -->
      <span class="nav-bar__icon" aria-hidden="true" v-html="tab.navIcon" />
      <span class="sr-only">{{ tab.label }}</span>
    </a>
  </nav>
</template>

<style scoped>
.nav-bar {
  position: fixed;
  bottom: var(--space-24);
  left: 50%;
  transform: translateX(-50%);
  z-index: 10;
  display: flex;
  align-items: center;
  gap: var(--space-8);
  padding: var(--space-8);
  background: var(--color-noir);
  border-radius: var(--radius-full);
}

.nav-bar__tab {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 48px;
  height: 48px;
  border-radius: var(--radius-full);
  color: var(--color-blanc);
}

.nav-bar__tab--active {
  background: var(--color-blanc);
  color: var(--color-noir);
}

.nav-bar__tab:focus-visible {
  outline: var(--border-width) solid var(--color-primaire);
  outline-offset: 2px;
}

.nav-bar__icon {
  display: flex;
  width: 24px;
  height: 24px;
}
</style>
