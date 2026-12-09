// vite.config.js
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const appBase = process.env.VITE_BASE_PATH || '/';

export default defineConfig({
  base: appBase,
  plugins: [react()],
  test: {
    environment: 'jsdom'
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;

          if (id.includes('pptx-preview') || id.includes('/echarts/') || id.includes('/zrender/')) return 'pptx-vendor';
          if (id.includes('@mediapipe/tasks-vision')) return 'mediapipe-vision';
          if (id.includes('recharts')) return 'recharts-vendor';
          if (id.includes('react-router')) return 'router-vendor';
          if (id.includes('pdf') || id.includes('html2pdf') || id.includes('jspdf') || id.includes('html2canvas')) return 'pdf-vendor';
          if (id.includes('react-dom') || id.includes('react') || id.includes('@vite') || id.includes('scheduler')) return 'react-vendor';

          return 'vendor';
        }
      }
    },
    chunkSizeWarningLimit: 800,
  }
});