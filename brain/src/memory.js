// Memori percakapan in-memory per key: nomor WhatsApp, atau "web:<id>" untuk chat web app (terpisah dari WA).
// Menyimpan N pesan terakhir dengan TTL, agar follow-up ("eh salah, 30rb") tetap nyambung.
// Hilang saat Brain restart — cukup untuk pemakaian personal.

const MAX_MESSAGES = Number(process.env.MEMORY_MAX_MESSAGES) || 12
const TTL_MS = Number(process.env.MEMORY_TTL_MS) || 30 * 60 * 1000

const store = new Map() // key -> { messages: [], updatedAt }

// Ambil riwayat (tanpa system prompt) untuk sebuah nomor.
export function getHistory(number) {
  const rec = store.get(number)
  if (!rec) return []
  if (Date.now() - rec.updatedAt > TTL_MS) {
    store.delete(number)
    return []
  }
  return rec.messages
}

// Simpan riwayat terbaru. Buang system & pangkas ke MAX_MESSAGES pesan terakhir.
export function setHistory(number, messages) {
  const now = Date.now()
  // Chat web membuat key baru tiap "mulai baru"; buang yang kedaluwarsa supaya Map tidak tumbuh terus.
  for (const [key, rec] of store) {
    if (now - rec.updatedAt > TTL_MS) store.delete(key)
  }
  const trimmed = messages.filter((m) => m.role !== 'system')
  // Simpan hanya ekor percakapan agar tidak membengkak. Ekor harus diawali pesan user: potongan yang diawali
  // hasil tool (tanpa assistant + tool_calls di depannya) ditolak LLM.
  const tail = trimmed.slice(-MAX_MESSAGES)
  const start = tail.findIndex((m) => m.role === 'user')
  store.set(number, { messages: start === -1 ? [] : tail.slice(start), updatedAt: now })
}

// Reset percakapan sebuah nomor (mis. perintah "reset"/"mulai baru").
export function clearHistory(number) {
  store.delete(number)
}
