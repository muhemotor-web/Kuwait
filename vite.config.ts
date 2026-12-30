import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    base: './',
    plugins: [
      {
        name: 'copy-static-portal-files',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          if (!fs.existsSync(distDir)) {
            return;
          }
          // Copy root-level assets/ folder so ./assets/... works in both dist/ and direct file:// open
          const srcAssets = path.resolve(__dirname, 'assets');
          const distAssets = path.resolve(distDir, 'assets');
          if (fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
          // Copy vanilla script.js & admin.js so non-module scripts work everywhere
          for (const scriptName of ['script.js', 'admin.js']) {
            const srcScript = path.resolve(__dirname, scriptName);
            const distScript = path.resolve(distDir, scriptName);
            if (fs.existsSync(srcScript)) {
              fs.copyFileSync(srcScript, distScript);
            }
          }
          // Copy style.css so standalone dist keeps an editable stylesheet reference
          const srcStyle = path.resolve(__dirname, 'style.css');
          const distStyle = path.resolve(distDir, 'style.css');
          if (fs.existsSync(srcStyle) && !fs.existsSync(distStyle)) {
            fs.copyFileSync(srcStyle, distStyle);
          }
        },
      },
    ],
    build: {
      rollupOptions: {
        input: {
          main: path.resolve(__dirname, 'index.html'),
          admin: path.resolve(__dirname, 'admin.html'),
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
