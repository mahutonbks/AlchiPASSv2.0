import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@alchipass/commun/base.css'
import { App } from './App.tsx'
import './styles.css'

// Permet à la borne de redémarrer pendant une panne de réseau.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/kiosque/sw.js').catch((err: unknown) => console.error('Service worker', err))
}

createRoot(document.getElementById('racine')!).render(<StrictMode><App /></StrictMode>)
