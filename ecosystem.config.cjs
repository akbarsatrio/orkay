// Konfigurasi PM2 untuk menjalankan backend Orkay (dan asisten AI) secara persisten.
// Pakai: pm2 start ecosystem.config.cjs
// Tanpa asisten AI (brain/ belum di-setup): pm2 start ecosystem.config.cjs --only orkay
module.exports = {
  apps: [
    {
      name: 'orkay',
      cwd: __dirname + '/server',
      script: 'index.js',
      instances: 1,
      exec_mode: 'fork',
      env: {
        NODE_ENV: 'production',
        PORT: 3001,
      },
      // Nilai sensitif (APP_PIN, AUTH_SECRET, DB_* MySQL) diambil dari server/.env
      max_memory_restart: '256M',
      autorestart: true,
    },
    {
      // Asisten AI: webhook WhatsApp + chat web (lewat server). Spawn MCP Orkay sendiri sebagai subprocess.
      // Konfigurasi (LLM_*, BRAIN_INTERNAL_SECRET, ORKAY_PIN, OpenWA) diambil dari brain/.env.
      name: 'orkay-brain',
      cwd: __dirname + '/brain',
      script: 'src/index.js',
      instances: 1,
      exec_mode: 'fork',
      max_memory_restart: '256M',
      autorestart: true,
    },
  ],
}
