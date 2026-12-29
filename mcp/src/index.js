#!/usr/bin/env node
// Orkay MCP Server (stdio).
// Meng-expose tool keuangan Orkay agar bisa dipakai AI (mis. lewat Brain/WhatsApp).
import 'dotenv/config'
import { z } from 'zod'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'

import { registerTransactionTools } from './tools/transactions.js'
import { registerAccountTools } from './tools/accounts.js'
import { registerBillTools } from './tools/bills.js'
import { registerReportTools } from './tools/reports.js'
import { registerMasterTools } from './tools/master.js'
import { registerRecurringTools } from './tools/recurring.js'
import { registerInvestmentTools } from './tools/investments.js'
import { registerPlanningTools } from './tools/planning.js'

const server = new McpServer({
  name: 'orkay',
  version: '0.1.0',
})

// Model function-calling sering mengisi parameter opsional yang tidak dipakai dengan "" atau null. Anggap tidak diisi,
// supaya validasi tidak gagal dan filter tidak salah (mis. maxAmount "" terbaca Rp 0 dan menyaring semua transaksi).
const blankToUndefined = (v) => (v === '' || v === null ? undefined : v)
const tools = {
  tool: (name, description, shape, handler) => server.tool(
    name,
    description,
    Object.fromEntries(Object.entries(shape).map(([key, schema]) => [
      key,
      schema.isOptional() ? z.preprocess(blankToUndefined, schema) : schema,
    ])),
    handler
  ),
}

registerTransactionTools(tools)
registerAccountTools(tools)
registerBillTools(tools)
registerReportTools(tools)
registerMasterTools(tools)
registerRecurringTools(tools)
registerInvestmentTools(tools)
registerPlanningTools(tools)

async function main() {
  const transport = new StdioServerTransport()
  await server.connect(transport)
  // Jangan log ke stdout (dipakai protokol). Gunakan stderr untuk info.
  console.error('[orkay-mcp] siap. Tools: transaksi, saldo, investasi, tagihan, cicilan, laporan & analisis, proyeksi, master.')
}

main().catch((err) => {
  console.error('[orkay-mcp] fatal:', err)
  process.exit(1)
})
