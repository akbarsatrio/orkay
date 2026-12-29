import { Router } from 'express'
import { config } from '../config.js'

const router = Router()

// Batas tunggu agent loop (beberapa putaran LLM + tool). Proxy di depan server butuh read timeout lebih besar.
const TIMEOUT_MS = 90_000

// Chat asisten AI dari web app: diteruskan ke Brain setelah lolos requireAuth (login PIN).
// Status gagal dari Brain tidak diteruskan apa adanya: 401 (rahasia bersama beda) akan dibaca client sebagai sesi PIN habis.
router.post('/chat', async (req, res) => {
  if (!config.assistantEnabled) {
    return res.status(503).json({ error: 'Asisten AI belum diaktifkan di server ini.' })
  }
  const { conversationId, message, page } = req.body || {}

  let brainRes
  try {
    brainRes = await fetch(`${config.brainUrl}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Brain-Secret': config.brainSecret },
      body: JSON.stringify({ conversationId, message, page }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch (err) {
    if (err.name === 'TimeoutError') {
      return res.status(504).json({ error: 'Asisten kelamaan mikir. Cek dulu datanya sebelum ngulang, siapa tahu sudah tercatat.' })
    }
    console.error('[assistant] Brain tidak terjangkau:', err.message)
    return res.status(502).json({ error: 'Asisten AI tidak bisa dihubungi. Pastikan service brain jalan.' })
  }

  const data = await brainRes.json().catch(() => ({}))
  if (!brainRes.ok) {
    if (brainRes.status === 401) console.error('[assistant] Brain menolak: BRAIN_INTERNAL_SECRET server & brain beda.')
    return res
      .status(brainRes.status === 400 ? 400 : 502)
      .json({ error: data.error || `Asisten AI gagal (${brainRes.status}).` })
  }
  res.json({ reply: data.reply, changed: Boolean(data.changed) })
})

export default router
