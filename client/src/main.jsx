import { Toaster } from 'react-hot-toast'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { AuthProvider } from './context/AuthContext'
import axios from 'axios'

// Configure axios defaults
axios.defaults.baseURL = import.meta.env.VITE_BACKEND_API || window.location.origin;
axios.defaults.withCredentials = true;

createRoot(document.getElementById('root')).render(
      <AuthProvider>
      <App />
      <Toaster position="top-center" toastOptions={{ duration: 4000 }} />
      </AuthProvider>
)
