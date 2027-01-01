import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    build: {
      // Modern evergreen target: less syntax lowering, smaller output.
      // No modulepreload polyfill (all target browsers support it).
      target: 'es2022',
      modulePreload: {polyfill: false},
      rolldownOptions: {
        input: {
          main: path.resolve(import.meta.dirname, 'index.html'),
          player: path.resolve(import.meta.dirname, 'player.html'),
          landing: path.resolve(import.meta.dirname, 'landing.html'),
        },
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return undefined;
            if (id.includes('/react-dom/') || id.includes('/react/')) return 'vendor-react';
            if (id.includes('/firebase/')) return 'vendor-firebase';
            // No lucide manual chunk: it forced ~85 lazy-panel-only icons
            // into the initial preload. Let rolldown split icons per chunk.
            if (id.includes('/@mediapipe/')) return 'vendor-mediapipe';
            return undefined;
          },
        },
      },
    },
    server: {
      allowedHosts: true,
      // HMR is disabled in AI Studio to prevent flickering and WebSocket connection errors.
      hmr: false,
      watch: null,
    },
  };
});
