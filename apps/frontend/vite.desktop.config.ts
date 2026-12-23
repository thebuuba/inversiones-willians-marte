import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

function manualChunks(id: string): string | undefined {
  const normalized = id.replace(/\\/g, '/');
  if (!normalized.includes('/node_modules/')) return undefined;

  if (
    normalized.includes('/node_modules/html2pdf.js/') ||
    normalized.includes('/node_modules/jspdf/') ||
    normalized.includes('/node_modules/html2canvas/')
  ) {
    return 'pdf';
  }

  if (
    normalized.includes('/node_modules/recharts/') ||
    normalized.includes('/node_modules/victory-vendor/') ||
    /\/node_modules\/d3-[^/]+\//.test(normalized)
  ) {
    return 'charts';
  }

  if (/\/node_modules\/(?:react|react-dom|scheduler)\//.test(normalized)) {
    return 'react-vendor';
  }

  if (normalized.includes('/node_modules/@mediapipe/tasks-vision/')) {
    return 'vision';
  }

  if (
    normalized.includes('/node_modules/@radix-ui/') ||
    /\/node_modules\/(?:lucide-react|framer-motion|motion-dom|motion-utils|axios|clsx|tailwind-merge|class-variance-authority|qrcode)\//.test(
      normalized,
    )
  ) {
    return 'ui-vendor';
  }

  return undefined;
}

export default defineConfig({
  root: path.resolve(__dirname, 'desktop'),
  publicDir: path.resolve(__dirname, 'public'),
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
      '/desktop/main.tsx': path.resolve(__dirname, 'desktop/main.tsx'),
      'next/link': path.resolve(__dirname, 'desktop/shims/next-link.tsx'),
      'next/navigation': path.resolve(__dirname, 'desktop/shims/next-navigation.ts'),
      'next/image': path.resolve(__dirname, 'desktop/shims/next-image.tsx'),
    },
  },
  define: {
    'process.env.NEXT_PUBLIC_API_URL': JSON.stringify('/api/v1'),
    'process.env.NEXT_PUBLIC_DESKTOP': JSON.stringify('true'),
    'process.env.NEXT_PUBLIC_MOBILE_BASE_URL': JSON.stringify(''),
    'process.env.IWM_DESKTOP': JSON.stringify('true'),
    'process.env.NODE_ENV': JSON.stringify('production'),
  },
  css: {
    postcss: path.resolve(__dirname),
  },
  build: {
    outDir: path.resolve(__dirname, 'dist-desktop'),
    emptyOutDir: true,
    sourcemap: false,
    target: 'es2022',
    chunkSizeWarningLimit: 1024,
    rolldownOptions: {
      output: {
        manualChunks,
      },
    },
  },
});
