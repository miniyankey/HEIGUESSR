// Pages of the client, used by useHashRoute. The first one is the default page.
// access: 'guest' (logged out only), 'user' (logged in) or 'admin'.
// The API stays the judge of permissions: hiding a page is only for the UI.
//
// Navigation bar (components/NavBar.vue):
// - navIcon: the page is a tab of the bar, shown with this icon
// - tab: hash of the tab highlighted on a sub-page (e.g. #new-game -> #games)
// - hideNav: true for the screens of a game, where the bar is hidden
import adminIcon from '@/assets/icons/admin.svg?raw'
import gamesIcon from '@/assets/icons/games.svg?raw'
import homeIcon from '@/assets/icons/home.svg?raw'
import profileIcon from '@/assets/icons/profile.svg?raw'
import AdminFloorsView from '@/views/admin/AdminFloorsView.vue'
import AdminSpotsView from '@/views/admin/AdminSpotsView.vue'
import AdminUsersView from '@/views/admin/AdminUsersView.vue'
import AdminView from '@/views/admin/AdminView.vue'
import FinalResultView from '@/views/game/FinalResultView.vue'
import GamesView from '@/views/game/GamesView.vue'
import GameView from '@/views/game/GameView.vue'
import HistoryView from '@/views/profile/HistoryView.vue'
import HomeView from '@/views/HomeView.vue'
import LobbyView from '@/views/game/LobbyView.vue'
import LoginView from '@/views/auth/LoginView.vue'
import NewGameView from '@/views/game/NewGameView.vue'
import ProfileView from '@/views/profile/ProfileView.vue'
import RegisterView from '@/views/auth/RegisterView.vue'
import RoundResultView from '@/views/game/RoundResultView.vue'

export const routes = [
  { hash: '#home', label: 'Accueil', component: HomeView, access: 'user', navIcon: homeIcon },
  { hash: '#login', label: 'Connexion', component: LoginView, access: 'guest' },
  { hash: '#register', label: 'Inscription', component: RegisterView, access: 'guest' },
  { hash: '#games', label: 'Parties', component: GamesView, access: 'user', navIcon: gamesIcon },
  {
    hash: '#new-game',
    label: 'Création de partie',
    component: NewGameView,
    access: 'user',
    tab: '#games',
  },
  { hash: '#lobby', label: "Salle d'attente", component: LobbyView, access: 'user', hideNav: true },
  { hash: '#play', label: 'Écran de jeu', component: GameView, access: 'user', hideNav: true },
  {
    hash: '#round-result',
    label: 'Résultat de manche',
    component: RoundResultView,
    access: 'user',
    hideNav: true,
  },
  {
    hash: '#final-result',
    label: 'Résultat final',
    component: FinalResultView,
    access: 'user',
    hideNav: true,
  },
  {
    hash: '#profile',
    label: 'Profil',
    component: ProfileView,
    access: 'user',
    navIcon: profileIcon,
  },
  {
    hash: '#history',
    label: 'Historique',
    component: HistoryView,
    access: 'user',
    tab: '#profile',
  },
  {
    hash: '#admin',
    label: 'Administration',
    component: AdminView,
    access: 'admin',
    navIcon: adminIcon,
  },
  {
    hash: '#admin-floors',
    label: 'Étages',
    component: AdminFloorsView,
    access: 'admin',
    tab: '#admin',
  },
  {
    hash: '#admin-spots',
    label: 'Photos',
    component: AdminSpotsView,
    access: 'admin',
    tab: '#admin',
  },
  {
    hash: '#admin-users',
    label: 'Utilisateurs',
    component: AdminUsersView,
    access: 'admin',
    tab: '#admin',
  },
]
