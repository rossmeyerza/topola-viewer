import {Tooltip} from '@mantine/core';
import {
  IconDownload,
  IconFocusCentered,
  IconMaximize,
  IconMinus,
  IconPlus,
} from '@tabler/icons-react';
import {select} from 'd3-selection';
import 'd3-transition';
import {zoom, ZoomBehavior, zoomIdentity} from 'd3-zoom';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import type {ModelData} from 'topola/model';
import {computeFullGraphLayout} from '../util/full_graph_layout';
import type {IndiInfo} from '../util/gedcom_util';

interface Props {
  data: ModelData;
  selection: IndiInfo;
  anchorIndiId?: string;
  colorScheme: 'light' | 'dark';
  onSelection: (info: IndiInfo) => void;
  onFirstRender?: () => void;
}

const GEN_FILLS_LIGHT = [
  '#e6f0eb',
  '#f5efe2',
  '#e8edf2',
  '#f2e8e8',
  '#edf1e5',
  '#efeaf3',
];
const GEN_STROKES_LIGHT = [
  '#2d5a4c',
  '#8e6334',
  '#3d5a73',
  '#874852',
  '#566b38',
  '#644d7a',
];
const GEN_FILLS_DARK = [
  '#1e332c',
  '#30261b',
  '#1f2b36',
  '#332225',
  '#252e1e',
  '#2b2433',
];
const GEN_STROKES_DARK = [
  '#72bba4',
  '#d9a76c',
  '#8fb4d4',
  '#d89aa4',
  '#a2bf7a',
  '#b89fd1',
];

export function FullTreeView({
  data,
  selection,
  anchorIndiId,
  colorScheme,
  onSelection,
  onFirstRender,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const gRef = useRef<SVGGElement>(null);
  const zoomRef = useRef<ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const hasFittedRef = useRef(false);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const layout = useMemo(
    () => computeFullGraphLayout(data, anchorIndiId ?? selection.id),
    [data, anchorIndiId, selection.id],
  );

  const nodeById = useMemo(
    () => new Map(layout.nodes.map((n) => [n.id, n])),
    [layout],
  );

  const isDark = colorScheme === 'dark';
  const fills = isDark ? GEN_FILLS_DARK : GEN_FILLS_LIGHT;
  const strokes = isDark ? GEN_STROKES_DARK : GEN_STROKES_LIGHT;
  const textPrimary = isDark ? '#f2ebe1' : '#241e18';
  const textMuted = isDark ? '#b4a99a' : '#5d5143';
  const linkColor = isDark ? '#6c5e4d' : '#ab9a81';
  const extraLinkColor = isDark ? '#d9a76c' : '#9a6332';
  const rootAccent = isDark ? '#72bba4' : '#2d5a4c';
  const bandTint = isDark ? 'rgba(255, 255, 255, 0.022)' : 'rgba(36, 30, 24, 0.028)';

  const fitAll = useCallback(
    (animate = true) => {
      const svgEl = svgRef.current;
      const box = containerRef.current;
      const zb = zoomRef.current;
      if (!svgEl || !box || !zb) {
        return;
      }
      const w = box.clientWidth || 1000;
      const h = box.clientHeight || 640;
      const scale = Math.max(
        0.04,
        Math.min(1, (w - 48) / layout.width, (h - 48) / layout.height),
      );
      const tx = (w - layout.width * scale) / 2;
      const ty = (h - layout.height * scale) / 2;
      const t = zoomIdentity.translate(tx, ty).scale(scale);
      const sel = select(svgEl);
      if (animate) {
        sel.transition().duration(380).call(zb.transform, t);
      } else {
        sel.call(zb.transform, t);
      }
    },
    [layout.width, layout.height],
  );

  const focusPerson = useCallback(
    (id: string, targetScale = 0.92, animate = true) => {
      const svgEl = svgRef.current;
      const box = containerRef.current;
      const zb = zoomRef.current;
      const node = nodeById.get(id);
      if (!svgEl || !box || !zb || !node) {
        return;
      }
      const w = box.clientWidth || 1000;
      const h = box.clientHeight || 640;
      const tx = w / 2 - (node.x + node.width / 2) * targetScale;
      const ty = h / 2 - (node.y + node.height / 2) * targetScale;
      const t = zoomIdentity.translate(tx, ty).scale(targetScale);
      const sel = select(svgEl);
      if (animate) {
        sel.transition().duration(400).call(zb.transform, t);
      } else {
        sel.call(zb.transform, t);
      }
    },
    [nodeById],
  );

  useEffect(() => {
    const svgEl = svgRef.current;
    const gEl = gRef.current;
    if (!svgEl || !gEl) {
      return;
    }
    const zb = zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.04, 2.2])
      .on('zoom', (event) => {
        select(gEl).attr('transform', event.transform.toString());
      });
    zoomRef.current = zb;
    select(svgEl).call(zb);
    if (!hasFittedRef.current) {
      hasFittedRef.current = true;
      fitAll(false);
    }
    onFirstRender?.();
    return () => {
      select(svgEl).on('.zoom', null);
    };
  }, [fitAll, onFirstRender]);

  // Smoothly fly camera to a newly selected person when triggered externally.
  const prevSelectionRef = useRef<string>(selection.id);
  useEffect(() => {
    if (prevSelectionRef.current !== selection.id) {
      prevSelectionRef.current = selection.id;
      focusPerson(selection.id, 0.92, true);
    }
  }, [selection.id, focusPerson]);

  const handleDownloadSvg = useCallback(() => {
    const bg = isDark ? '#141210' : '#f4efe4';
    const parts: string[] = [
      `<?xml version="1.0" encoding="UTF-8"?>`,
      `<svg xmlns="http://www.w3.org/2000/svg" width="${layout.width}" height="${layout.height}" viewBox="0 0 ${layout.width} ${layout.height}" font-family="Lato, Arial, sans-serif">`,
      `<rect width="100%" height="100%" fill="${bg}"/>`,
    ];
    for (const b of layout.bands) {
      const span =
        b.minYear !== undefined
          ? b.maxYear !== undefined && b.maxYear !== b.minYear
            ? `${b.minYear}–${b.maxYear}`
            : `${b.minYear}`
          : '';
      parts.push(
        `<rect x="0" y="${b.y - 12}" width="${layout.width}" height="${b.height + 24}" fill="${bandTint}"/>`,
      );
      parts.push(
        `<text x="16" y="${b.y + 20}" font-size="11" font-weight="700" fill="${textMuted}">G${b.gen + 1}${span ? ' · ' + span : ''}</text>`,
      );
    }
    for (const e of layout.edges) {
      const stroke = e.kind === 'extraMarriage' ? extraLinkColor : linkColor;
      const dash = e.kind === 'extraMarriage' ? ' stroke-dasharray="5 4"' : '';
      const sw = e.kind === 'marriage' ? 1.8 : 1.1;
      parts.push(
        `<path d="${e.path}" fill="none" stroke="${stroke}" stroke-width="${sw}"${dash}/>`,
      );
    }
    const esc = (s: string) =>
      s
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;');
    for (const n of layout.nodes) {
      const ci = n.gen % fills.length;
      const fill = fills[ci];
      const stroke = n.id === selection.id ? rootAccent : strokes[ci];
      const sw = n.id === selection.id ? 2.6 : 1.2;
      parts.push(
        `<rect x="${n.x}" y="${n.y}" width="${n.width}" height="${n.height}" rx="9" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`,
      );
      parts.push(
        `<text x="${n.x + 10}" y="${n.y + 19}" font-size="11" font-weight="700" font-family="Lora, Georgia, serif" fill="${textPrimary}">${esc(n.firstLine)}</text>`,
      );
      if (n.secondLine) {
        parts.push(
          `<text x="${n.x + 10}" y="${n.y + 33}" font-size="10.5" font-weight="700" font-family="Lora, Georgia, serif" fill="${textPrimary}">${esc(n.secondLine)}</text>`,
        );
      }
      if (n.years) {
        parts.push(
          `<text x="${n.x + 10}" y="${n.y + (n.secondLine ? 46 : 36)}" font-size="9.5" fill="${textMuted}">${esc(n.years)}</text>`,
        );
      }
    }
    parts.push('</svg>');
    const blob = new Blob([parts.join('\n')], {type: 'image/svg+xml;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'full-family-tree.svg';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }, [
    layout,
    isDark,
    fills,
    strokes,
    selection.id,
    rootAccent,
    textPrimary,
    textMuted,
    linkColor,
    extraLinkColor,
    bandTint,
  ]);

  const activeNeighbors = useMemo(() => {
    if (!hoveredId) {
      return null;
    }
    const set = new Set<string>([hoveredId]);
    for (const nb of layout.adjacency.get(hoveredId) || []) {
      set.add(nb);
    }
    return set;
  }, [hoveredId, layout.adjacency]);

  const unlinkedCount = layout.componentSizes
    .slice(1)
    .reduce((sum, n) => sum + n, 0);

  const firstUnlinkedNode = useMemo(
    () => layout.nodes.find((n) => n.componentIndex > 0),
    [layout.nodes],
  );

  return (
    <div ref={containerRef} id="svgContainer" className="full-tree-container">
      <div className="full-tree-badge">
        <span>
          All {layout.nodes.length.toLocaleString()} people ·{' '}
          {layout.bands.length} generations
        </span>
        {unlinkedCount > 0 && firstUnlinkedNode && (
          <button
            type="button"
            className="full-tree-island-btn"
            onClick={() => focusPerson(firstUnlinkedNode.id, 0.85, true)}
          >
            Jump to unlinked ({unlinkedCount})
          </button>
        )}
      </div>

      <div className="canvas-dock" role="toolbar" aria-label="Canvas controls">
        <Tooltip label="Zoom in" position="right">
          <button
            type="button"
            className="canvas-dock-btn"
            aria-label="Zoom in"
            onClick={() => {
              if (svgRef.current && zoomRef.current) {
                select(svgRef.current)
                  .transition()
                  .duration(180)
                  .call(zoomRef.current.scaleBy, 1.35);
              }
            }}
          >
            <IconPlus size={17} stroke={2} />
          </button>
        </Tooltip>
        <Tooltip label="Zoom out" position="right">
          <button
            type="button"
            className="canvas-dock-btn"
            aria-label="Zoom out"
            onClick={() => {
              if (svgRef.current && zoomRef.current) {
                select(svgRef.current)
                  .transition()
                  .duration(180)
                  .call(zoomRef.current.scaleBy, 1 / 1.35);
              }
            }}
          >
            <IconMinus size={17} stroke={2} />
          </button>
        </Tooltip>
        <div className="canvas-dock-divider" />
        <Tooltip label="Focus selected person" position="right">
          <button
            type="button"
            className="canvas-dock-btn"
            aria-label="Focus selected person"
            onClick={() => focusPerson(selection.id, 0.92, true)}
          >
            <IconFocusCentered size={17} stroke={1.9} />
          </button>
        </Tooltip>
        <Tooltip label={`Fit all ${layout.nodes.length} people`} position="right">
          <button
            type="button"
            className="canvas-dock-btn"
            aria-label="Fit entire tree on screen"
            onClick={() => fitAll(true)}
          >
            <IconMaximize size={16} stroke={1.9} />
          </button>
        </Tooltip>
        <div className="canvas-dock-divider" />
        <Tooltip label="Download full tree SVG" position="right">
          <button
            type="button"
            className="canvas-dock-btn"
            aria-label="Download full tree SVG"
            onClick={handleDownloadSvg}
          >
            <IconDownload size={16} stroke={1.9} />
          </button>
        </Tooltip>
      </div>

      <svg
        ref={svgRef}
        className="full-tree-svg"
        width="100%"
        height="100%"
        role="img"
        aria-label={`Full family tree showing all ${layout.nodes.length} people`}
      >
        <g ref={gRef}>
          {layout.bands.map((b, idx) => {
            const span =
              b.minYear !== undefined
                ? b.maxYear !== undefined && b.maxYear !== b.minYear
                  ? `${b.minYear}–${b.maxYear}`
                  : `${b.minYear}`
                : '';
            return (
              <g key={b.gen}>
                {idx % 2 === 1 && (
                  <rect
                    x={0}
                    y={b.y - 22}
                    width={layout.width}
                    height={b.height + 44}
                    fill={bandTint}
                  />
                )}
                <text
                  x={14}
                  y={b.y + 22}
                  fontSize="11"
                  fontWeight="700"
                  fill={textMuted}
                >
                  G{b.gen + 1}
                </text>
                {span && (
                  <text
                    x={14}
                    y={b.y + 36}
                    fontSize="9.5"
                    fill={textMuted}
                    opacity={0.8}
                  >
                    {span}
                  </text>
                )}
              </g>
            );
          })}

          {layout.edges.map((e) => {
            const dim =
              activeNeighbors !== null &&
              !activeNeighbors.has(e.fromId) &&
              !activeNeighbors.has(e.toId);
            const active =
              activeNeighbors !== null &&
              (e.fromId === hoveredId || e.toId === hoveredId);
            return (
              <path
                key={e.key}
                d={e.path}
                fill="none"
                stroke={
                  active
                    ? rootAccent
                    : e.kind === 'extraMarriage'
                      ? extraLinkColor
                      : linkColor
                }
                strokeWidth={active ? 2.2 : e.kind === 'marriage' ? 1.8 : 1.15}
                strokeDasharray={
                  e.kind === 'extraMarriage' ? '5 4' : undefined
                }
                opacity={dim ? 0.14 : active ? 1 : 0.72}
              />
            );
          })}

          {layout.nodes.map((n) => {
            const ci = n.gen % fills.length;
            const isSelected = n.id === selection.id;
            const dim = activeNeighbors !== null && !activeNeighbors.has(n.id);
            return (
              <g
                key={n.id}
                className="full-tree-node"
                transform={`translate(${n.x}, ${n.y})`}
                opacity={dim ? 0.22 : 1}
                onMouseEnter={() => setHoveredId(n.id)}
                onMouseLeave={() => setHoveredId(null)}
                onClick={() => {
                  prevSelectionRef.current = n.id;
                  onSelection({id: n.id, generation: 0});
                }}
              >
                <rect
                  width={n.width}
                  height={n.height}
                  rx={9}
                  ry={9}
                  fill={fills[ci]}
                  stroke={isSelected ? rootAccent : strokes[ci]}
                  strokeWidth={isSelected ? 2.8 : 1.25}
                />
                <text
                  x={10}
                  y={19}
                  fontSize="11"
                  fontWeight="700"
                  fontFamily="Lora, Georgia, serif"
                  fill={textPrimary}
                >
                  {n.firstLine}
                </text>
                {n.secondLine && (
                  <text
                    x={10}
                    y={33}
                    fontSize="10.5"
                    fontWeight="700"
                    fontFamily="Lora, Georgia, serif"
                    fill={textPrimary}
                  >
                    {n.secondLine}
                  </text>
                )}
                {n.years && (
                  <text
                    x={10}
                    y={n.secondLine ? 46 : 36}
                    fontSize="9.5"
                    fill={textMuted}
                  >
                    {n.years}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      </svg>
    </div>
  );
}
