// The skills and the downloaded source repos hold their own pages; keep Vite to the two worlds.
export default {
  build: { target: 'esnext', chunkSizeWarningLimit: 4000, rolldownOptions: { input: ['index.html', 'alien.html'] } },
  worker: { format: 'es' },
  optimizeDeps: { entries: ['index.html', 'alien.html'], exclude: ['astrobotanyjs'] },
  server: { watch: { ignored: ['**/sources/**', '**/.claude/**'] } },
}
