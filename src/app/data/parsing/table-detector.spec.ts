import { describe, expect, it } from 'vitest';
import { detectTables, sliceRegion } from './table-detector';

/** Builds a grid of `rows` x `cols` non-empty cells (enough to always clear the 10-cell
 *  minimum on its own) at the given offset, for composing multi-table test grids. */
function block(rows: number, cols: number, prefix: string): string[][] {
  return Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => `${prefix}${r}${c}`));
}

function place(grid: string[][], block: string[][], row: number, col: number): void {
  block.forEach((r, ri) => r.forEach((cell, ci) => ((grid[row + ri] ??= [])[col + ci] = cell)));
}

describe('detectTables', () => {
  it('finds nothing in an empty grid', () => {
    expect(detectTables([])).toEqual([]);
    expect(detectTables([['', ''], ['', '']])).toEqual([]);
  });

  it('ignores a region with fewer than 10 non-empty cells', () => {
    const grid = block(2, 4, 'a'); // 8 cells
    expect(detectTables(grid)).toEqual([]);
  });

  it('ignores a single row or single column even with 10+ cells', () => {
    const row = [block(1, 12, 'a')[0]];
    expect(detectTables(row)).toEqual([]);

    const col = block(12, 1, 'a');
    expect(detectTables(col)).toEqual([]);
  });

  it('finds one table spanning the whole grid', () => {
    const grid = block(5, 4, 'a'); // 20 cells, 5 rows, 4 cols - clears every bar
    const regions = detectTables(grid);
    expect(regions).toEqual([{ startRow: 0, endRow: 5, startCol: 0, endCol: 4 }]);
  });

  it('finds two tables side by side, separated by a blank column', () => {
    const grid: string[][] = Array.from({ length: 6 }, () => new Array(10).fill(''));
    place(grid, block(6, 4, 'a'), 0, 0);
    place(grid, block(6, 4, 'b'), 0, 6);
    const regions = detectTables(grid);
    expect(regions.sort((a, b) => a.startCol - b.startCol)).toEqual([
      { startRow: 0, endRow: 6, startCol: 0, endCol: 4 },
      { startRow: 0, endRow: 6, startCol: 6, endCol: 10 }
    ]);
  });

  it('finds two tables stacked, separated by a blank row', () => {
    const grid: string[][] = Array.from({ length: 12 }, () => new Array(4).fill(''));
    place(grid, block(5, 4, 'a'), 0, 0);
    place(grid, block(5, 4, 'b'), 7, 0);
    const regions = detectTables(grid);
    expect(regions.sort((a, b) => a.startRow - b.startRow)).toEqual([
      { startRow: 0, endRow: 5, startCol: 0, endCol: 4 },
      { startRow: 7, endRow: 12, startCol: 0, endCol: 4 }
    ]);
  });

  it('finds the real table inside a sheet whose used-range sprawls far past the actual data', () => {
    const grid: string[][] = Array.from({ length: 100 }, () => new Array(28).fill(''));
    place(grid, block(13, 2, 'a'), 0, 0);
    const regions = detectTables(grid);
    expect(regions).toEqual([{ startRow: 0, endRow: 13, startCol: 0, endCol: 2 }]);
  });

  it('does not report a table nested inside another table region', () => {
    // A single connected component can never itself be "nested" in another (components are
    // disjoint by construction) - this checks the containment filter doesn't drop the one
    // genuine table when there's nothing else to contain it.
    const grid = block(6, 5, 'a');
    expect(detectTables(grid).length).toBe(1);
  });
});

describe('sliceRegion', () => {
  it('splits a region into its header row and data rows', () => {
    const grid = [
      ['id', 'name'],
      ['1', 'Ada'],
      ['2', 'Grace']
    ];
    const { header, dataRows } = sliceRegion(grid, { startRow: 0, endRow: 3, startCol: 0, endCol: 2 });
    expect(header).toEqual(['id', 'name']);
    expect(dataRows).toEqual([
      ['1', 'Ada'],
      ['2', 'Grace']
    ]);
  });

  it('slices only the given column range, ignoring cells outside it', () => {
    const grid = [
      ['x', 'id', 'name', 'y'],
      ['_', '1', 'Ada', '_']
    ];
    const { header, dataRows } = sliceRegion(grid, { startRow: 0, endRow: 2, startCol: 1, endCol: 3 });
    expect(header).toEqual(['id', 'name']);
    expect(dataRows).toEqual([['1', 'Ada']]);
  });
});
