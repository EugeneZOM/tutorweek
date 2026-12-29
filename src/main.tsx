// must stay first: other modules read localStorage as soon as they load
import './data/migrate'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { applyLang } from './i18n'
import { applyTheme } from './ui/theme'
import { initPwa } from './ui/pwa'

applyTheme()
applyLang()
initPwa()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
