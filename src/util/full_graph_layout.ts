import type {
  LayoutLink,
  LayoutNode,
  MeasuredNode,
  SizeNodeInput,
} from 'topola/core';
import type {FamilyRecord, ModelData, PersonRecord} from 'topola/model';
import {orderAndPlaceBlocks} from './full_graph_placement';

/** A person or a couple with their family box, as Topola draws them. */
export interface PlanNode extends SizeNodeInput {
  row: number;
}

/** Nodes that stay next to each other: a couple and their other partners. */
export interface PlanBlock {
  row: number;
  component: number;
  nodeIds: string[];
}

/** Who goes in which node, row and block. It does not depend on sizes. */
export interface FullGraphPlan {
  nodes: Map<string, PlanNode>;
  blocks: PlanBlock[];
  links: LayoutLink[];
  nodeOfPerson: Map<string, string>;
  /** Connected parts of the tree, the largest first. */
  components: string[][];
  rowCount: number;
}

export interface FullGraphSpacing {
  siblingSpacing: number;
  generationSpacing: number;
  margin: number;
}

export interface PlacedFullGraph {
  size: [number, number];
  /** Nodes in the coordinates of the chart, from its top left corner. */
  nodes: LayoutNode[];
  /** The height of the horizontal part of each parent-child link. */
  laneY: Map<string, number>;
}

/** The least distance between two horizontal link parts that overlap. */
const LANE_SPACING = 8;
/** How far a link to a partner further away steps above the boxes. */
const HOP_OFFSET = 6;

interface Relations {
  people: Map<string, PersonRecord>;
  parents: Map<string, string[]>;
  children: Map<string, string[]>;
  spouses: Map<string, string[]>;
}

function birthYear(person: PersonRecord | undefined): number | undefined {
  const birth = person?.birth;
  return (
    birth?.date?.year ??
    birth?.dateRange?.from?.year ??
    birth?.dateRange?.to?.year
  );
}

function partnersOf(fam: FamilyRecord, people: Map<string, unknown>): string[] {
  return [fam.husb, fam.wife].filter(
    (id, index, all): id is string =>
      id !== undefined && people.has(id) && all.indexOf(id) === index,
  );
}

function childrenOf(fam: FamilyRecord, people: Map<string, unknown>): string[] {
  return [...new Set(fam.children ?? [])].filter((id) => people.has(id));
}

function buildRelations(data: ModelData): Relations {
  const people = new Map(data.indis.map((p) => [p.id, p]));
  const emptyLists = () =>
    new Map(data.indis.map((p): [string, string[]] => [p.id, []]));
  const relations = {
    people,
    parents: emptyLists(),
    children: emptyLists(),
    spouses: emptyLists(),
  };
  const add = (map: Map<string, string[]>, from: string, to: string) => {
    const list = map.get(from);
    if (from !== to && list && !list.includes(to)) {
      list.push(to);
    }
  };
  for (const fam of data.fams) {
    const partners = partnersOf(fam, people);
    for (const a of partners) {
      partners.forEach((b) => add(relations.spouses, a, b));
      for (const child of childrenOf(fam, people)) {
        add(relations.children, a, child);
        add(relations.parents, child, a);
      }
    }
  }
  return relations;
}

function findComponents({people, parents, children, spouses}: Relations) {
  const seen = new Set<string>();
  const components: string[][] = [];
  for (const start of people.keys()) {
    if (seen.has(start)) {
      continue;
    }
    seen.add(start);
    const component = [start];
    // The loop also visits the people that it adds to the end of the list.
    for (const id of component) {
      for (const map of [parents, spouses, children]) {
        for (const next of map.get(id) ?? []) {
          if (!seen.has(next)) {
            seen.add(next);
            component.push(next);
          }
        }
      }
    }
    components.push(component);
  }
  return components.sort((a, b) => b.length - a.length);
}

/** Returns the connected parts of the tree, the largest first. */
export function getTreeComponents(data: ModelData): string[][] {
  return findComponents(buildRelations(data));
}

/** Gives rows to the people of a component, counted from its first person. */
function assignRows(
  component: string[],
  relations: Relations,
  rows: Map<string, number>,
) {
  rows.set(component[0], 0);
  const queue = [component[0]];
  for (const id of queue) {
    const row = rows.get(id) ?? 0;
    const steps: [Map<string, string[]>, number][] = [
      [relations.parents, -1],
      [relations.spouses, 0],
      [relations.children, 1],
    ];
    for (const [map, step] of steps) {
      for (const next of map.get(id) ?? []) {
        if (!rows.has(next)) {
          rows.set(next, row + step);
          queue.push(next);
        }
      }
    }
  }
  // A marriage between generations can leave a child level with a parent. Move
  // such children down. The limit stops the loop when the data has a cycle.
  for (let pass = 0; pass < 6; pass++) {
    for (const id of component) {
      for (const parent of relations.parents.get(id) ?? []) {
        const below = (rows.get(parent) ?? 0) + 1;
        if ((rows.get(id) ?? 0) < below) {
          rows.set(id, below);
        }
      }
    }
  }
}

/** Moves an unlinked component to the rows of the people born at that time. */
function alignByBirthYear(
  component: string[],
  main: string[],
  people: Map<string, PersonRecord>,
  rows: Map<string, number>,
) {
  const known = component.find((id) => birthYear(people.get(id)) !== undefined);
  const year = known === undefined ? undefined : birthYear(people.get(known));
  if (known === undefined || year === undefined) {
    return;
  }
  let nearest: string | undefined;
  let nearestGap = Infinity;
  for (const id of main) {
    const gap = Math.abs((birthYear(people.get(id)) ?? Infinity) - year);
    if (gap < nearestGap) {
      nearest = id;
      nearestGap = gap;
    }
  }
  if (nearest) {
    const shift = (rows.get(nearest) ?? 0) - (rows.get(known) ?? 0);
    component.forEach((id) => rows.set(id, (rows.get(id) ?? 0) + shift));
  }
}

function computeRows(components: string[][], relations: Relations) {
  const rows = new Map<string, number>();
  components.forEach((component, index) => {
    assignRows(component, relations, rows);
    if (index > 0) {
      alignByBirthYear(component, components[0], relations.people, rows);
    }
  });
  let first = Infinity;
  rows.forEach((row) => (first = Math.min(first, row)));
  rows.forEach((row, id) => rows.set(id, row - first));
  return rows;
}

/** Puts the people into nodes and blocks. Everyone gets exactly one place. */
class PlanBuilder {
  readonly nodes = new Map<string, PlanNode>();
  readonly blocks: PlanBlock[] = [];
  readonly links: LayoutLink[] = [];
  readonly nodeOfPerson = new Map<string, string>();
  private readonly familiesOf = new Map<string, FamilyRecord[]>();

  constructor(
    private readonly data: ModelData,
    private readonly people: Map<string, PersonRecord>,
    private readonly rows: Map<string, number>,
  ) {
    for (const fam of data.fams) {
      for (const id of partnersOf(fam, people)) {
        this.familiesOf.set(id, [...(this.familiesOf.get(id) ?? []), fam]);
      }
    }
  }

  private addNode(people: string[], familyId?: string): PlanNode {
    const [indiId, spouseId] = people;
    const row = this.rows.get(indiId) ?? 0;
    const node: PlanNode = {
      nodeId: familyId ?? indiId,
      rowId: String(row),
      row,
      generation: row,
      isRoot: false,
      indiId,
      spouseId,
      familyId,
    };
    this.nodes.set(node.nodeId, node);
    people.forEach((id) => this.nodeOfPerson.set(id, node.nodeId));
    return node;
  }

  /** Returns the partner that a family can still draw next to `id`. */
  private freePartner(id: string, fam: FamilyRecord): string | undefined {
    return partnersOf(fam, this.people).find(
      (other) =>
        other !== id &&
        !this.nodeOfPerson.has(other) &&
        this.rows.get(other) === this.rows.get(id),
    );
  }

  /** Adds a person, their partners, and the other partners of those. */
  addBlock(id: string, component: number) {
    if (this.nodeOfPerson.has(id)) {
      return;
    }
    const families = this.familiesOf.get(id) ?? [];
    const fam = families.find((f) => this.freePartner(id, f));
    const partner = fam && this.freePartner(id, fam);
    const first = partner
      ? this.addNode(
          fam?.husb === partner ? [partner, id] : [id, partner],
          fam?.id,
        )
      : this.addNode([id]);
    const nodeIds = [first.nodeId];
    if (partner) {
      this.addOtherPartners(first.indiId, nodeIds, 'left');
      this.addOtherPartners(first.spouseId, nodeIds, 'right');
    }
    this.blocks.push({row: first.row, component, nodeIds});
  }

  private addOtherPartners(
    id: string | undefined,
    nodeIds: string[],
    side: 'left' | 'right',
  ) {
    if (!id) {
      return;
    }
    for (const fam of this.familiesOf.get(id) ?? []) {
      const partner = this.freePartner(id, fam);
      if (partner) {
        const {nodeId} = this.addNode([partner], fam.id);
        if (side === 'left') {
          nodeIds.unshift(nodeId);
        } else {
          nodeIds.push(nodeId);
        }
        this.addOtherPartners(partner, nodeIds, side);
      }
    }
  }

  private slotOf(id: string): 'indiParents' | 'spouseParents' {
    const node = this.nodes.get(this.nodeOfPerson.get(id) ?? '');
    return node?.spouseId === id ? 'spouseParents' : 'indiParents';
  }

  /** Returns the node that the children of a family hang from. */
  private familyNode(fam: FamilyRecord): string | undefined {
    if (this.nodes.has(fam.id)) {
      return fam.id;
    }
    const lowest = partnersOf(fam, this.people).sort(
      (a, b) => (this.rows.get(b) ?? 0) - (this.rows.get(a) ?? 0),
    )[0];
    const node = this.nodes.get(this.nodeOfPerson.get(lowest) ?? '');
    if (node && !node.familyId) {
      node.familyId = fam.id;
    }
    return node?.nodeId;
  }

  private addMarriageLink(fam: FamilyRecord) {
    const [a, b] = partnersOf(fam, this.people);
    const from = this.nodeOfPerson.get(a);
    const to = this.nodeOfPerson.get(b);
    if (!from || !to || from === to) {
      return;
    }
    this.links.push({
      id: `marriage:${fam.id}`,
      kind: 'additionalMarriage',
      fromNodeId: from,
      fromSlot: this.slotOf(a),
      toNodeId: to,
      toSlot: this.slotOf(b),
      ...(this.areNeighbours(from, to) ? {} : {hopOffset: HOP_OFFSET}),
    });
  }

  private areNeighbours(a: string, b: string): boolean {
    return this.blocks.some(({nodeIds}) => {
      const index = nodeIds.indexOf(a);
      return index >= 0 && Math.abs(nodeIds.indexOf(b) - index) === 1;
    });
  }

  addLinks() {
    for (const fam of this.data.fams) {
      const from = this.familyNode(fam);
      if (!from) {
        continue;
      }
      this.addMarriageLink(fam);
      for (const child of childrenOf(fam, this.people)) {
        this.links.push({
          id: `child:${fam.id}>${child}`,
          kind: 'parentChild',
          fromNodeId: from,
          fromSlot: 'children',
          toNodeId: this.nodeOfPerson.get(child) as string,
          toSlot: this.slotOf(child),
          childIndiId: child,
        });
      }
    }
  }
}

/** Decides the row, the couple and the links of every person in the data. */
export function planFullGraph(data: ModelData): FullGraphPlan {
  const relations = buildRelations(data);
  const components = findComponents(relations);
  const rows = computeRows(components, relations);
  const builder = new PlanBuilder(data, relations.people, rows);
  components.forEach((component, index) =>
    component.forEach((id) => builder.addBlock(id, index)),
  );
  builder.addLinks();
  return {
    nodes: builder.nodes,
    blocks: builder.blocks,
    links: builder.links,
    nodeOfPerson: builder.nodeOfPerson,
    components,
    rowCount: [...rows.values()].reduce((a, b) => Math.max(a, b + 1), 0),
  };
}

function toLayoutNode(
  node: PlanNode,
  measured: MeasuredNode,
  x: number,
  y: number,
): LayoutNode {
  const {extents} = measured;
  const point = ({along, across}: {along: number; across: number}) => ({
    x: across,
    y: along,
  });
  const anchors = {
    indiParents: point(measured.anchors.indiParents),
    spouseParents: point(measured.anchors.spouseParents),
    children: point(measured.anchors.children),
  };
  return {
    id: node.nodeId,
    generation: node.generation,
    isRoot: node.isRoot,
    indiId: node.indiId,
    spouseId: node.spouseId,
    familyId: node.familyId,
    x,
    y,
    bounds: {
      x: -extents.acrossBefore,
      y: -extents.alongBefore,
      width: extents.acrossBefore + extents.acrossAfter,
      height: extents.alongBefore + extents.alongAfter,
    },
    extents,
    anchors,
    expanderAnchors: anchors,
    expanders: {},
    regions: measured.regions,
  };
}

interface Lanes {
  /** The lane of each family node that has children, counted from the top. */
  laneOf: Map<string, number>;
  countOfRow: Map<number, number>;
}

/** Gives families of one row whose link lines overlap a height of their own. */
function assignLanes(
  plan: FullGraphPlan,
  measured: Map<string, MeasuredNode>,
  x: Map<string, number>,
): Lanes {
  const spans = new Map<string, [number, number]>();
  for (const link of plan.links) {
    if (link.kind === 'parentChild') {
      const [from, to] = [
        [link.fromNodeId, link.fromSlot] as const,
        [link.toNodeId, link.toSlot] as const,
      ].map(
        ([id, slot]) =>
          (x.get(id) ?? 0) + (measured.get(id)?.anchors[slot].across ?? 0),
      );
      const [low, high] = spans.get(link.fromNodeId) ?? [from, from];
      spans.set(link.fromNodeId, [Math.min(low, to), Math.max(high, to)]);
    }
  }
  const laneEnds = new Map<number, number[]>();
  const laneOf = new Map<string, number>();
  const sorted = [...spans].sort((a, b) => a[1][0] - b[1][0]);
  for (const [id, [low, high]] of sorted) {
    const row = plan.nodes.get(id)?.row ?? 0;
    const ends = laneEnds.get(row) ?? [];
    laneEnds.set(row, ends);
    const free = ends.findIndex((end) => end + LANE_SPACING < low);
    const lane = free >= 0 ? free : ends.length;
    ends[lane] = high;
    laneOf.set(id, lane);
  }
  return {
    laneOf,
    countOfRow: new Map([...laneEnds].map(([row, e]) => [row, e.length])),
  };
}

/** Returns the height of the seam, and of the lower edge, of every row. */
function placeRows(
  plan: FullGraphPlan,
  measured: Map<string, MeasuredNode>,
  lanes: Lanes,
  spacing: FullGraphSpacing,
) {
  const above = new Array<number>(plan.rowCount).fill(0);
  const below = new Array<number>(plan.rowCount).fill(0);
  for (const {nodeId, row} of plan.nodes.values()) {
    const extents = measured.get(nodeId)?.extents;
    above[row] = Math.max(above[row], extents?.alongBefore ?? 0);
    below[row] = Math.max(below[row], extents?.alongAfter ?? 0);
  }
  const seams: number[] = [];
  const edges: number[] = [];
  const gaps: number[] = [];
  let top = spacing.margin;
  for (let row = 0; row < plan.rowCount; row++) {
    seams.push(top + above[row]);
    edges.push(seams[row] + below[row]);
    const laneCount = lanes.countOfRow.get(row) ?? 0;
    gaps.push(
      Math.max(spacing.generationSpacing, (laneCount + 1) * LANE_SPACING),
    );
    top = edges[row] + gaps[row];
  }
  const height = (edges[edges.length - 1] ?? 0) + spacing.margin;
  return {seams, edges, gaps, height};
}

/** Gives every node of the plan its place, from the sizes Topola measured. */
export function placeFullGraph(
  plan: FullGraphPlan,
  measured: Map<string, MeasuredNode>,
  spacing: FullGraphSpacing,
): PlacedFullGraph {
  const {x, width} = orderAndPlaceBlocks(plan, measured, spacing);
  const lanes = assignLanes(plan, measured, x);
  const rows = placeRows(plan, measured, lanes, spacing);
  const nodes: LayoutNode[] = [];
  for (const node of plan.nodes.values()) {
    const size = measured.get(node.nodeId);
    if (size) {
      const nodeX = x.get(node.nodeId) ?? 0;
      nodes.push(toLayoutNode(node, size, nodeX, rows.seams[node.row]));
    }
  }
  const laneY = new Map<string, number>();
  for (const {id, kind, fromNodeId} of plan.links) {
    const row = plan.nodes.get(fromNodeId)?.row ?? 0;
    if (kind === 'parentChild') {
      const share =
        ((lanes.laneOf.get(fromNodeId) ?? 0) + 1) /
        ((lanes.countOfRow.get(row) ?? 1) + 1);
      laneY.set(id, rows.edges[row] + rows.gaps[row] * share);
    }
  }
  return {size: [width, rows.height], nodes, laneY};
}
