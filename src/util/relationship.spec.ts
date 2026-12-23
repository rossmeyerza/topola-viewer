import type {ModelData} from 'topola/model';
import {describe, expect, it} from 'vitest';
import {findRelationship} from './relationship';

function makeData(): ModelData {
  return {
    indis: [
      {id: 'root', firstName: 'Alex', lastName: 'One', sex: 'M', famc: 'f_par', fams: ['f_own']},
      {id: 'spouse', firstName: 'Sam', lastName: 'Two', sex: 'F', famc: 'f_inlaw', fams: ['f_own']},
      {id: 'child', firstName: 'Pat', lastName: 'One', sex: 'M', famc: 'f_own', fams: []},
      {id: 'dad', firstName: 'Bob', lastName: 'One', sex: 'M', famc: 'f_gp', fams: ['f_par', 'f_par2']},
      {id: 'mum', firstName: 'Sue', lastName: 'Three', sex: 'F', famc: undefined, fams: ['f_par']},
      {id: 'half', firstName: 'Lee', lastName: 'One', sex: 'M', famc: 'f_par2', fams: []},
      {id: 'full', firstName: 'Kim', lastName: 'One', sex: 'F', famc: 'f_par', fams: []},
      {id: 'gp', firstName: 'Ed', lastName: 'One', sex: 'M', famc: 'f_ggp', fams: ['f_gp']},
      {id: 'uncle', firstName: 'Ray', lastName: 'One', sex: 'M', famc: 'f_gp', fams: ['f_unc']},
      {id: 'cousin', firstName: 'Jo', lastName: 'One', sex: 'F', famc: 'f_unc', fams: []},
      {id: 'ggp', firstName: 'Walt', lastName: 'One', sex: 'M', famc: 'f_2ggp', fams: ['f_ggp']},
      {id: '2ggp', firstName: 'Geo', lastName: 'One', sex: 'M', famc: undefined, fams: ['f_2ggp']},
      {id: 'fil', firstName: 'Carl', lastName: 'Two', sex: 'M', famc: 'f_inlaw_gp', fams: ['f_inlaw']},
      {id: 'inlaw_gp', firstName: 'Rob', lastName: 'Two', sex: 'M', famc: undefined, fams: ['f_inlaw_gp']},
    ],
    fams: [
      {id: 'f_own', husb: 'root', wife: 'spouse', children: ['child']},
      {id: 'f_par', husb: 'dad', wife: 'mum', children: ['root', 'full']},
      {id: 'f_par2', husb: 'dad', children: ['half']},
      {id: 'f_gp', husb: 'gp', children: ['dad', 'uncle']},
      {id: 'f_unc', husb: 'uncle', children: ['cousin']},
      {id: 'f_ggp', husb: 'ggp', children: ['gp']},
      {id: 'f_2ggp', husb: '2ggp', children: ['ggp']},
      {id: 'f_inlaw', husb: 'fil', children: ['spouse']},
      {id: 'f_inlaw_gp', husb: 'inlaw_gp', children: ['fil']},
    ],
  };
}

describe('findRelationship', () => {
  const data = makeData();

  it('detects self, parent, child, and great-grandparents', () => {
    expect(findRelationship(data, 'root', 'root')?.label).toBe('Self');
    expect(findRelationship(data, 'root', 'dad')?.label).toBe('Father');
    expect(findRelationship(data, 'root', 'mum')?.label).toBe('Mother');
    expect(findRelationship(data, 'root', 'child')?.label).toBe('Son');
    expect(findRelationship(data, 'root', 'gp')?.label).toBe('Grandfather');
    expect(findRelationship(data, 'root', 'ggp')?.label).toBe('Great-grandfather');
    expect(findRelationship(data, 'root', '2ggp')?.label).toBe('2nd great-grandfather');
  });

  it('distinguishes full and half siblings', () => {
    expect(findRelationship(data, 'root', 'full')?.label).toBe('Sister');
    expect(findRelationship(data, 'root', 'half')?.label).toBe('Half-brother');
  });

  it('detects uncles and cousins', () => {
    expect(findRelationship(data, 'root', 'uncle')?.label).toBe('Uncle');
    expect(findRelationship(data, 'root', 'cousin')?.label).toBe('1st cousin');
  });

  it('detects spouse and spouse ancestors via BFS path', () => {
    expect(findRelationship(data, 'root', 'spouse')?.label).toBe('Wife');
    expect(findRelationship(data, 'root', 'fil')?.label).toBe('Father-in-law');
    const grandInLaw = findRelationship(data, 'root', 'inlaw_gp');
    expect(grandInLaw?.label).toBe("Wife's grandfather");
    expect(grandInLaw?.path.length).toBe(4);
  });
});
