import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    // Permite que los celulares en la misma WiFi accedan al servidor
    host: '0.0.0.0',
    port: 5173,
  }
})






