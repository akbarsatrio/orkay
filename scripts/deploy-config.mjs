// Generator konfigurasi deploy production per-instance.
//
// Menghasilkan (di deploy/<nama>/):
//   - server.env, brain.env, mcp.env   -> file .env production tiap komponen
//   - ecosystem.config.cjs             -> config PM2 (server [+ brain kalau full])
//   - nginx-<nama>.conf                -> reverse proxy nginx (butuh --domain)
//
// PM2 menjalankan server mode production (Express serve client/dist), jadi
// build React (`npm run build`) tetap perlu dijalankan sekali sebelum start.
//
// Pemakaian:
//   node scripts/deploy-config.mjs <nama> --domain=orkay.contoh.com
//   node scripts/deploy-config.mjs budi --domain=budi.contoh.com
//   node scripts/deploy-config.mjs --all --domain-suffix=contoh.com

import { mkdirSync, writeFileSync, chmodSync } from 'node:fs'
import { join } from 'node:path'
import { ROOT, DEPLOY_OUT_DIR, SERVER_DIR, BRAIN_DIR, MCP_DIR } from './lib/paths.mjs'
import { loadInstance, listInstances, portsForInstance } from './lib/config.mjs'
import { serverEnv, brainEnv, mcpEnv, toEnvFile } from './lib/env.mjs'
import { parseArgs } from './lib/prompt.mjs'

const args = parseArgs(process.argv.slice(2))

function log(msg = '') {
  process.stdout.write(msg + '\n')
}

function targets() {
  if (args.all) return listInstances()
  const name = args._[0]
  if (!name) {
    log('Pemakaian: node scripts/deploy-config.mjs <nama> --domain=... | --all --domain-suffix=...')
    process.exit(1)
  }
  return [loadInstance(name)]
}

function domainFor(cfg) {
  if (args.domain) return args.domain
  if (args['domain-suffix']) return `${cfg.name}.${args['domain-suffix']}`
  return `${cfg.name}.CHANGE-ME.com`
}

function ecosystemContent(cfg) {
  const outDir = join(DEPLOY_OUT_DIR, cfg.name)
  const apps = [
    {
      name: `orkay-${cfg.name}`,
      cwd: SERVER_DIR,
      script: 'index.js',
      envFile: join(outDir, 'server.env'),
    },
  ]
  if (cfg.mode === 'full') {
    apps.push({
      name: `orkay-${cfg.name}-brain`,
      cwd: BRAIN_DIR,
      script: 'src/index.js',
      envFile: join(outDir, 'brain.env'),
    })
  }

  const appObjs = apps
    .map(
      (a) => `    {
      name: '${a.name}',
      cwd: '${a.cwd}',
      script: '${a.script}',
      instances: 1,
      exec_mode: 'fork',
      // Nilai sensitif diambil dari file env di bawah:
      node_args: '--env-file=${a.envFile}',
      max_memory_restart: '256M',
      autorestart: true,
    }`
    )
    .join(',\n')

  return `// PM2 config untuk instance Orkay "${cfg.name}" (slot ${cfg.slot}, mode ${cfg.mode}).
// Generate ulang: node scripts/deploy-config.mjs ${cfg.name}
// Pakai: pm2 start ${join(outDir, 'ecosystem.config.cjs')}
// Nama file harus berakhiran .config.cjs: nama lain tidak dikenali PM2 sebagai ecosystem (dijalankan sebagai script).
// Env per instance lewat \`node --env-file\` (Node >= 20.6). PM2 tidak punya opsi \`env_file\` (diabaikan diam-diam, app
// jadi membaca server/.env & brain/.env dev). Nilai dari --env-file dimuat duluan; dotenv di app tidak menimpanya.
module.exports = {
  apps: [
${appObjs},
  ],
}
`
}

function nginxContent(cfg, ports) {
  const domain = domainFor(cfg)
  return `# Nginx reverse proxy untuk instance Orkay "${cfg.name}".
# Salin ke /etc/nginx/sites-available/orkay-${cfg.name} lalu symlink ke sites-enabled.
# Setelah aktif: sudo nginx -t && sudo systemctl reload nginx
# HTTPS: sudo certbot --nginx -d ${domain}
server {
    listen 80;
    server_name ${domain};

    client_max_body_size 5m;

    # Express (juga serve React build) untuk instance ini.
    location / {
        proxy_pass http://127.0.0.1:${ports.server};
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        # Asisten AI (/api/assistant/chat) bisa jalan sampai 90 detik; default Nginx 60 detik.
        proxy_read_timeout 120s;
    }
${
  cfg.mode === 'full'
    ? `
    # Webhook WhatsApp -> Brain (opsional; buka hanya kalau perlu akses publik).
    location /wa/ {
        proxy_pass http://127.0.0.1:${ports.brain}/;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
`
    : ''
}}
`
}

// Perketat permission file/dir berisi rahasia (POSIX saja; skip di Windows).
function tightenPerms(path, mode) {
  if (process.platform === 'win32') return
  try {
    chmodSync(path, mode)
  } catch {}
}

function writeFor(cfg) {
  const ports = portsForInstance(cfg)
  const outDir = join(DEPLOY_OUT_DIR, cfg.name)
  mkdirSync(outDir, { recursive: true })

  // .env production tiap komponen
  const serverEnvPath = join(outDir, 'server.env')
  writeFileSync(serverEnvPath, toEnvFile(serverEnv(cfg, { prod: true })))
  tightenPerms(serverEnvPath, 0o600)
  if (cfg.mode === 'full') {
    const brainEnvPath = join(outDir, 'brain.env')
    const mcpEnvPath = join(outDir, 'mcp.env')
    writeFileSync(brainEnvPath, toEnvFile(brainEnv(cfg, { prod: true })))
    writeFileSync(mcpEnvPath, toEnvFile(mcpEnv(cfg)))
    tightenPerms(brainEnvPath, 0o600)
    tightenPerms(mcpEnvPath, 0o600)
  }

  // PM2 + nginx
  writeFileSync(join(outDir, 'ecosystem.config.cjs'), ecosystemContent(cfg))
  writeFileSync(join(outDir, `nginx-${cfg.name}.conf`), nginxContent(cfg, ports))

  // Folder instance berisi rahasia -> hanya owner.
  tightenPerms(outDir, 0o700)

  log(`[deploy] instance "${cfg.name}" -> ${outDir}`)
  log(`         server.env${cfg.mode === 'full' ? ', brain.env, mcp.env' : ''}`)
  log(`         ecosystem.config.cjs, nginx-${cfg.name}.conf  (domain: ${domainFor(cfg)})`)
}

const list = targets()
mkdirSync(DEPLOY_OUT_DIR, { recursive: true })
for (const cfg of list) writeFor(cfg)

log('')
log('Selesai. Langkah deploy tipikal (per instance):')
log('  1. npm run build                       # build React (sekali, dipakai semua instance)')
log('  2. pm2 start deploy/<nama>/ecosystem.config.cjs')
log('  3. pm2 save && pm2 startup')
log('  4. salin deploy/<nama>/nginx-<nama>.conf ke /etc/nginx/sites-available/ lalu aktifkan')
