import { defineConfig, loadEnv, Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleGenerateVocabularyNodeRequest } from './api/generate-vocabulary.ts';
import { handleTtsNodeRequest } from './api/tts.ts';

function serverApiMiddlewarePlugin(env: Record<string, string>): Plugin {
  const envLookup = (name: string) => process.env[name] || env[name];

  const attachRoutes = (
    middlewares: {
      use: (
        path: string,
        fn: (req: IncomingMessage, res: ServerResponse, next: () => void) => void
      ) => void;
    }
  ) => {
    middlewares.use('/api/generate-vocabulary', (req, res) => {
      void handleGenerateVocabularyNodeRequest(req, res, envLookup);
    });
    middlewares.use('/api/tts', (req, res) => {
      void handleTtsNodeRequest(req, res, envLookup);
    });
  };

  return {
    name: 'kotozen-server-api',
    configureServer(server) {
      attachRoutes(server.middlewares);
    },
    configurePreviewServer(server) {
      attachRoutes(server.middlewares);
    },
  };
}

export default defineConfig(({ mode }) => {
  // Loads all .env variables server-side only (Vite still ONLY exposes VITE_* to client JS)
  const serverEnv = loadEnv(mode, process.cwd(), '');
  return {
    plugins: [react(), tailwindcss(), serverApiMiddlewarePlugin(serverEnv)],
  };
});
