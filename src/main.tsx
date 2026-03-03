import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.tsx'
import VotePage from './Votepage.tsx'
import './index.css'

// Router simple sin dependencias externas
// Si la URL es /vote → mostrar la página móvil
// Cualquier otra URL → mostrar el juego principal
const path = window.location.pathname;

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {path.startsWith('/vote') ? <VotePage /> : <App />}
  </React.StrictMode>,
)