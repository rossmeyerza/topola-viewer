import {createFixedTextMeasurer, LayoutNode} from 'topola/core';
import {createModelGraph, ModelData} from 'topola/model';
import {createDetailedNodePlugin} from 'topola/presets';
import {TextBoxTheme} from 'topola/toolkit';
import {describe, expect, it} from 'vitest';
import {
  getTreeComponents,
  placeFullGraph,
  planFullGraph,
} from './full_graph_layout';
import {placeRow} from './full_graph_placement';

function sampleData(): ModelData {
  return {
    indis: [
      {id: 'gp1', firstName: 'Grand', lastName: 'One', sex: 'M', fams: ['f1']},
      {id: 'gm1', firstName: 'Gran', lastName: 'One', sex: 'F', fams: ['f1']},
      {
        id: 'dad',
        firstName: 'Dad',
        lastName: 'One',
        sex: 'M',
        famc: 'f1',
        fams: ['f2', 'f3'],
      },
      {id: 'mum1', firstName: 'Mum', lastName: 'A', sex: 'F', fams: ['f2']},
      {id: 'mum2', firstName: 'Mum', lastName: 'B', sex: 'F', fams: ['f3']},
      {
        id: 'kid1',
        firstName: 'Kid',
        lastName: 'One',
        sex: 'M',
        famc: 'f2',
        fams: [],
      },
      {
        id: 'kid2',
        firstName: 'Kid',
        lastName: 'Two',
        sex: 'F',
        famc: 'f3',
        fams: [],
      },
      {id: 'iso', firstName: 'Island', lastName: 'Solo', sex: 'F', fams: []},
    ],
    fams: [
      {id: 'f1', husb: 'gp1', wife: 'gm1', children: ['dad']},
      {id: 'f2', husb: 'dad', wife: 'mum1', children: ['kid1']},
      {id: 'f3', husb: 'dad', wife: 'mum2', children: ['kid2']},
    ],
  };
}

function layOut(data: ModelData) {
  const plan = planFullGraph(data);
  const plugin = createDetailedNodePlugin({model: createModelGraph(data)});
  const measured = plugin.sizeNodes([...plan.nodes.values()], {
    direction: 'down',
    theme: {fontFamily: 'Arial', ...plugin.defaultTheme} as TextBoxTheme,
    measurer: createFixedTextMeasurer(),
    problems: [],
  });
  const placed = placeFullGraph(plan, measured, {
    siblingSpacing: 18,
    generationSpacing: 46,
    margin: 56,
  });
  const nodeOf = (id: string) =>
    placed.nodes.find((n) => n.id === plan.nodeOfPerson.get(id)) as LayoutNode;
  return {plan, placed, nodeOf};
}

function overlap(a: LayoutNode, b: LayoutNode): boolean {
  const left = (n: LayoutNode) => n.x + n.bounds.x;
  const top = (n: LayoutNode) => n.y + n.bounds.y;
  return (
    left(a) < left(b) + b.bounds.width &&
    left(b) < left(a) + a.bounds.width &&
    top(a) < top(b) + b.bounds.height &&
    top(b) < top(a) + a.bounds.height
  );
}

describe('full graph layout', () => {
  it('draws every person exactly once', () => {
    const data = sampleData();
    const drawn = layOut(data)
      .placed.nodes.flatMap((n) => n.regions)
      .filter((region) => region.kind === 'person')
      .map((region) => region.id);
    expect(drawn.sort()).toEqual(data.indis.map((p) => p.id).sort());
  });

  it('places the nodes inside the chart and without overlaps', () => {
    const {placed} = layOut(sampleData());
    placed.nodes.forEach((a, index) => {
      expect(a.x + a.bounds.x).toBeGreaterThanOrEqual(0);
      expect(a.x + a.bounds.x + a.bounds.width).toBeLessThanOrEqual(
        placed.size[0],
      );
      expect(a.y + a.extents.alongAfter).toBeLessThanOrEqual(placed.size[1]);
      for (const b of placed.nodes.slice(index + 1)) {
        expect(overlap(a, b), `${a.id} and ${b.id}`).toBe(false);
      }
    });
  });

  it('places parents above their children', () => {
    const {nodeOf} = layOut(sampleData());
    expect(nodeOf('gp1').y).toBeLessThan(nodeOf('dad').y);
    expect(nodeOf('dad').y).toBeLessThan(nodeOf('kid1').y);
    expect(nodeOf('mum2').y).toBeLessThan(nodeOf('kid2').y);
  });

  it('puts a second partner next to the couple, with their children', () => {
    const {plan, nodeOf} = layOut(sampleData());
    expect(nodeOf('dad').id).toBe(nodeOf('mum1').id);
    expect(nodeOf('dad').y).toBe(nodeOf('mum2').y);
    expect(
      plan.links.filter((l) => l.kind === 'additionalMarriage'),
    ).toHaveLength(1);
    const kid2 = plan.links.find((l) => l.childIndiId === 'kid2');
    expect(kid2?.fromNodeId).toBe(nodeOf('mum2').id);
  });

  it('links only nodes that exist', () => {
    const {plan} = layOut(sampleData());
    expect(plan.links).toHaveLength(4);
    for (const link of plan.links) {
      expect(plan.nodes.has(link.fromNodeId)).toBe(true);
      expect(plan.nodes.has(link.toNodeId)).toBe(true);
    }
  });

  it('handles empty data, missing people and marriages between generations', () => {
    expect(layOut({indis: [], fams: []}).placed.nodes).toEqual([]);
    const data = sampleData();
    data.fams.push({id: 'f4', husb: 'kid1', wife: 'gm1', children: ['gone']});
    expect(
      layOut(data)
        .placed.nodes.flatMap((n) => n.regions)
        .filter((r) => r.kind === 'person'),
    ).toHaveLength(8);
  });

  it('lists the connected parts, the largest first', () => {
    expect(getTreeComponents(sampleData()).map((c) => c.length)).toEqual([
      7, 1,
    ]);
  });
});

describe('placeRow', () => {
  it('keeps boxes where they want to be, and shares the shift if they overlap', () => {
    const boxes = [10, 10, 10].map((width) => ({x: 0, width}));
    placeRow(boxes, [0, 0, 100], [1, 1, 1], 2);
    expect(boxes.map((box) => box.x)).toEqual([-6, 6, 100]);
  });
});
