import type {StyleScheme, TwoToneColor} from 'topola/core';
import type {ModelGraph} from 'topola/model';
import {generationScheme, sexScheme} from 'topola/presets';

/** Calm botanical & archival generation palette for light mode. */
const ARCHIVAL_GENERATION_LIGHT: Readonly<Record<string, TwoToneColor>> = {
  'gen-0': {fill: '#e6f0eb', accent: '#2d5a4c'},
  'gen-1': {fill: '#f5efe2', accent: '#8e6334'},
  'gen-2': {fill: '#e8edf2', accent: '#3d5a73'},
  'gen-3': {fill: '#f2e8e8', accent: '#874852'},
  'gen-4': {fill: '#edf1e5', accent: '#566b38'},
  'gen-5': {fill: '#efeaf3', accent: '#644d7a'},
  'gen-6': {fill: '#e4eff0', accent: '#2f6b70'},
  'gen-7': {fill: '#f6ede4', accent: '#945b36'},
  'gen-8': {fill: '#eceee6', accent: '#576148'},
  'gen-9': {fill: '#f0e9ef', accent: '#754e6d'},
  'gen-10': {fill: '#e9ece8', accent: '#485950'},
  'gen-11': {fill: '#f3ede0', accent: '#826a3c'},
};

/** Deep warm espresso & slate generation palette for dark mode. */
const ARCHIVAL_GENERATION_DARK: Readonly<Record<string, TwoToneColor>> = {
  'gen-0': {fill: '#1e332c', accent: '#72bba4'},
  'gen-1': {fill: '#30261b', accent: '#d9a76c'},
  'gen-2': {fill: '#1f2b36', accent: '#8fb4d4'},
  'gen-3': {fill: '#332225', accent: '#d89aa4'},
  'gen-4': {fill: '#252e1e', accent: '#a2bf7a'},
  'gen-5': {fill: '#2b2433', accent: '#b89fd1'},
  'gen-6': {fill: '#1c2f31', accent: '#78bec2'},
  'gen-7': {fill: '#33251b', accent: '#dfa074'},
  'gen-8': {fill: '#262b21', accent: '#aeb896'},
  'gen-9': {fill: '#2f232d', accent: '#caa0c1'},
  'gen-10': {fill: '#222a25', accent: '#94ab9e'},
  'gen-11': {fill: '#2d281d', accent: '#ccb37a'},
};

const ARCHIVAL_SEX_LIGHT: Readonly<Record<string, TwoToneColor>> = {
  male: {fill: '#e5edf3', accent: '#365a75'},
  female: {fill: '#f3e7ea', accent: '#8c4b5b'},
  unknown: {fill: '#eee9df', accent: '#6d6254'},
  'sex-family': {fill: '#faf6ee', accent: '#8f7e67'},
};

const ARCHIVAL_SEX_DARK: Readonly<Record<string, TwoToneColor>> = {
  male: {fill: '#1f2b35', accent: '#8eb7d6'},
  female: {fill: '#322227', accent: '#dfa1af'},
  unknown: {fill: '#28231d', accent: '#a39684'},
  'sex-family': {fill: '#241f19', accent: '#8f7e67'},
};

export function archivalGenerationScheme(dark: boolean): StyleScheme {
  return generationScheme(
    dark ? ARCHIVAL_GENERATION_DARK : ARCHIVAL_GENERATION_LIGHT,
  );
}

export function archivalSexScheme(
  dark: boolean,
  graph: ModelGraph,
): StyleScheme {
  return sexScheme(graph, dark ? ARCHIVAL_SEX_DARK : ARCHIVAL_SEX_LIGHT);
}

export function archivalChartCss(dark: boolean): string {
  const shadow = dark
    ? 'drop-shadow(0 2px 6px rgba(0, 0, 0, 0.45))'
    : 'drop-shadow(0 2px 5px rgba(36, 30, 24, 0.10))';
  const rootStroke = dark ? '#72bba4' : '#2d5a4c';
  const expFill = dark ? '#27221c' : '#fffdf9';
  const expStroke = dark ? '#7c6e5c' : '#9c8b75';
  const expHover = dark ? '#383027' : '#efe8db';

  return [
    `{scope} .node .background { filter: ${shadow}; transition: opacity 150ms ease; }`,
    `{scope} .node .frame { transition: stroke-width 150ms ease, stroke 150ms ease; }`,
    `{scope} .person:hover .frame { stroke-width: 2.2px; }`,
    `{scope} .person.root .frame { stroke: ${rootStroke}; stroke-width: 2.6px; }`,
    `{scope} .expander rect { fill: ${expFill}; stroke: ${expStroke}; stroke-width: 1.2px; rx: 6px; ry: 6px; }`,
    `{scope} .expander path, {scope} .expander line { stroke: ${expStroke}; }`,
    `{scope} .expander:hover rect { fill: ${expHover}; stroke: ${rootStroke}; }`,
    `{scope} .expander:hover path, {scope} .expander:hover line { stroke: ${rootStroke}; }`,
  ].join('\n');
}
