import { createApp } from 'vue'
import App from './App.vue'

import { setGameTermsLang } from '@shared/gameTerms'

// termos do jogo no idioma escolhido antes de montar a tela (os nomes são calculados ao desenhar)
void window.app.getSettings().then((st) => setGameTermsLang(st.gameTerms), () => undefined).finally(() => createApp(App).mount('#app'))
