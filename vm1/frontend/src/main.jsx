import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'

import '@fontsource-variable/onest'
import 'bootstrap/dist/css/bootstrap.min.css'
import 'bootstrap-icons/font/bootstrap-icons.min.css'
import './estilos.css'

import App from './App.jsx'
import { AvisosProvider } from './components/Avisos.jsx'
import { SaludProvider } from './salud.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <AvisosProvider>
        <SaludProvider>
          <App />
        </SaludProvider>
      </AvisosProvider>
    </BrowserRouter>
  </StrictMode>,
)
