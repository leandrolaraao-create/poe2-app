import { createApp } from 'vue'
import OverlayRoot from './OverlayRoot.vue'

import { setGameTermsLang } from '@shared/gameTerms'

// termos do jogo no idioma escolhido antes de montar a tela (os nomes são calculados ao desenhar)
void window.overlay.gameTerms().then((l) => setGameTermsLang(l), () => undefined).finally(() => createApp(OverlayRoot).mount('#overlay'))
