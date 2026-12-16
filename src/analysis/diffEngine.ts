export type DiffRowKind = 'unchanged' | 'added' | 'removed' | 'modified';

export interface SideBySideDiffRow {
  kind: DiffRowKind;
  leftLineNumber: number | null;
  rightLineNumber: number | null;
  leftText: string;
  rightText: string;
}

export interface DiffResult {
  rows: SideBySideDiffRow[];
  addedCount: number;
  removedCount: number;
  modifiedCount: number;
  unchangedCount: number;
}

/**
 * Computes a deterministic line-by-line LCS diff and pairs consecutive
 * remove+add hunks into side-by-side 'modified' rows for clean visual comparison.
 */
export function computeSideBySideDiff(leftSource: string, rightSource: string): DiffResult {
  const leftLines = leftSource.replace(/\r\n/g, '\n').split('\n');
  const rightLines = rightSource.replace(/\r\n/g, '\n').split('\n');

  const m = leftLines.length;
  const n = rightLines.length;

  // DP table for Longest Common Subsequence
  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(n + 1).fill(0)
  );

  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      if (leftLines[i] === rightLines[j]) {
        dp[i][j] = 1 + dp[i + 1][j + 1];
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  // Reconstruct raw edit operations
  type RawOp =
    | { type: 'equal'; leftIdx: number; rightIdx: number }
    | { type: 'remove'; leftIdx: number }
    | { type: 'add'; rightIdx: number };

  const ops: RawOp[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (leftLines[i] === rightLines[j]) {
      ops.push({ type: 'equal', leftIdx: i, rightIdx: j });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      ops.push({ type: 'remove', leftIdx: i });
      i += 1;
    } else {
      ops.push({ type: 'add', rightIdx: j });
      j += 1;
    }
  }
  while (i < m) {
    ops.push({ type: 'remove', leftIdx: i });
    i += 1;
  }
  while (j < n) {
    ops.push({ type: 'add', rightIdx: j });
    j += 1;
  }

  // Group adjacent removes + adds into side-by-side modified pairs
  const rows: SideBySideDiffRow[] = [];
  let addedCount = 0;
  let removedCount = 0;
  let modifiedCount = 0;
  let unchangedCount = 0;

  let k = 0;
  while (k < ops.length) {
    const op = ops[k];
    if (op.type === 'equal') {
      rows.push({
        kind: 'unchanged',
        leftLineNumber: op.leftIdx + 1,
        rightLineNumber: op.rightIdx + 1,
        leftText: leftLines[op.leftIdx],
        rightText: rightLines[op.rightIdx],
      });
      unchangedCount += 1;
      k += 1;
      continue;
    }

    const removes: number[] = [];
    const adds: number[] = [];
    while (k < ops.length && ops[k].type !== 'equal') {
      const current = ops[k];
      if (current.type === 'remove') {
        removes.push(current.leftIdx);
      } else if (current.type === 'add') {
        adds.push(current.rightIdx);
      }
      k += 1;
    }

    const pairLen = Math.max(removes.length, adds.length);
    for (let p = 0; p < pairLen; p += 1) {
      const hasLeft = p < removes.length;
      const hasRight = p < adds.length;
      if (hasLeft && hasRight) {
        rows.push({
          kind: 'modified',
          leftLineNumber: removes[p] + 1,
          rightLineNumber: adds[p] + 1,
          leftText: leftLines[removes[p]],
          rightText: rightLines[adds[p]],
        });
        modifiedCount += 1;
      } else if (hasLeft) {
        rows.push({
          kind: 'removed',
          leftLineNumber: removes[p] + 1,
          rightLineNumber: null,
          leftText: leftLines[removes[p]],
          rightText: '',
        });
        removedCount += 1;
      } else if (hasRight) {
        rows.push({
          kind: 'added',
          leftLineNumber: null,
          rightLineNumber: adds[p] + 1,
          leftText: '',
          rightText: rightLines[adds[p]],
        });
        addedCount += 1;
      }
    }
  }

  return {
    rows,
    addedCount,
    removedCount,
    modifiedCount,
    unchangedCount,
  };
}
