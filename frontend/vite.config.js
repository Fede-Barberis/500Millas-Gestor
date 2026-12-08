import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // Avoid intermittent EBUSY errors from native Windows file watchers
    // while public assets are copied or scanned by sync/antivirus services.
    watch: process.platform === 'win32'
      ? { usePolling: true, interval: 1000 }
      : undefined,
  },
})
