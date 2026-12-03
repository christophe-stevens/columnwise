import { Table } from '../models/table.model';

export function tableToCsv(table: Table): string {
  const escape = (v: string) => (/[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v);
  const header = table.columns.map((c) => escape(c.name)).join(',');
  const rows = table.rows.map((row) => row.map((cell) => escape(cell.value === null ? '' : String(cell.value))).join(','));
  return [header, ...rows].join('\n');
}

/** Client-side-only download via a Blob object URL — never touches the network. */
export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function slugify(text: string): string {
  const slug = text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  return slug || 'pipeline';
}

/** Excel download. SheetJS is imported on demand, like the xlsx loader, so it never lands in
 *  the initial bundle. Cells are written as their text, so nothing is reformatted. */
export async function downloadXlsx(filename: string, table: Table, sheetName = 'Data'): Promise<void> {
  const XLSX = await import('xlsx');
  const aoa = [table.columns.map((c) => c.name), ...table.rows.map((row) => row.map((cell) => (cell.value === null ? '' : cell.value)))];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), sheetName.slice(0, 31));
  const bytes = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
