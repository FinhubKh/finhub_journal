import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './tailwind.css';
import 'react-toastify/dist/ReactToastify.css';
import App from './App.jsx';
import { AuthProvider } from './context/AuthContext';
import { DialogProvider } from './context/DialogContext';
import { EntitlementsProvider } from './context/EntitlementsContext';
import { ThemeProvider } from './context/ThemeContext';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AuthProvider>
      <EntitlementsProvider>
        <ThemeProvider>
          <DialogProvider>
            <App />
          </DialogProvider>
        </ThemeProvider>
      </EntitlementsProvider>
    </AuthProvider>
  </StrictMode>
);
