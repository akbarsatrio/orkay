import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { cx } from '../ui/index.jsx'
import AssistantChart from './AssistantChart.jsx'

// Balasan asisten di web: Markdown subset yang diminta prompt channel web (brain/src/prompt.js), digambar dengan
// gaya baris app (tanpa kotak, garis abu antarbaris, angka tnum). Dimuat terpisah (lazy) karena parser-nya besar.
// Link & gambar tidak dirender (link jadi teks biasa): balasan bisa memuat teks dari data user (catatan transaksi),
// dan gambar markdown memicu request otomatis ke URL luar. HTML mentah dibuang (`skipHtml`), tidak tampil sebagai teks.
const ALLOWED = [
  'p', 'strong', 'em', 'del', 'br', 'code', 'pre',
  'ul', 'ol', 'li',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'table', 'thead', 'tbody', 'tr', 'th', 'td',
]

// Nominal negatif merah seperti di Dashboard ("−Rp 6.032.856").
const NEGATIVE = /^[-−]\s?Rp/

function textOf(node) {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  return node?.props ? textOf(node.props.children) : ''
}

// Judul di panel sempit selalu kecil: sub-bagian, bukan judul halaman.
function Heading({ children }) {
  return <h3 className="mt-4 first:mt-0 text-sm font-semibold text-fg">{children}</h3>
}

const components = {
  p: ({ children }) => <p className="mt-2 first:mt-0">{children}</p>,
  strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
  ul: ({ children }) => <ul className="mt-2 first:mt-0 list-disc pl-5 space-y-1 marker:text-muted">{children}</ul>,
  ol: ({ children }) => <ol className="mt-2 first:mt-0 list-decimal pl-5 space-y-1 marker:text-muted">{children}</ol>,
  h1: Heading,
  h2: Heading,
  h3: Heading,
  h4: Heading,
  h5: Heading,
  h6: Heading,
  // Blok ```chart = grafik dari data app (AssistantChart). Blok kode lain tidak diminta prompt; tampil sebagai teks.
  pre: ({ children }) => <div className="my-4 first:mt-0 last:mb-0">{children}</div>,
  code: ({ className, children }) =>
    className === 'language-chart'
      ? <AssistantChart spec={String(children)} />
      : <code className="rounded bg-surface-2 px-1 py-0.5 text-[13px] whitespace-pre-wrap">{children}</code>,
  // Tabel melebar ke samping kalau tidak muat, bukan memotong nominal (DESIGN.md: angka tidak boleh terpotong).
  table: ({ children }) => (
    <div className="mt-3 first:mt-0 overflow-x-auto">
      <table className="w-full border-collapse text-[13px] tnum">{children}</table>
    </div>
  ),
  tbody: ({ children }) => <tbody className="[&>tr:last-child>td]:border-b-0">{children}</tbody>,
  // `style` membawa perataan kolom dari Markdown (`---:` = rata kanan untuk nominal). Kolom pertama adalah label,
  // selalu rata kiri seperti tabel di Laporan, walau model memberi `---:` ke semua kolom.
  th: ({ children, style }) => (
    <th style={style} className="pb-1.5 pr-3 last:pr-0 first:!text-left text-left font-medium text-muted whitespace-nowrap border-b border-border">
      {children}
    </th>
  ),
  td: ({ children, style }) => (
    <td
      style={style}
      className={cx(
        'py-1.5 pr-3 last:pr-0 first:!text-left align-top border-b border-border whitespace-nowrap first:whitespace-normal',
        NEGATIVE.test(textOf(children).trim()) && 'text-negative'
      )}
    >
      {children}
    </td>
  ),
}

export default function AssistantMarkdown({ text }) {
  return (
    <div className="text-sm leading-relaxed text-fg break-words">
      <Markdown remarkPlugins={[remarkGfm]} allowedElements={ALLOWED} unwrapDisallowed skipHtml components={components}>
        {text}
      </Markdown>
    </div>
  )
}
