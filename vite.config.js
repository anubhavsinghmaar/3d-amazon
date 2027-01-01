// The skills and the downloaded source repos hold their own pages; keep Vite to the game.
export default {
  build: { target: 'esnext', chunkSizeWarningLimit: 4000 },
  optimizeDeps: { entries: ['index.html'] },
  server: { watch: { ignored: ['**/sources/**', '**/.claude/**'] } },
}
