import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
          const hotspotSrc = path.resolve(__dirname, 'Tofan-hash');
          const hotspotDist = path.resolve(distDir, 'hotspot');
          if (fs.existsSync(distDir) && fs.existsSync(hotspotSrc)) {
            fs.cpSync(hotspotSrc, hotspotDist, {recursive: true, force: true});
            const quranSrc = path.resolve(hotspotSrc, 'js/quran-surahs.json');
            const quranDistDir = path.resolve(distDir, 'js');
            if (fs.existsSync(quranSrc)) {
              fs.mkdirSync(quranDistDir, {recursive: true});
              fs.copyFileSync(quranSrc, path.resolve(quranDistDir, 'quran-surahs.json'));
            }
          }
        },
      },
    ],
    build: {
      target: 'es2020',
      cssCodeSplit: true,
      sourcemap: false,
    },
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'lucide-react',
        'react-router-dom',
        'zustand',
        'dexie',
        'dexie-react-hooks',
        'recharts',
      ],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
