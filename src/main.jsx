import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './styles/fonts.css'
import './styles/tokens.css'
import App from './App.jsx'
import { prunePlayers } from './usePlayers'
import { pruneReveals } from './reveals'
import { pruneUnsaved } from './unsavedLetters'

prunePlayers(Date.now())
pruneReveals(Date.now())
pruneUnsaved(Date.now())

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>
)
