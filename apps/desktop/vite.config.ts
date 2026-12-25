import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react-swc';

export default defineConfig({
  plugins: [react({
    tsDecorators: true,
    // Even an empty plugin list makes plugin-react-swc use SWC for production builds.
    plugins: [],
    useAtYourOwnRisk_mutateSwcOptions(options) {
      if (options.jsc) {
        options.jsc.transform = {
          ...options.jsc.transform,
          legacyDecorator: true,
          decoratorMetadata: true,
        };
      }
    },
  })],
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  preview: { port: 4173, strictPort: true },
});