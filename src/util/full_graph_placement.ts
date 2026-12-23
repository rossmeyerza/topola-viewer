import type {MeasuredNode} from 'topola/core';
import type {
  FullGraphPlan,
  FullGraphSpacing,
  PlanBlock,
} from './full_graph_layout';

/** Sweeps over the rows. More give shorter links, but take longer. */
const SWEEPS = 30;
/** The gap between parts of the tree that are not connected. */
const COMPONENT_GAP = 90;
/** The length of link that is as bad as one crossing. */
const CROSSING_COST = 300;
/** The pull of a block without relatives in the rows that are looked at. */
const LOOSE_WEIGHT = 0.01;

interface BlockLink {
  /** The block at the other end. */
  other: Box;
  /** Where the link attaches, from the left edge of each block. */
  ownOffset: number;
  otherOffset: number;
}

/** A block with its size and its links to the rows above and below. */
interface Box {
  row: number;
  x: number;
  width: number;
  offsets: Map<string, number>;
  up: BlockLink[];
  down: BlockLink[];
}

function createBox(
  block: PlanBlock,
  measured: Map<string, MeasuredNode>,
  gap: number,
): Box {
  const offsets = new Map<string, number>();
  let width = 0;
  for (const id of block.nodeIds) {
    const extents = measured.get(id)?.extents;
    offsets.set(id, width + (extents?.acrossBefore ?? 0));
    width += (extents?.acrossBefore ?? 0) + (extents?.acrossAfter ?? 0) + gap;
  }
  width -= gap;
  return {row: block.row, x: 0, width, offsets, up: [], down: []};
}

function connectBoxes(
  plan: FullGraphPlan,
  measured: Map<string, MeasuredNode>,
  boxOf: Map<string, Box>,
) {
  for (const link of plan.links) {
    const from = boxOf.get(link.fromNodeId);
    const to = boxOf.get(link.toNodeId);
    if (link.kind !== 'parentChild' || !from || !to || from.row >= to.row) {
      continue;
    }
    const offset = (box: Box, id: string, slot: 'from' | 'to') =>
      (box.offsets.get(id) ?? 0) +
      (measured.get(id)?.anchors[slot === 'from' ? link.fromSlot : link.toSlot]
        .across ?? 0);
    const fromOffset = offset(from, link.fromNodeId, 'from');
    const toOffset = offset(to, link.toNodeId, 'to');
    from.down.push({other: to, ownOffset: fromOffset, otherOffset: toOffset});
    to.up.push({other: from, ownOffset: toOffset, otherOffset: fromOffset});
  }
}

/** Returns where the links would like the left edge of a block to be. */
function wantedX(links: BlockLink[], fallback: number): number {
  if (links.length === 0) {
    return fallback;
  }
  const sum = links.reduce(
    (total, {other, ownOffset, otherOffset}) =>
      total + other.x + otherOffset - ownOffset,
    0,
  );
  return sum / links.length;
}

/**
 * Places the boxes of a row, in the order given, as near as possible to where
 * they want to be without overlaps. Boxes that would overlap join a group,
 * and each group takes the weighted mean of what its boxes want.
 */
export function placeRow(
  boxes: {x: number; width: number}[],
  wanted: number[],
  weights: number[],
  gap: number,
) {
  const groups: {sum: number; weight: number; count: number}[] = [];
  const starts: number[] = [];
  let start = 0;
  boxes.forEach((box, index) => {
    starts.push(start);
    const weight = weights[index];
    let group = {sum: (wanted[index] - start) * weight, weight, count: 1};
    let last = groups[groups.length - 1];
    while (last && last.sum / last.weight > group.sum / group.weight) {
      group = {
        sum: last.sum + group.sum,
        weight: last.weight + group.weight,
        count: last.count + group.count,
      };
      groups.pop();
      last = groups[groups.length - 1];
    }
    groups.push(group);
    start += box.width + gap;
  });
  let index = 0;
  for (const {sum, weight, count} of groups) {
    for (let i = 0; i < count; i++, index++) {
      boxes[index].x = sum / weight + starts[index];
    }
  }
}

function settleRow(
  row: Box[],
  linksOf: (box: Box) => BlockLink[],
  gap: number,
) {
  placeRow(
    row,
    row.map((box) => wantedX(linksOf(box), box.x)),
    row.map((box) => linksOf(box).length || LOOSE_WEIGHT),
    gap,
  );
}

/** Orders a row by where the links of one side want its boxes to be. */
function sortRow(row: Box[], linksOf: (box: Box) => BlockLink[]) {
  const centre = new Map(
    row.map((box) => [box, wantedX(linksOf(box), box.x) + box.width / 2]),
  );
  row.sort((a, b) => (centre.get(a) ?? 0) - (centre.get(b) ?? 0));
}

/** Counts how often the links of `left` cross those of `right`. */
function crossings(left: BlockLink[], right: BlockLink[]): number {
  let count = 0;
  for (const a of left) {
    for (const b of right) {
      if (a.other.x + a.otherOffset > b.other.x + b.otherOffset) {
        count++;
      }
    }
  }
  return count;
}

/** Swaps neighbours in a row as long as that removes crossings. */
function swapNeighbours(row: Box[], gap: number) {
  let improved = true;
  for (let pass = 0; improved && pass < row.length; pass++) {
    improved = false;
    for (let i = 0; i + 1 < row.length; i++) {
      const [a, b] = [row[i], row[i + 1]];
      const now = crossings(a.up, b.up) + crossings(a.down, b.down);
      const swapped = crossings(b.up, a.up) + crossings(b.down, a.down);
      if (swapped < now) {
        row[i] = b;
        row[i + 1] = a;
        b.x = a.x;
        a.x = b.x + b.width + gap;
        improved = true;
      }
    }
  }
}

function countCrossings(rows: Box[][]): number {
  let total = 0;
  for (const row of rows) {
    row.forEach((box, index) => {
      for (const right of row.slice(index + 1)) {
        total += crossings(box.down, right.down);
      }
    });
  }
  return total;
}

function linkLength(rows: Box[][]): number {
  let total = 0;
  for (const box of rows.flat()) {
    for (const {other, ownOffset, otherOffset} of box.down) {
      total += Math.abs(box.x + ownOffset - other.x - otherOffset);
    }
  }
  return total;
}

/** Lets every row settle between its parents and its children. */
function straighten(rows: Box[][], gap: number) {
  for (let pass = 0; pass < 12; pass++) {
    const order = pass % 2 === 0 ? rows : [...rows].reverse();
    order.forEach((row) =>
      settleRow(row, (box) => [...box.up, ...box.down], gap),
    );
  }
}

/** Finds an order of the rows with few crossings, and places the boxes. */
function placeComponent(rows: Box[][], gap: number) {
  rows.forEach((row) =>
    placeRow(
      row,
      row.map(() => 0),
      row.map(() => 1),
      gap,
    ),
  );
  let best = rows.map((row) => [...row]);
  let bestX = new Map(rows.flat().map((box) => [box, box.x]));
  let bestCost = Infinity;
  for (let sweep = 0; sweep < SWEEPS; sweep++) {
    const down = sweep % 2 === 0;
    const side = (box: Box) => (down ? box.up : box.down);
    for (const row of down ? rows : [...rows].reverse()) {
      sortRow(row, side);
      settleRow(row, side, gap);
    }
    rows.forEach((row) => {
      swapNeighbours(row, gap);
      settleRow(row, side, gap);
    });
    const saved = new Map(rows.flat().map((box) => [box, box.x]));
    straighten(rows, gap);
    const cost = linkLength(rows) + countCrossings(rows) * CROSSING_COST;
    if (cost < bestCost) {
      bestCost = cost;
      best = rows.map((row) => [...row]);
      bestX = new Map(rows.flat().map((box) => [box, box.x]));
    }
    saved.forEach((x, box) => (box.x = x));
  }
  best.forEach((row, index) => (rows[index] = row));
  bestX.forEach((x, box) => (box.x = x));
}

/** Returns the horizontal place of every node, and the width of the chart. */
export function orderAndPlaceBlocks(
  plan: FullGraphPlan,
  measured: Map<string, MeasuredNode>,
  spacing: FullGraphSpacing,
): {x: Map<string, number>; width: number} {
  const gap = spacing.siblingSpacing;
  const boxOf = new Map<string, Box>();
  const components: Box[][][] = plan.components.map(() => []);
  for (const block of plan.blocks) {
    const box = createBox(block, measured, gap);
    block.nodeIds.forEach((id) => boxOf.set(id, box));
    (components[block.component][block.row] ??= []).push(box);
  }
  connectBoxes(plan, measured, boxOf);

  let left = spacing.margin;
  for (const sparseRows of components) {
    // An unlinked part can start below row 0.
    const rows = sparseRows.filter((row) => row !== undefined);
    placeComponent(rows, gap);
    const boxes = rows.flat();
    const min = boxes.reduce((v, box) => Math.min(v, box.x), Infinity);
    const max = boxes.reduce((v, box) => Math.max(v, box.x + box.width), min);
    boxes.forEach((box) => (box.x += left - min));
    left += max - min + COMPONENT_GAP;
  }
  const x = new Map<string, number>();
  boxOf.forEach((box, id) => x.set(id, box.x + (box.offsets.get(id) ?? 0)));
  return {x, width: Math.max(0, left - COMPONENT_GAP) + spacing.margin};
}
