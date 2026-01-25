import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";

// @ts-expect-error process is a nodejs global
const host = process.env.TAURI_DEV_HOST;

// https://vite.dev/config/
export default defineConfig(async () => ({
  plugins: [react(), tailwindcss()],

  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },

  // Build optimization for lazy loading and code splitting
  build: {
    // Enable source maps for debugging
    sourcemap: true,
    // Rollup options for optimal chunking
    rollupOptions: {
      output: {
        // Manual chunk splitting for better caching and reduced initial load
        manualChunks: {
          // Core React and routing
          'vendor-react': ['react', 'react-dom', 'react-router-dom'],
          // State management
          'vendor-zustand': ['zustand'],
          // UI libraries
          'vendor-ui': [
            '@radix-ui/react-dialog',
            '@radix-ui/react-progress',
            '@radix-ui/react-tooltip',
          ],
          // Charts library (heavy)
          'vendor-charts': ['recharts'],
          // Animation library
          'vendor-motion': ['framer-motion'],
          // Dashboard widgets - split into logical groups
          'widgets-core': [
            './src/components/dashboard/StatusHeader.tsx',
            './src/components/dashboard/BottomBar.tsx',
          ],
          'widgets-earnings': [
            './src/components/dashboard/EarningsPanel.tsx',
            './src/components/dashboard/PricingPanel.tsx',
          ],
          'widgets-monitoring': [
            './src/components/dashboard/GpuStatsWidget.tsx',
            './src/components/dashboard/ActivityFeed.tsx',
            './src/components/dashboard/JobQueuePanel.tsx',
          ],
          'widgets-market': [
            './src/components/dashboard/SpotBidPanel.tsx',
            './src/components/dashboard/SpotHistoryChart.tsx',
            './src/components/dashboard/BidAssistant.tsx',
            './src/components/dashboard/MarketHeatMap.tsx',
          ],
          'widgets-network': [
            './src/components/dashboard/NetworkHealthPanel.tsx',
            './src/components/dashboard/NetworkComparison.tsx',
          ],
          'widgets-analytics': [
            './src/components/dashboard/BenchmarkPanel.tsx',
            './src/components/dashboard/OptimizationAdvisor.tsx',
          ],
        },
        // Ensure consistent chunk naming for caching
        chunkFileNames: 'assets/[name]-[hash].js',
        entryFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash].[ext]',
      },
    },
    // Target modern browsers for smaller bundles
    target: 'esnext',
    // Increase chunk size warning limit (widgets are naturally larger)
    chunkSizeWarningLimit: 500,
  },

  // Optimize dependencies
  optimizeDeps: {
    include: [
      'react',
      'react-dom',
      'react-router-dom',
      'zustand',
      '@radix-ui/react-dialog',
      '@radix-ui/react-progress',
      '@radix-ui/react-tooltip',
      'recharts',
      'framer-motion',
    ],
  },

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  //
  // 1. prevent Vite from obscuring rust errors
  clearScreen: false,
  // 2. tauri expects a fixed port, fail if that port is not available
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      // 3. tell Vite to ignore watching `src-tauri`
      ignored: ["**/src-tauri/**"],
    },
  },
}));
