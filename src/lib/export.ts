import writeExcelFile from 'write-excel-file/browser'
import { readSheet } from 'read-excel-file/browser'
import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'

export type Row = Record<string, string | number | null | undefined>

/** Batas keamanan untuk berkas impor (mencegah file besar / zip-bomb membebani browser). */
const MAX_IMPORT_BYTES = 2 * 1024 * 1024
const MAX_IMPORT_ROWS = 1000

export async function exportExcel(filename: string, rows: Row[], sheetName = 'Rekap') {
  const cols = rows.length ? Object.keys(rows[0]) : []
  // Semua sel string ditulis sebagai teks (bukan rumus), sehingga isi seperti "=CMD()" tidak dieksekusi Excel.
  const data = [
    cols.map((c) => ({ value: c, fontWeight: 'bold' as const })),
    ...rows.map((r) =>
      cols.map((c) => {
        const v = r[c]
        return typeof v === 'number' ? { value: v, type: Number } : { value: v == null ? '' : String(v), type: String }
      }),
    ),
  ]
  await writeExcelFile(data as never, { sheet: sheetName.slice(0, 31) } as never).toFile(
    filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`,
  )
}

export function exportPdf(filename: string, title: string, rows: Row[], subtitle?: string) {
  const doc = new jsPDF({ orientation: 'landscape' })
  doc.setFontSize(14)
  doc.text(title, 14, 14)
  if (subtitle) {
    doc.setFontSize(9)
    doc.text(subtitle, 14, 20)
  }
  const cols = rows.length ? Object.keys(rows[0]) : []
  autoTable(doc, {
    startY: subtitle ? 25 : 20,
    head: [cols],
    body: rows.map((r) => cols.map((c) => String(r[c] ?? ''))),
    styles: { fontSize: 8 },
    headStyles: { fillColor: [37, 99, 235] },
  })
  doc.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`)
}

/** Baca sheet pertama dari berkas .xlsx menjadi array objek (baris pertama = header). */
export async function readExcelFile(file: File): Promise<Record<string, unknown>[]> {
  if (!file.name.toLowerCase().endsWith('.xlsx')) throw new Error('Format berkas harus .xlsx')
  if (file.size > MAX_IMPORT_BYTES) throw new Error('Ukuran berkas maksimal 2 MB')
  const grid = (await readSheet(file)) as unknown[][]
  if (grid.length < 2) return []
  if (grid.length - 1 > MAX_IMPORT_ROWS) throw new Error(`Maksimal ${MAX_IMPORT_ROWS} baris per impor`)
  const header = grid[0].map((h) => String(h ?? '').trim())
  const safe = (k: string) => k !== '__proto__' && k !== 'constructor' && k !== 'prototype'
  return grid.slice(1).map((row) => {
    const o: Record<string, unknown> = Object.create(null)
    header.forEach((h, i) => { if (h && safe(h)) o[h] = row[i] ?? null })
    return o
  })
}
