import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Dev-only proxy: `npm run dev` forwards /api to the API container/host on :4000.
// In Docker (production build) nginx does the same proxying.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:4000',
    },
  },
});
