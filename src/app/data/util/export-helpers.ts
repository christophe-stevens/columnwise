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
