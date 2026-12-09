(() => {
  'use strict';

  const maxTextLength = 800_000;
  const maxLines = 12_000;
  const maxSearchSteps = 2_000_000;
  const maxDisplayRows = 1_500;
  const maxDisplayCharacters = 150_000;
  const maxLinePreview = 8_000;
  const contextLines = 3;

  function splitLines(text) {
    if (!text) return [];
    const lines = text.split('\n');
    if (text.endsWith('\n')) lines.pop();
    return lines;
  }

  function backtrack(trace, x, y) {
    const steps = [];
    for (let distance = trace.length - 1; distance > 0; distance--) {
      const diagonal = x - y;
      const index = (diagonal + distance) / 2;
      const previous = trace[distance - 1];
      const added = index === 0 || (index !== distance && previous[index - 1] < previous[index]);
      const previousX = previous[added ? index : index - 1];
      const previousDiagonal = diagonal + (added ? 1 : -1);
      const previousY = previousX - previousDiagonal;
      while (x > previousX && y > previousY) {
        steps.push('same');
        x--;
        y--;
      }
      steps.push(added ? 'add' : 'remove');
      x = previousX;
      y = previousY;
    }
    while (x-- > 0) steps.push('same');
    return steps.reverse();
  }

  // Each row of the Myers search records the furthest point on each diagonal.
  // Budget both searches and matching steps to bound work on unrelated texts.
  function editSteps(before, after) {
    if (!before.length) return Array(after.length).fill('add');
    if (!after.length) return Array(before.length).fill('remove');
    const trace = [];
    let budget = maxSearchSteps;
    for (let distance = 0; distance <= before.length + after.length; distance++) {
      const diagonals = new Int32Array(distance + 1);
      const previous = trace[distance - 1];
      trace.push(diagonals);
      for (let index = 0; index <= distance; index++) {
        if (--budget < 0) return null;
        const diagonal = 2 * index - distance;
        let x = 0;
        if (previous) {
          const added = index === 0 || (index !== distance && previous[index - 1] < previous[index]);
          x = added ? previous[index] : previous[index - 1] + 1;
        }
        let y = x - diagonal;
        while (x < before.length && y < after.length && before[x] === after[y]) {
          if (--budget < 0) return null;
          x++;
          y++;
        }
        diagonals[index] = x;
        if (x >= before.length && y >= after.length) return backtrack(trace, before.length, after.length);
      }
    }
    return null;
  }

  function comparisonSteps(before, after) {
    let prefix = 0;
    let suffix = 0;
    const length = Math.min(before.length, after.length);
    while (prefix < length && before[prefix] === after[prefix]) prefix++;
    while (prefix + suffix < length && before[before.length - 1 - suffix] === after[after.length - 1 - suffix]) suffix++;
    const changes = editSteps(before.slice(prefix, before.length - suffix), after.slice(prefix, after.length - suffix));
    return changes && [...Array(prefix).fill('same'), ...changes, ...Array(suffix).fill('same')];
  }

  function displayRows(rows) {
    const context = [];
    for (let index = 0; index < rows.length;) {
      if (rows[index].kind !== 'same') {
        context.push(rows[index++]);
        continue;
      }
      let end = index + 1;
      while (rows[end]?.kind === 'same') end++;
      const startGap = index + (index === 0 ? 0 : contextLines);
      const endGap = end - (end === rows.length ? 0 : contextLines);
      if (startGap < endGap) {
        context.push(...rows.slice(index, startGap), { kind: 'gap', count: endGap - startGap }, ...rows.slice(endGap, end));
      } else {
        context.push(...rows.slice(index, end));
      }
      index = end;
    }

    const visible = [];
    let remaining = maxDisplayCharacters;
    let truncated = false;
    for (const row of context) {
      if (visible.length === maxDisplayRows || remaining === 0) {
        truncated = true;
        break;
      }
      const length = row.text?.length || 0;
      const limit = Math.min(remaining, maxLinePreview);
      remaining -= Math.min(length, limit);
      if (length > limit) {
        const chars = row.text.slice(0, limit).replace(/[\uD800-\uDBFF]$/, '');
        visible.push({ ...row, text: chars + '…' });
        truncated = true;
      } else {
        visible.push(row);
      }
    }
    return { rows: visible, truncated };
  }

  function compare(before, after) {
    if (before === after) return { rows: [], added: 0, removed: 0, newline: 'same' };
    if (Math.max(before.length, after.length) > maxTextLength) return { tooLarge: true };
    const oldLines = splitLines(before);
    const newLines = splitLines(after);
    if (Math.max(oldLines.length, newLines.length) > maxLines) return { tooLarge: true };
    const steps = comparisonSteps(oldLines, newLines);
    if (!steps) return { tooLarge: true };

    let previous = 0;
    let current = 0;
    let removed = 0;
    let added = 0;
    const rows = steps.map((kind) => {
      if (kind === 'remove') {
        removed++;
        return { kind, previous: ++previous, text: oldLines[previous - 1] };
      }
      if (kind === 'add') {
        added++;
        return { kind, current: ++current, text: newLines[current - 1] };
      }
      return { kind, previous: ++previous, current: ++current, text: newLines[current - 1] };
    });
    let newline = 'same';
    if (before.endsWith('\n') !== after.endsWith('\n')) newline = after.endsWith('\n') ? 'added' : 'removed';
    return { ...(added || removed ? displayRows(rows) : { rows: [] }), added, removed, newline };
  }

  window.tsuzuriHistoryDiff = { compare };
})();
