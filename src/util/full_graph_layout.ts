import type {ModelData, PersonRecord} from 'topola/model';

export interface FullGraphNode {
  id: string;
  name: string;
  firstLine: string;
  secondLine: string;
  years: string;
  sex?: string;
  gen: number;
  componentIndex: number;
  x: number;
  y: number;
  width: number;
  height: number;
  birthYear?: number;
}

export interface FullGraphEdge {
  key: string;
  kind: 'parentChild' | 'marriage' | 'extraMarriage';
  fromId: string;
  toId: string;
  path: string;
}

export interface GenerationBand {
  gen: number;
  y: number;
  height: number;
  count: number;
  minYear?: number;
  maxYear?: number;
}

export interface FullGraphLayout {
  nodes: FullGraphNode[];
  edges: FullGraphEdge[];
  bands: GenerationBand[];
  width: number;
  height: number;
  componentSizes: number[];
  adjacency: Map<string, Set<string>>;
}

const CARD_W = 148;
const CARD_H = 54;
const SPOUSE_GAP = 14;
const UNIT_GAP = 22;
const ROW_GAP = 72;
const COMP_GAP = 84;
const PAD_X = 76;
const PAD_TOP = 64;
const PAD_BOTTOM = 64;

function getYear(p: PersonRecord, kind: 'birth' | 'death'): number | undefined {
  const ev = p[kind];
  return ev?.date?.year ?? ev?.dateRange?.from?.year ?? ev?.dateRange?.to?.year;
}

function formatYears(p: PersonRecord): string {
  const b = getYear(p, 'birth');
  const d = getYear(p, 'death');
  if (b !== undefined && d !== undefined) {
    return `${b} – ${d}`;
  }
  if (b !== undefined) {
    return `b. ${b}`;
  }
  if (d !== undefined) {
    return `d. ${d}`;
  }
  return '';
}

function splitName(p: PersonRecord): {name: string; firstLine: string; secondLine: string} {
  const first = (p.firstName || '').trim();
  const last = (p.lastName || '').trim();
  const full = [first, last].filter(Boolean).join(' ') || p.id;
  const clip = (s: string, max: number) =>
    s.length > max ? s.slice(0, max - 1).trimEnd() + '…' : s;
  if (first && last) {
    return {name: full, firstLine: clip(first, 21), secondLine: clip(last, 21)};
  }
  return {name: full, firstLine: clip(full, 21), secondLine: ''};
}

function median(values: number[]): number | undefined {
  if (values.length === 0) {
    return undefined;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

interface LayoutUnit {
  id: string;
  members: string[];
  gen: number;
  componentIndex: number;
  x: number;
  width: number;
}

/** Computes a non-overlapping, generation-aligned full-graph layout for every person. */
export function computeFullGraphLayout(
  data: ModelData,
  anchorId?: string,
): FullGraphLayout {
  const indiMap = new Map<string, PersonRecord>();
  for (const p of data.indis) {
    indiMap.set(p.id, p);
  }
  const famMap = new Map(data.fams.map((f) => [f.id, f]));

  const parentsOf = new Map<string, string[]>();
  const childrenOf = new Map<string, string[]>();
  const spousesOf = new Map<string, string[]>();
  const adjacency = new Map<string, Set<string>>();

  for (const p of data.indis) {
    parentsOf.set(p.id, []);
    childrenOf.set(p.id, []);
    spousesOf.set(p.id, []);
    adjacency.set(p.id, new Set());
  }

  const pushUnique = (map: Map<string, string[]>, key: string, val: string) => {
    const arr = map.get(key);
    if (arr && !arr.includes(val) && key !== val) {
      arr.push(val);
    }
  };

  for (const f of data.fams) {
    const husb = f.husb && indiMap.has(f.husb) ? f.husb : undefined;
    const wife = f.wife && indiMap.has(f.wife) ? f.wife : undefined;
    if (husb && wife) {
      pushUnique(spousesOf, husb, wife);
      pushUnique(spousesOf, wife, husb);
      adjacency.get(husb)?.add(wife);
      adjacency.get(wife)?.add(husb);
    }
    for (const c of f.children || []) {
      if (!indiMap.has(c)) {
        continue;
      }
      if (husb) {
        pushUnique(parentsOf, c, husb);
        pushUnique(childrenOf, husb, c);
        adjacency.get(c)?.add(husb);
        adjacency.get(husb)?.add(c);
      }
      if (wife) {
        pushUnique(parentsOf, c, wife);
        pushUnique(childrenOf, wife, c);
        adjacency.get(c)?.add(wife);
        adjacency.get(wife)?.add(c);
      }
    }
  }

  // 1. Connected components
  const visited = new Set<string>();
  const components: string[][] = [];
  for (const p of data.indis) {
    if (visited.has(p.id)) {
      continue;
    }
    const comp: string[] = [];
    const queue = [p.id];
    visited.add(p.id);
    while (queue.length > 0) {
      const curr = queue.shift() as string;
      comp.push(curr);
      for (const nxt of adjacency.get(curr) || []) {
        if (!visited.has(nxt)) {
          visited.add(nxt);
          queue.push(nxt);
        }
      }
    }
    components.push(comp);
  }
  components.sort((a, b) => b.length - a.length);

  // 2. Assign generation row per component (BFS from anchor or oldest person)
  const genOf = new Map<string, number>();
  const compOf = new Map<string, number>();

  const assignComponentGens = (comp: string[], compIdx: number) => {
    const start =
      anchorId && comp.includes(anchorId)
        ? anchorId
        : [...comp].sort(
            (a, b) =>
              (getYear(indiMap.get(a) as PersonRecord, 'birth') ?? 9999) -
              (getYear(indiMap.get(b) as PersonRecord, 'birth') ?? 9999),
          )[0];
    genOf.set(start, 0);
    compOf.set(start, compIdx);
    const queue = [start];
    while (queue.length > 0) {
      const curr = queue.shift() as string;
      const g = genOf.get(curr) as number;
      for (const par of parentsOf.get(curr) || []) {
        if (!genOf.has(par)) {
          genOf.set(par, g - 1);
          compOf.set(par, compIdx);
          queue.push(par);
        }
      }
      for (const ch of childrenOf.get(curr) || []) {
        if (!genOf.has(ch)) {
          genOf.set(ch, g + 1);
          compOf.set(ch, compIdx);
          queue.push(ch);
        }
      }
      for (const sp of spousesOf.get(curr) || []) {
        if (!genOf.has(sp)) {
          genOf.set(sp, g);
          compOf.set(sp, compIdx);
          queue.push(sp);
        }
      }
    }

    // Refine so every parent sits strictly above their child whenever possible.
    for (let iter = 0; iter < 6; iter++) {
      let changed = false;
      for (const id of comp) {
        const pars = parentsOf.get(id) || [];
        if (pars.length === 0) {
          continue;
        }
        const maxParGen = Math.max(...pars.map((p) => genOf.get(p) as number));
        const currGen = genOf.get(id) as number;
        if (currGen <= maxParGen) {
          genOf.set(id, maxParGen + 1);
          changed = true;
        }
      }
      if (!changed) {
        break;
      }
    }
  };

  components.forEach((comp, idx) => assignComponentGens(comp, idx));

  // Align secondary components to primary component by median birth year.
  if (components.length > 1) {
    const primaryYearsByGen = new Map<number, number[]>();
    for (const id of components[0]) {
      const by = getYear(indiMap.get(id) as PersonRecord, 'birth');
      const g = genOf.get(id) as number;
      if (by !== undefined) {
        const arr = primaryYearsByGen.get(g) || [];
        arr.push(by);
        primaryYearsByGen.set(g, arr);
      }
    }
    const genMedians = Array.from(primaryYearsByGen.entries())
      .map(([g, ys]) => ({g, med: median(ys) as number}))
      .sort((a, b) => a.med - b.med);

    for (let cIdx = 1; cIdx < components.length; cIdx++) {
      const comp = components[cIdx];
      const baseMember = comp
        .map((id) => ({
          id,
          by: getYear(indiMap.get(id) as PersonRecord, 'birth'),
        }))
        .find((x) => x.by !== undefined);
      if (baseMember && baseMember.by !== undefined && genMedians.length > 0) {
        let closest = genMedians[0];
        for (const gm of genMedians) {
          if (Math.abs(gm.med - baseMember.by) < Math.abs(closest.med - baseMember.by)) {
            closest = gm;
          }
        }
        const shift = closest.g - (genOf.get(baseMember.id) as number);
        for (const id of comp) {
          genOf.set(id, (genOf.get(id) as number) + shift);
        }
      }
    }
  }

  // Normalize generation indices so oldest generation is 0.
  const allGens = Array.from(genOf.values());
  const minGen = allGens.length > 0 ? Math.min(...allGens) : 0;
  for (const [id, g] of genOf.entries()) {
    genOf.set(id, g - minGen);
  }
  const maxGen = allGens.length > 0 ? Math.max(...allGens) - minGen : 0;

  // 3. Pair same-generation spouses into non-overlapping layout units.
  const placedInUnit = new Set<string>();
  const unitsByGen = new Map<number, LayoutUnit[]>();
  const unitOfPerson = new Map<string, LayoutUnit>();
  const pairedMarriages = new Set<string>();

  const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

  const ensureGen = (g: number) => {
    let arr = unitsByGen.get(g);
    if (!arr) {
      arr = [];
      unitsByGen.set(g, arr);
    }
    return arr;
  };

  for (let g = 0; g <= maxGen; g++) {
    const membersInGen = data.indis
      .map((p) => p.id)
      .filter((id) => genOf.get(id) === g)
      .sort((a, b) => {
        const ca = compOf.get(a) ?? 0;
        const cb = compOf.get(b) ?? 0;
        if (ca !== cb) {
          return ca - cb;
        }
        const pa = splitName(indiMap.get(a) as PersonRecord).name;
        const pb = splitName(indiMap.get(b) as PersonRecord).name;
        return pa.localeCompare(pb);
      });

    for (const id of membersInGen) {
      if (placedInUnit.has(id)) {
        continue;
      }
      const sameGenSpouse = (spousesOf.get(id) || []).find(
        (sp) =>
          !placedInUnit.has(sp) &&
          genOf.get(sp) === g &&
          compOf.get(sp) === compOf.get(id),
      );
      const members = sameGenSpouse ? [id, sameGenSpouse] : [id];
      if (sameGenSpouse) {
        const sA = indiMap.get(id)?.sex;
        const sB = indiMap.get(sameGenSpouse)?.sex;
        if (sA === 'F' && sB === 'M') {
          members.reverse();
        }
        pairedMarriages.add(pairKey(id, sameGenSpouse));
      }
      const unit: LayoutUnit = {
        id: `u_${members.join('_')}`,
        members,
        gen: g,
        componentIndex: compOf.get(id) ?? 0,
        x: 0,
        width: members.length * CARD_W + (members.length - 1) * SPOUSE_GAP,
      };
      for (const m of members) {
        placedInUnit.add(m);
        unitOfPerson.set(m, unit);
      }
      ensureGen(g).push(unit);
    }
  }

  // Initial X positions per row
  const packRow = (g: number) => {
    const units = unitsByGen.get(g) || [];
    let cursor = PAD_X;
    let prevComp = units[0]?.componentIndex ?? 0;
    for (const u of units) {
      if (u.componentIndex !== prevComp) {
        cursor += COMP_GAP - UNIT_GAP;
        prevComp = u.componentIndex;
      }
      u.x = cursor;
      cursor += u.width + UNIT_GAP;
    }
  };

  for (let g = 0; g <= maxGen; g++) {
    packRow(g);
  }

  // 4. Two-pass barycentre sweep to group connected families horizontally.
  const unitCenter = (u: LayoutUnit) => u.x + u.width / 2;

  const sortRowByNeighbors = (g: number, direction: 'down' | 'up') => {
    const units = unitsByGen.get(g);
    if (!units || units.length <= 1) {
      return;
    }
    const weights = new Map<string, number>();
    for (const u of units) {
      const xs: number[] = [];
      for (const m of u.members) {
        const rels =
          direction === 'down' ? parentsOf.get(m) || [] : childrenOf.get(m) || [];
        for (const r of rels) {
          const ru = unitOfPerson.get(r);
          if (ru && ru.gen !== g) {
            xs.push(unitCenter(ru));
          }
        }
      }
      weights.set(
        u.id,
        xs.length > 0 ? xs.reduce((s, v) => s + v, 0) / xs.length : unitCenter(u),
      );
    }
    units.sort((a, b) => {
      if (a.componentIndex !== b.componentIndex) {
        return a.componentIndex - b.componentIndex;
      }
      return (weights.get(a.id) ?? 0) - (weights.get(b.id) ?? 0);
    });
    packRow(g);
  };

  for (let pass = 0; pass < 3; pass++) {
    for (let g = 1; g <= maxGen; g++) {
      sortRowByNeighbors(g, 'down');
    }
    for (let g = maxGen - 1; g >= 0; g--) {
      sortRowByNeighbors(g, 'up');
    }
  }

  // 5. Centre every row horizontally around the widest row.
  let maxRowWidth = 0;
  for (let g = 0; g <= maxGen; g++) {
    const units = unitsByGen.get(g) || [];
    if (units.length === 0) {
      continue;
    }
    const last = units[units.length - 1];
    maxRowWidth = Math.max(maxRowWidth, last.x + last.width + PAD_X);
  }
  for (let g = 0; g <= maxGen; g++) {
    const units = unitsByGen.get(g) || [];
    if (units.length === 0) {
      continue;
    }
    const last = units[units.length - 1];
    const rowSpan = last.x + last.width - PAD_X;
    const targetSpan = maxRowWidth - PAD_X * 2;
    const shift = Math.max(0, (targetSpan - rowSpan) / 2);
    for (const u of units) {
      u.x += shift;
    }
  }

  // 6. Emit final nodes and generation bands.
  const nodeMap = new Map<string, FullGraphNode>();
  const nodes: FullGraphNode[] = [];
  const bands: GenerationBand[] = [];

  for (let g = 0; g <= maxGen; g++) {
    const units = unitsByGen.get(g) || [];
    const y = PAD_TOP + g * (CARD_H + ROW_GAP);
    const years: number[] = [];
    let count = 0;
    for (const u of units) {
      u.members.forEach((id, idx) => {
        const rec = indiMap.get(id) as PersonRecord;
        const {name, firstLine, secondLine} = splitName(rec);
        const by = getYear(rec, 'birth');
        if (by !== undefined) {
          years.push(by);
        }
        const node: FullGraphNode = {
          id,
          name,
          firstLine,
          secondLine,
          years: formatYears(rec),
          sex: rec.sex,
          gen: g,
          componentIndex: u.componentIndex,
          x: u.x + idx * (CARD_W + SPOUSE_GAP),
          y,
          width: CARD_W,
          height: CARD_H,
          birthYear: by,
        };
        nodeMap.set(id, node);
        nodes.push(node);
        count++;
      });
    }
    if (count > 0) {
      bands.push({
        gen: g,
        y,
        height: CARD_H,
        count,
        minYear: years.length > 0 ? Math.min(...years) : undefined,
        maxYear: years.length > 0 ? Math.max(...years) : undefined,
      });
    }
  }

  // 7. Emit spouse bars, parent-child links, and extra-marriage bridges.
  const edges: FullGraphEdge[] = [];
  const emittedPairs = new Set<string>();

  for (const f of data.fams) {
    const husb = f.husb ? nodeMap.get(f.husb) : undefined;
    const wife = f.wife ? nodeMap.get(f.wife) : undefined;
    let originX: number | undefined;
    let originY: number | undefined;

    if (husb && wife) {
      const pk = pairKey(husb.id, wife.id);
      if (pairedMarriages.has(pk) && Math.abs(husb.y - wife.y) < 1) {
        const left = husb.x < wife.x ? husb : wife;
        const right = husb.x < wife.x ? wife : husb;
        const my = left.y + CARD_H / 2;
        edges.push({
          key: `m_${pk}`,
          kind: 'marriage',
          fromId: left.id,
          toId: right.id,
          path: `M ${left.x + CARD_W} ${my} L ${right.x} ${my}`,
        });
        originX = (left.x + CARD_W + right.x) / 2;
        originY = my;
      } else {
        const x1 = husb.x + CARD_W / 2;
        const y1 = husb.y + CARD_H / 2;
        const x2 = wife.x + CARD_W / 2;
        const y2 = wife.y + CARD_H / 2;
        const arcY = Math.min(y1, y2) - CARD_H * 0.72;
        edges.push({
          key: `xm_${pk}`,
          kind: 'extraMarriage',
          fromId: husb.id,
          toId: wife.id,
          path: `M ${x1} ${Math.min(husb.y, wife.y)} Q ${(x1 + x2) / 2} ${arcY} ${x2} ${Math.min(husb.y, wife.y)}`,
        });
        originX = (x1 + x2) / 2;
        originY = Math.min(husb.y, wife.y) + CARD_H / 2;
      }
      emittedPairs.add(pk);
    } else if (husb || wife) {
      const single = (husb || wife) as FullGraphNode;
      originX = single.x + CARD_W / 2;
      originY = single.y + CARD_H;
    }

    if (originX === undefined || originY === undefined) {
      continue;
    }

    for (const cid of f.children || []) {
      const child = nodeMap.get(cid);
      if (!child) {
        continue;
      }
      const startX =
        husb && wife && !pairedMarriages.has(pairKey(husb.id, wife.id))
          ? ((husb.gen < child.gen ? husb : wife).x + CARD_W / 2)
          : originX;
      const startY =
        husb && wife && !pairedMarriages.has(pairKey(husb.id, wife.id))
          ? ((husb.gen < child.gen ? husb : wife).y + CARD_H)
          : originY;
      const endX = child.x + CARD_W / 2;
      const endY = child.y;
      const midY = startY + (endY - startY) * 0.56;
      edges.push({
        key: `pc_${f.id}_${cid}`,
        kind: 'parentChild',
        fromId: husb?.id || wife?.id || '',
        toId: cid,
        path: `M ${startX} ${startY} V ${midY} H ${endX} V ${endY}`,
      });
    }
  }

  // Silence unused famMap warning for potential future expansion.
  void famMap;
  void emittedPairs;

  const totalHeight = PAD_TOP + (maxGen + 1) * (CARD_H + ROW_GAP) - ROW_GAP + PAD_BOTTOM;

  return {
    nodes,
    edges,
    bands,
    width: Math.max(800, maxRowWidth),
    height: Math.max(400, totalHeight),
    componentSizes: components.map((c) => c.length),
    adjacency,
  };
}
