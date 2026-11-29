// Orkay Brain — orchestrator webhook WhatsApp & chat web app -> LLM (9Router) -> MCP Orkay -> balasan.
import 'dotenv/config'
import express from 'express'
import { verifySignature, isAllowed, normalizeNumber, verifyInternal, webChatEnabled } from './verify.js'
import { getHistory, setHistory, clearHistory } from './memory.js'
import { runAgent } from './llm.js'
import { sendText, resolveSenderNumber, isStub } from './wa.js'
import { mcp } from './mcp-client.js'

const PORT = Number(process.env.PORT) || 4000
const app = express()

// Simpan raw body untuk verifikasi HMAC (signature dihitung atas byte mentah).
app.use(
  express.json({
    limit: '2mb',
    verify: (req, _res, buf) => {
      req.rawBody = buf
    },
  })
)

app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'orkay-brain', waMode: isStub ? 'stub' : 'live' })
})

// Webhook dari OpenWA.
app.post('/webhook/wa', async (req, res) => {
  // 1) Verifikasi HMAC
  const sig = verifySignature(req)
  if (!sig.ok) {
    console.error(`[brain] tolak webhook: ${sig.reason}`)
    return res.status(401).json({ error: 'invalid signature' })
  }

  const body = req.body || {}
  const event = body.event || req.headers['x-openwa-event']
  const data = body.data || {}

  // Balas cepat supaya OpenWA tidak retry (proses LLM async di belakang).
  res.json({ ok: true })

  // Hanya proses pesan masuk teks dari user (bukan pesan kita sendiri / grup).
  if (event && event !== 'message.received') return
  if (data.fromMe) return
  if (data.isGroup) return
  const textIn = (data.body || '').trim()
  if (!textIn) return

  const chatId = data.chatId || data.from
  // Resolve pengirim: kalau LID, petakan ke nomor asli via OpenWA contacts.
  let number = normalizeNumber(data.senderPhone || '')
  if (!number) {
    number = (await resolveSenderNumber(data.from || chatId)) || normalizeNumber(chatId)
  }

  // 2) Whitelist nomor
  if (!isAllowed(number)) {
    console.error(`[brain] abaikan pesan dari nomor non-whitelist: ${number}`)
    return
  }
  console.error(`[brain] proses pesan dari ${number} (chatId=${chatId}): "${textIn}"`)

  try {
    // Perintah util sederhana.
    if (/^(reset|mulai baru|clear)$/i.test(textIn)) {
      clearHistory(number)
      await sendText(chatId, 'Oke, percakapan direset. 👍')
      return
    }

    // 3) Agent loop
    const history = getHistory(number)
    console.error(`[brain] panggil LLM (history ${history.length} pesan)...`)
    const { reply, messages } = await runAgent(textIn, history)
    console.error(`[brain] LLM balas: "${(reply || '').slice(0, 60)}..."`)
    setHistory(number, messages)

    // 4) Balas
    await sendText(chatId, reply || 'Maaf, aku belum paham. Coba ulangi ya.')
    console.error(`[brain] balasan terkirim ke ${chatId}`)
  } catch (err) {
    console.error('[brain] error proses pesan:', err)
    try {
      await sendText(chatId, `⚠️ Maaf, ada kendala: ${err.message}`)
    } catch { /* noop */ }
  }
})

const MAX_WEB_MESSAGE = 2000
// Tool MCP yang hanya membaca. Tool lain (termasuk tool baru) dianggap mengubah data, jadi web app memuat ulang datanya.
const READ_ONLY_TOOL = /^(get_|list_)|^(spending_by_category|monthly_summary|budget_status)$/

// Halaman aktif di web app (konteks prompt). Dipangkas supaya tidak membengkakkan prompt.
function webPage(page) {
  const path = typeof page?.path === 'string' ? page.path.slice(0, 100) : ''
  const title = typeof page?.title === 'string' ? page.title.slice(0, 60) : ''
  return path && title ? { path, title } : undefined
}

// Chat dari web app. Dipanggil server Orkay (/api/assistant/chat) setelah login PIN, bukan langsung oleh browser.
// Histori per id percakapan dari browser dengan prefix "web:", jadi terpisah dari histori WhatsApp.
app.post('/chat', async (req, res) => {
  if (!webChatEnabled) return res.status(503).json({ error: 'Chat web nonaktif: BRAIN_INTERNAL_SECRET belum diisi.' })
  if (!verifyInternal(req)) return res.status(401).json({ error: 'unauthorized' })

  const { conversationId, message, page } = req.body || {}
  const text = typeof message === 'string' ? message.trim() : ''
  if (!text || text.length > MAX_WEB_MESSAGE) {
    return res.status(400).json({ error: `Pesan harus 1-${MAX_WEB_MESSAGE} karakter.` })
  }
  if (typeof conversationId !== 'string' || !/^[\w-]{8,64}$/.test(conversationId)) {
    return res.status(400).json({ error: 'conversationId tidak valid.' })
  }

  const key = `web:${conversationId}`
  try {
    const { reply, messages, tools } = await runAgent(text, getHistory(key), { channel: 'web', page: webPage(page) })
    setHistory(key, messages)
    res.json({
      reply: reply || 'Maaf, aku belum paham. Coba ulangi ya.',
      changed: tools.some((t) => !READ_ONLY_TOOL.test(t)),
    })
  } catch (err) {
    console.error('[brain] error chat web:', err)
    res.status(502).json({ error: `Maaf, ada kendala: ${err.message}` })
  }
})

async function main() {
  // Spawn MCP Orkay lebih awal agar tools siap & error konfigurasi cepat ketahuan.
  try {
    await mcp.connect()
  } catch (err) {
    console.error('[brain] gagal connect MCP Orkay:', err.message)
    console.error('       Pastikan server Orkay (:3001) + MySQL jalan, dan MCP_ENTRY benar.')
    process.exit(1)
  }

  app.listen(PORT, () => {
    console.error(`[brain] jalan di http://localhost:${PORT}  (WA mode: ${isStub ? 'STUB/log' : 'live OpenWA'})`)
    if (!process.env.LLM_API_KEY) {
      console.error('[brain] ⚠  LLM_API_KEY kosong — panggilan ke 9Router akan gagal. Isi di .env.')
    }
  })
}

main()
