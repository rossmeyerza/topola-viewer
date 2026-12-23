import type {ModelData, PersonRecord} from 'topola/model';

export interface RelationshipStep {
  id: string;
  name: string;
  /** Relation of this person to the previous person in the path. */
  edgeLabel?: string;
}

export interface RelationshipResult {
  label: string;
  kind: 'self' | 'direct' | 'cousin' | 'in-law' | 'connected';
  path: RelationshipStep[];
}

function displayName(person: PersonRecord | undefined, id: string): string {
  if (!person) {
    return id;
  }
  const full = [person.firstName, person.lastName]
    .filter(Boolean)
    .join(' ')
    .trim();
  return full || id;
}

function ordinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) {
    return `${n}th`;
  }
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

function buildGraph(data: ModelData) {
  const indiMap = new Map<string, PersonRecord>();
  for (const p of data.indis) {
    indiMap.set(p.id, p);
  }
  const famMap = new Map(data.fams.map((f) => [f.id, f]));

  const parentsOf = (id: string): string[] => {
    const p = indiMap.get(id);
    if (!p?.famc) {
      return [];
    }
    const fam = famMap.get(p.famc);
    if (!fam) {
      return [];
    }
    return [fam.husb, fam.wife].filter((x): x is string => Boolean(x));
  };

  const spousesOf = (id: string): string[] => {
    const p = indiMap.get(id);
    const out: string[] = [];
    for (const fid of p?.fams || []) {
      const fam = famMap.get(fid);
      if (!fam) {
        continue;
      }
      if (fam.husb && fam.husb !== id) {
        out.push(fam.husb);
      }
      if (fam.wife && fam.wife !== id) {
        out.push(fam.wife);
      }
    }
    return out;
  };

  const childrenOf = (id: string): string[] => {
    const p = indiMap.get(id);
    const out: string[] = [];
    for (const fid of p?.fams || []) {
      const fam = famMap.get(fid);
      if (!fam) {
        continue;
      }
      for (const cid of fam.children || []) {
        if (!out.includes(cid)) {
          out.push(cid);
        }
      }
    }
    return out;
  };

  return {indiMap, parentsOf, spousesOf, childrenOf};
}

function computeAncestorPaths(
  startId: string,
  parentsOf: (id: string) => string[],
): Map<string, string[]> {
  const paths = new Map<string, string[]>([[startId, [startId]]]);
  const queue: string[] = [startId];
  while (queue.length > 0) {
    const curr = queue.shift() as string;
    const currPath = paths.get(curr) as string[];
    for (const par of parentsOf(curr)) {
      if (!paths.has(par)) {
        paths.set(par, [...currPath, par]);
        queue.push(par);
      }
    }
  }
  return paths;
}

function formatDirectLabel(
  stepsFrom: number,
  stepsTo: number,
  sex: string | undefined,
  sharedParentCount: number,
): {label: string; kind: RelationshipResult['kind']} {
  const isM = sex === 'M';
  const isF = sex === 'F';

  // Target is a direct ancestor of anchor
  if (stepsTo === 0) {
    if (stepsFrom === 1) {
      return {
        label: isM ? 'Father' : isF ? 'Mother' : 'Parent',
        kind: 'direct',
      };
    }
    if (stepsFrom === 2) {
      return {
        label: isM ? 'Grandfather' : isF ? 'Grandmother' : 'Grandparent',
        kind: 'direct',
      };
    }
    const prefix = stepsFrom === 3 ? 'Great-' : `${ordinal(stepsFrom - 2)} great-`;
    const base = isM ? 'grandfather' : isF ? 'grandmother' : 'grandparent';
    return {label: `${prefix}${base}`, kind: 'direct'};
  }

  // Target is a direct descendant of anchor
  if (stepsFrom === 0) {
    if (stepsTo === 1) {
      return {label: isM ? 'Son' : isF ? 'Daughter' : 'Child', kind: 'direct'};
    }
    if (stepsTo === 2) {
      return {
        label: isM ? 'Grandson' : isF ? 'Granddaughter' : 'Grandchild',
        kind: 'direct',
      };
    }
    const prefix = stepsTo === 3 ? 'Great-' : `${ordinal(stepsTo - 2)} great-`;
    const base = isM ? 'grandson' : isF ? 'granddaughter' : 'grandchild';
    return {label: `${prefix}${base}`, kind: 'direct'};
  }

  // Siblings / Half-siblings
  if (stepsFrom === 1 && stepsTo === 1) {
    const half = sharedParentCount === 1 ? 'Half-' : '';
    const base = isM ? 'brother' : isF ? 'sister' : 'sibling';
    const label = half ? `${half}${base}` : base[0].toUpperCase() + base.slice(1);
    return {label, kind: 'direct'};
  }

  // Aunt / Uncle
  if (stepsTo === 1 && stepsFrom >= 2) {
    const base = isM ? 'uncle' : isF ? 'aunt' : 'aunt or uncle';
    if (stepsFrom === 2) {
      return {label: base[0].toUpperCase() + base.slice(1), kind: 'cousin'};
    }
    const prefix = stepsFrom === 3 ? 'Great-' : `${ordinal(stepsFrom - 2)} great-`;
    return {label: `${prefix}${base}`, kind: 'cousin'};
  }

  // Niece / Nephew
  if (stepsFrom === 1 && stepsTo >= 2) {
    const base = isM ? 'nephew' : isF ? 'niece' : 'niece or nephew';
    if (stepsTo === 2) {
      return {label: base[0].toUpperCase() + base.slice(1), kind: 'cousin'};
    }
    const prefix = stepsTo === 3 ? 'Great-' : `${ordinal(stepsTo - 2)} great-`;
    return {label: `${prefix}${base}`, kind: 'cousin'};
  }

  // Cousins
  const degree = Math.min(stepsFrom, stepsTo) - 1;
  const removed = Math.abs(stepsFrom - stepsTo);
  const removedSuffix =
    removed === 0
      ? ''
      : removed === 1
        ? ' once removed'
        : removed === 2
          ? ' twice removed'
          : ` ${removed} times removed`;
  return {
    label: `${ordinal(degree)} cousin${removedSuffix}`,
    kind: 'cousin',
  };
}

function edgeWord(
  rel: 'parent' | 'child' | 'spouse',
  sex: string | undefined,
): string {
  if (rel === 'parent') {
    return sex === 'M' ? 'father' : sex === 'F' ? 'mother' : 'parent';
  }
  if (rel === 'child') {
    return sex === 'M' ? 'son' : sex === 'F' ? 'daughter' : 'child';
  }
  return sex === 'M' ? 'husband' : sex === 'F' ? 'wife' : 'spouse';
}

function formatInLawLabel(
  steps: Array<{id: string; rel: 'parent' | 'child' | 'spouse'}>,
  indiMap: Map<string, PersonRecord>,
): {label: string; kind: RelationshipResult['kind']} {
  const targetSex = indiMap.get(steps[steps.length - 1].id)?.sex;
  if (steps.length === 1 && steps[0].rel === 'spouse') {
    return {
      label: targetSex === 'M' ? 'Husband' : targetSex === 'F' ? 'Wife' : 'Spouse',
      kind: 'in-law',
    };
  }
  if (
    steps.length === 2 &&
    steps[0].rel === 'spouse' &&
    steps[1].rel === 'parent'
  ) {
    return {
      label:
        targetSex === 'M'
          ? 'Father-in-law'
          : targetSex === 'F'
            ? 'Mother-in-law'
            : 'Parent-in-law',
      kind: 'in-law',
    };
  }
  if (
    steps.length === 2 &&
    steps[0].rel === 'parent' &&
    steps[1].rel === 'spouse'
  ) {
    return {
      label:
        targetSex === 'M'
          ? 'Stepfather'
          : targetSex === 'F'
            ? 'Stepmother'
            : 'Step-parent',
      kind: 'in-law',
    };
  }
  if (
    steps.length >= 2 &&
    steps[0].rel === 'spouse' &&
    steps.slice(1).every((s) => s.rel === 'parent')
  ) {
    const up = steps.length - 1;
    const direct = formatDirectLabel(up, 0, targetSex, 0).label.toLowerCase();
    const spWord = indiMap.get(steps[0].id)?.sex === 'M' ? "Husband's" : "Wife's";
    return {label: `${spWord} ${direct}`, kind: 'in-law'};
  }
  if (
    steps.length === 2 &&
    steps[0].rel === 'spouse' &&
    steps[1].rel === 'child'
  ) {
    return {
      label:
        targetSex === 'M'
          ? 'Stepson'
          : targetSex === 'F'
            ? 'Stepdaughter'
            : 'Stepchild',
      kind: 'in-law',
    };
  }
  return {
    label: `Connected in ${steps.length} steps`,
    kind: 'connected',
  };
}

/** Finds the closest blood or marriage relationship between two people. */
export function findRelationship(
  data: ModelData,
  fromId: string,
  toId: string,
): RelationshipResult | null {
  const {indiMap, parentsOf, spousesOf, childrenOf} = buildGraph(data);
  if (!indiMap.has(fromId) || !indiMap.has(toId)) {
    return null;
  }
  if (fromId === toId) {
    return {
      label: 'Self',
      kind: 'self',
      path: [{id: fromId, name: displayName(indiMap.get(fromId), fromId)}],
    };
  }

  const ancFrom = computeAncestorPaths(fromId, parentsOf);
  const ancTo = computeAncestorPaths(toId, parentsOf);

  let bestAncestor: string | undefined;
  let bestStepsFrom = Infinity;
  let bestStepsTo = Infinity;

  for (const [ancId, pFrom] of ancFrom.entries()) {
    const pTo = ancTo.get(ancId);
    if (!pTo) {
      continue;
    }
    const sf = pFrom.length - 1;
    const st = pTo.length - 1;
    if (
      sf + st < bestStepsFrom + bestStepsTo ||
      (sf + st === bestStepsFrom + bestStepsTo &&
        Math.min(sf, st) < Math.min(bestStepsFrom, bestStepsTo))
    ) {
      bestAncestor = ancId;
      bestStepsFrom = sf;
      bestStepsTo = st;
    }
  }

  if (bestAncestor) {
    let sharedParents = 0;
    if (bestStepsFrom === 1 && bestStepsTo === 1) {
      const pf = new Set(parentsOf(fromId));
      sharedParents = parentsOf(toId).filter((id) => pf.has(id)).length;
    }
    const pathFrom = ancFrom.get(bestAncestor) as string[];
    const pathTo = ancTo.get(bestAncestor) as string[];
    const path: RelationshipStep[] = [
      {id: fromId, name: displayName(indiMap.get(fromId), fromId)},
    ];
    for (let i = 1; i < pathFrom.length; i++) {
      const id = pathFrom[i];
      const rec = indiMap.get(id);
      path.push({
        id,
        name: displayName(rec, id),
        edgeLabel: edgeWord('parent', rec?.sex),
      });
    }
    for (let i = pathTo.length - 2; i >= 0; i--) {
      const id = pathTo[i];
      const rec = indiMap.get(id);
      path.push({
        id,
        name: displayName(rec, id),
        edgeLabel: edgeWord('child', rec?.sex),
      });
    }
    const {label, kind} = formatDirectLabel(
      bestStepsFrom,
      bestStepsTo,
      indiMap.get(toId)?.sex,
      sharedParents,
    );
    return {label, kind, path};
  }

  // Fallback: shortest path across parent, child, and spouse edges.
  type QueueItem = {
    id: string;
    steps: Array<{id: string; rel: 'parent' | 'child' | 'spouse'}>;
  };
  const visited = new Set<string>([fromId]);
  const queue: QueueItem[] = [{id: fromId, steps: []}];

  while (queue.length > 0) {
    const curr = queue.shift() as QueueItem;
    const neighbors: Array<{id: string; rel: 'parent' | 'child' | 'spouse'}> = [
      ...spousesOf(curr.id).map((id) => ({id, rel: 'spouse' as const})),
      ...parentsOf(curr.id).map((id) => ({id, rel: 'parent' as const})),
      ...childrenOf(curr.id).map((id) => ({id, rel: 'child' as const})),
    ];
    for (const next of neighbors) {
      if (visited.has(next.id)) {
        continue;
      }
      const nextSteps = [...curr.steps, next];
      if (next.id === toId) {
        const path: RelationshipStep[] = [
          {id: fromId, name: displayName(indiMap.get(fromId), fromId)},
          ...nextSteps.map((s) => {
            const rec = indiMap.get(s.id);
            return {
              id: s.id,
              name: displayName(rec, s.id),
              edgeLabel: edgeWord(s.rel, rec?.sex),
            };
          }),
        ];
        const {label, kind} = formatInLawLabel(nextSteps, indiMap);
        return {label, kind, path};
      }
      visited.add(next.id);
      queue.push({id: next.id, steps: nextSteps});
    }
  }

  return null;
}
