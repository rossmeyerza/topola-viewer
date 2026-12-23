import type {ModelData} from 'topola/model';
import {describe, expect, it} from 'vitest';
import {computeFullGraphLayout} from './full_graph_layout';

function sampleData(): ModelData {
  return {
    indis: [
      {id: 'gp1', firstName: 'Grand', lastName: 'One', sex: 'M', fams: ['f1']},
      {id: 'gm1', firstName: 'Gran', lastName: 'One', sex: 'F', fams: ['f1']},
      {id: 'dad', firstName: 'Dad', lastName: 'One', sex: 'M', famc: 'f1', fams: ['f2', 'f3']},
      {id: 'mum1', firstName: 'Mum', lastName: 'A', sex: 'F', fams: ['f2']},
      {id: 'mum2', firstName: 'Mum', lastName: 'B', sex: 'F', fams: ['f3']},
      {id: 'kid1', firstName: 'Kid', lastName: 'One', sex: 'M', famc: 'f2', fams: []},
      {id: 'kid2', firstName: 'Kid', lastName: 'Two', sex: 'F', famc: 'f3', fams: []},
      {id: 'iso', firstName: 'Island', lastName: 'Solo', sex: 'F', fams: []},
    ],
    fams: [
      {id: 'f1', husb: 'gp1', wife: 'gm1', children: ['dad']},
      {id: 'f2', husb: 'dad', wife: 'mum1', children: ['kid1']},
      {id: 'f3', husb: 'dad', wife: 'mum2', children: ['kid2']},
    ],
  };
}

describe('computeFullGraphLayout', () => {
  it('places every individual exactly once with no overlaps', () => {
    const data = sampleData();
    const layout = computeFullGraphLayout(data, 'kid1');

    expect(layout.nodes.length).toBe(data.indis.length);
    const ids = new Set(layout.nodes.map((n) => n.id));
    expect(ids.size).toBe(data.indis.length);

    for (let i = 0; i < layout.nodes.length; i++) {
      const a = layout.nodes[i];
      for (let j = i + 1; j < layout.nodes.length; j++) {
        const b = layout.nodes[j];
        const overlapsX = a.x < b.x + b.width && a.x + a.width > b.x;
        const overlapsY = a.y < b.y + b.height && a.y + a.height > b.y;
        expect(overlapsX && overlapsY).toBe(false);
      }
    }
  });

  it('places parents strictly above children and tracks components', () => {
    const data = sampleData();
    const layout = computeFullGraphLayout(data, 'kid1');
    const byId = new Map(layout.nodes.map((n) => [n.id, n]));

    expect(byId.get('gp1')!.y).toBeLessThan(byId.get('dad')!.y);
    expect(byId.get('dad')!.y).toBeLessThan(byId.get('kid1')!.y);
    expect(byId.get('dad')!.y).toBeLessThan(byId.get('kid2')!.y);
    expect(layout.componentSizes).toEqual([7, 1]);
  });
});
