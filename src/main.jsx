// @ts-check
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './styles/fonts.css'
import './styles/tokens.css'
import App from './App.jsx'
import { prunePlayers } from './usePlayers'
import { dropOldReveals } from './reveals'
import { pruneUnsaved } from './unsavedLetters'

prunePlayers(Date.now())
dropOldReveals()
pruneUnsaved(Date.now())

createRoot(/** @type {HTMLElement} */ (document.getElementById('root'))).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>
)
