export interface TableRegion {
  startRow: number;
  /** Exclusive. */
  endRow: number;
  startCol: number;
  /** Exclusive. */
  endCol: number;
}

/**
 * Finds distinct tables within a single sheet's used-range grid, for workbooks that pack
 * more than one table into one sheet (side by side, or stacked with a blank row between) or
 * whose reported used-range sprawls well past the real data (a common side effect of
 * formatting applied to cells that were never actually filled).
 *
 * Algorithm: flood-fill connected components over non-empty cells (4-connectivity through
 * directly-adjacent cells only — a table is not reconnected across an entirely blank row or
 * column; this is a deliberate simplification, not a gap-tolerant join). A component
 * qualifies as a table only once it has at least 10 non-empty cells *and* spans at least two
 * rows and two columns — a thin strip of labels isn't a table. A region whose bounding box
 * is a strict subset of another qualifying region's is dropped (a table can't be nested
 * inside another table).
 */
export function detectTables(grid: string[][]): TableRegion[] {
  const numRows = grid.length;
  const numCols = grid.reduce((max, row) => Math.max(max, row.length), 0);

  const isFilled = (r: number, c: number): boolean => {
    const cell = grid[r]?.[c];
    return cell !== undefined && cell !== null && String(cell).trim() !== '';
  };

  const visited: Uint8Array[] = Array.from({ length: numRows }, () => new Uint8Array(numCols));
  const components: { region: TableRegion; cellCount: number }[] = [];

  for (let r = 0; r < numRows; r++) {
    for (let c = 0; c < numCols; c++) {
      if (visited[r][c] || !isFilled(r, c)) continue;

      let minR = r;
      let maxR = r;
      let minC = c;
      let maxC = c;
      let cellCount = 0;
      const stack: [number, number][] = [[r, c]];
      visited[r][c] = 1;

      while (stack.length) {
        const [cr, cc] = stack.pop()!;
        cellCount++;
        if (cr < minR) minR = cr;
        if (cr > maxR) maxR = cr;
        if (cc < minC) minC = cc;
        if (cc > maxC) maxC = cc;

        const neighbors: [number, number][] = [
          [cr - 1, cc],
          [cr + 1, cc],
          [cr, cc - 1],
          [cr, cc + 1]
        ];
        for (const [nr, nc] of neighbors) {
          if (nr < 0 || nr >= numRows || nc < 0 || nc >= numCols) continue;
          if (visited[nr][nc] || !isFilled(nr, nc)) continue;
          visited[nr][nc] = 1;
          stack.push([nr, nc]);
        }
      }

      components.push({ region: { startRow: minR, endRow: maxR + 1, startCol: minC, endCol: maxC + 1 }, cellCount });
    }
  }

  const qualifying = components.filter(({ region, cellCount }) => {
    const rows = region.endRow - region.startRow;
    const cols = region.endCol - region.startCol;
    return cellCount >= 10 && rows >= 2 && cols >= 2;
  });

  return qualifying.filter(({ region: a }, i) => !qualifying.some(({ region: b }, j) => i !== j && isStrictSubsetRegion(a, b))).map(({ region }) => region);
}

function isStrictSubsetRegion(a: TableRegion, b: TableRegion): boolean {
  const within = a.startRow >= b.startRow && a.endRow <= b.endRow && a.startCol >= b.startCol && a.endCol <= b.endCol;
  const identical = a.startRow === b.startRow && a.endRow === b.endRow && a.startCol === b.startCol && a.endCol === b.endCol;
  return within && !identical;
}

/** Slices a region out of the full grid as its own header+data rows, consistent with every
 *  other loader's "first row is the header" assumption. */
export function sliceRegion(grid: string[][], region: TableRegion): { header: string[]; dataRows: string[][] } {
  const rows: string[][] = [];
  for (let r = region.startRow; r < region.endRow; r++) {
    const row: string[] = [];
    for (let c = region.startCol; c < region.endCol; c++) row.push(grid[r]?.[c] ?? '');
    rows.push(row);
  }
  return { header: rows[0] ?? [], dataRows: rows.slice(1) };
}
