import './assets/index.css'
import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import { ripple } from './lib/ripple'

createApp(App).use(router).directive('ripple', ripple).mount('#app')
