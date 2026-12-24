import React from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/plus-jakarta-sans'
import './vinacore-ui/styles/vinacore-responsive.css'
import App from './App.jsx'
import './styles.css'
import { VinaI18nProvider } from './vinacore-ui/index.js'

createRoot(document.getElementById('root')).render(
  <VinaI18nProvider>
    <App />
  </VinaI18nProvider>
)
