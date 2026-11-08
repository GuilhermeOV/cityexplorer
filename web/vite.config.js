import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Em desenvolvimento, tudo que começa com /api é repassado para a API Node
// (porta 3000). Assim o navegador fala com um endereço só.
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, proxy: { '/api': 'http://localhost:3000' } },
});
