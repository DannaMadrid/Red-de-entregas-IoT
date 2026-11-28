import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// El servidor (backend/) corre en el puerto 3000 y la página en el 5173.
// El proxy reenvía todo lo que empiece por /api al servidor, así el
// navegador no bloquea las peticiones (CORS) y no hay que tocar backend/.
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: { '/api': 'http://localhost:3000' },
  },
})
