<script setup>
// Floating navigation bar at the bottom of the screen (Figma: Navigation/Étudiant
// and Navigation/Admin). Admins get a fourth tab. The tab of the current page
// is highlighted; App.vue hides the bar during a game.
import { computed } from 'vue'
import adminIcon from '@/assets/icons/admin.svg?raw'
import gamesIcon from '@/assets/icons/games.svg?raw'
import homeIcon from '@/assets/icons/home.svg?raw'
import profileIcon from '@/assets/icons/profile.svg?raw'

const props = defineProps({
  /** Hash of the current page, e.g. '#games' */
  currentHash: { type: String, required: true },
  /** Shows the Admin tab */
  isAdmin: { type: Boolean, default: false },
})

// `pages`: every page where the tab is shown as active
const allTabs = [
  { hash: '#home', label: 'Accueil', icon: homeIcon, pages: ['#home'] },
  { hash: '#games', label: 'Parties', icon: gamesIcon, pages: ['#games', '#new-game'] },
  { hash: '#profile', label: 'Profil', icon: profileIcon, pages: ['#profile', '#history'] },
  {
    hash: '#admin',
    label: 'Admin',
    icon: adminIcon,
    pages: ['#admin', '#admin-floors', '#admin-spots', '#admin-users'],
    adminOnly: true,
  },
]

const tabs = computed(() => allTabs.filter((tab) => !tab.adminOnly || props.isAdmin))
</script>

<template>
  <nav class="nav-bar" aria-label="Navigation principale">
    <a
      v-for="tab in tabs"
      :key="tab.hash"
      :href="tab.hash"
      class="nav-bar__tab"
      :class="{ 'nav-bar__tab--active': tab.pages.includes(currentHash) }"
      :aria-current="tab.pages.includes(currentHash) ? 'page' : undefined"
    >
      <!-- The SVG files use currentColor: the icon follows the text color -->
      <span class="nav-bar__icon" aria-hidden="true" v-html="tab.icon" />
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
