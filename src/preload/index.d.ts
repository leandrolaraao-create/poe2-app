import type { AppApi, OverlayApi } from '../shared/ipc'

declare global {
  interface Window {
    app: AppApi
    overlay: OverlayApi
  }
}
