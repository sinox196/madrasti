// Native shell integration (Capacitor). No-ops in a regular browser.
import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core'
import { App } from '@capacitor/app'
import { SplashScreen } from '@capacitor/splash-screen'

export const isNative = Capacitor.isNativePlatform()

export function setupNative ({ back }) {
  if (!isNative) return
  // Dark status-bar content on the app's light header.
  SystemBars.setStyle({ style: SystemBarsStyle.Light }).catch(() => {})
  // Android hardware back: close dialogs first, then go home, then leave.
  App.addListener('backButton', () => { if (!back()) App.exitApp() })
  requestAnimationFrame(() => SplashScreen.hide().catch(() => {}))
}
