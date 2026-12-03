import { Table } from '../models/table.model';
import { Cell } from '../models/column.model';

/** What a cell shows and exports: the text as written in the file (or as a step wrote it)
 *  when there is one, otherwise the computed value (summaries, derived columns). A typed
 *  column therefore never rewrites a value on the way out ("yes" stays "yes", not "true"). */
export function cellText(cell: Cell | undefined): string {
  if (!cell) return '';
  if (cell.raw !== '') return cell.raw;
  return cell.value === null ? '' : String(cell.value);
}

export function tableToCsv(table: Table): string {
  const escape = (v: string) => (/[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v);
  const header = table.columns.map((c) => escape(c.name)).join(',');
  const rows = table.rows.map((row) => row.map((cell) => escape(cellText(cell))).join(','));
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
  // A cell becomes an Excel number only when its text is exactly that number (so "007" and
  // "1.50" stay as written); everything else is written as its text.
  const aoa = [
    table.columns.map((c) => c.name),
    ...table.rows.map((row) =>
      row.map((cell) => {
        const text = cellText(cell);
        return text !== '' && String(Number(text)) === text ? Number(text) : text;
      })
    )
  ];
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
