import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import api from '../lib/api.js'
import { useData } from './DataContext.jsx'

const AssistantContext = createContext(null)

// Id percakapan web: memori di Brain per id, terpisah dari WhatsApp. Bukan rahasia (sesi tetap dijaga token PIN).
// getRandomValues, bukan randomUUID: randomUUID tidak ada di http biasa (buka dev server lewat IP LAN dari HP).
function newConversationId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('')
}

// State chat asisten AI ("Tanya Orkay"). Dipasang di atas App supaya percakapan tetap ada saat pindah halaman.
export function AssistantProvider({ children }) {
  const { refresh } = useData()
  const [enabled, setEnabled] = useState(false)
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState([]) // { role: 'user' | 'assistant' | 'error', text }
  const [pending, setPending] = useState(false)
  const conversationId = useRef(newConversationId())

  // Tombol asisten hanya tampil kalau server tersambung ke Brain.
  useEffect(() => {
    let alive = true
    api.get('/config')
      .then((c) => { if (alive) setEnabled(Boolean(c?.assistant)) })
      .catch(() => { if (alive) setEnabled(false) })
    return () => { alive = false }
  }, [])

  const syncData = useCallback(() => refresh().catch(() => {
    setMessages((m) => [...m, { role: 'error', text: 'Data di layar belum ke-update. Muat ulang halaman ya.' }])
  }), [refresh])

  // page: { path, title } halaman yang sedang dibuka, jadi konteks pertanyaan seperti "ini aman nggak?".
  const send = useCallback(async (text, page) => {
    const message = text.trim()
    if (!message || pending) return
    setMessages((m) => [...m, { role: 'user', text: message }])
    setPending(true)
    try {
      const res = await api.post('/assistant/chat', { conversationId: conversationId.current, message, page })
      setMessages((m) => [...m, { role: 'assistant', text: res.reply }])
      if (res.changed) await syncData()
    } catch (e) {
      setMessages((m) => [...m, { role: 'error', text: e.message }])
      // Gagal/waktu habis di tengah agent loop: tool bisa saja sudah mengubah data, jadi tetap muat ulang.
      await syncData()
    } finally {
      setPending(false)
    }
  }, [pending, syncData])

  const reset = useCallback(() => {
    conversationId.current = newConversationId()
    setMessages([])
  }, [])

  const value = { enabled, open, setOpen, messages, pending, send, reset }
  return <AssistantContext.Provider value={value}>{children}</AssistantContext.Provider>
}

export function useAssistant() {
  const ctx = useContext(AssistantContext)
  if (!ctx) throw new Error('useAssistant must be used within AssistantProvider')
  return ctx
}
