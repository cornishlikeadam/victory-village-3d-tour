import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Local runs read the live room records. Only GET is forwarded, so a local session cannot change them.
const readOnlyLiveApi = {
  '/api': {
    target: 'https://victory-village-suite.vercel.app',
    changeOrigin: true,
    bypass: (req: { method?: string }) => (req.method === 'GET' ? undefined : false),
  },
};

export default defineConfig({
  plugins: [react()],
  server: {
    port: 3457,
    host: true,
    proxy: readOnlyLiveApi,
  },
  preview: {
    proxy: readOnlyLiveApi,
  },
});
