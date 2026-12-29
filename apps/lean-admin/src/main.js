import './assets/index.css'
import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import { ripple } from './lib/ripple'

const app = createApp(App).use(router).directive('ripple', ripple)
const mount = () => app.mount('#app')
router.isReady().then(mount, mount)
