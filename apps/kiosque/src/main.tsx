import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@alchipass/commun/base.css'
import { App } from './App.tsx'
import './styles.css'

createRoot(document.getElementById('racine')!).render(<StrictMode><App /></StrictMode>)
