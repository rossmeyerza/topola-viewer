import {select} from 'd3-selection';
import {
  ChartConfig,
  createCanvasTextMeasurer,
  createLinkRouter,
  LayoutLink,
  LayoutNode,
  LayoutResult,
  MeasuredNode,
  Problem,
  ViewState,
} from 'topola/core';
import {ModelData} from 'topola/model';
import {TextBoxTheme} from 'topola/toolkit';
import {
  FullGraphPlan,
  PlacedFullGraph,
  placeFullGraph,
  planFullGraph,
} from '../util/full_graph_layout';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** The methods of a Topola chart that the viewer uses. */
export interface ViewerChart<TTheme extends TextBoxTheme> {
  setConfig(config: ChartConfig<TTheme>, viewState?: ViewState): unknown;
  patchConfig(
    patch: Partial<ChartConfig<TTheme>>,
    viewState?: ViewState,
  ): unknown;
  update(viewState: ViewState): unknown;
  dispose(): void;
}

/** The link of an only child with a smaller step is drawn straight. */
const SMALLEST_STEP = 4;

let nextInstance = 0;

/**
 * Draws every person of the data once, with the node plug-in, the theme and
 * the colours of a Topola chart config.
 *
 * Topola has no layout for this: both of its layouts start from one person and
 * leave out the people who are not related to them. This chart brings its own
 * places, and takes everything that can be seen from the config.
 */
export class FullGraphChart<
  TTheme extends TextBoxTheme,
> implements ViewerChart<TTheme> {
  private readonly scope = `topola-everyone-${++nextInstance}`;
  private readonly plan: FullGraphPlan;
  private readonly measurer = createCanvasTextMeasurer(document);
  private readonly style = document.createElementNS(SVG_NS, 'style');
  private readonly root = document.createElementNS(SVG_NS, 'g');
  private readonly links = document.createElementNS(SVG_NS, 'g');
  private readonly nodes = document.createElementNS(SVG_NS, 'g');
  private placed?: PlacedFullGraph;
  private viewState?: ViewState;

  constructor(
    target: Element,
    data: ModelData,
    private config: ChartConfig<TTheme>,
  ) {
    this.plan = planFullGraph(data);
    this.root.setAttribute('class', this.scope);
    this.links.setAttribute('class', 'links');
    this.nodes.setAttribute('class', 'nodes');
    this.root.append(this.links, this.nodes);
    target.append(this.style, this.root);
    document.fonts?.addEventListener('loadingdone', this.handleFontLoad);
  }

  setConfig(config: ChartConfig<TTheme>, viewState?: ViewState) {
    this.config = config;
    this.placed = undefined;
    this.redraw(viewState);
  }

  patchConfig(patch: Partial<ChartConfig<TTheme>>, viewState?: ViewState) {
    this.config = {...this.config, ...patch};
    if (viewState) {
      this.redraw(viewState);
    }
  }

  update(viewState: ViewState) {
    this.redraw(viewState);
  }

  dispose() {
    document.fonts?.removeEventListener('loadingdone', this.handleFontLoad);
    this.style.remove();
    this.root.remove();
  }

  /** Text gets another width when its font arrives, so measure it again. */
  private readonly handleFontLoad = () => {
    this.measurer.invalidate?.();
    this.placed = undefined;
    this.redraw(this.viewState);
  };

  private get theme(): TTheme {
    return {
      additionalMarriageDash: '2',
      ...this.config.nodePlugin.defaultTheme,
      ...this.config.theme,
    } as TTheme;
  }

  private place(theme: TTheme): PlacedFullGraph {
    const problems: Problem[] = [];
    const measured: Map<string, MeasuredNode> =
      this.config.nodePlugin.sizeNodes([...this.plan.nodes.values()], {
        direction: 'down',
        theme,
        measurer: this.measurer,
        problems,
      });
    return placeFullGraph(this.plan, measured, {
      siblingSpacing: theme.siblingSpacing,
      generationSpacing: theme.generationSpacing,
      margin: typeof theme.margin === 'number' ? theme.margin : 0,
    });
  }

  private redraw(viewState: ViewState | undefined) {
    if (!viewState) {
      return;
    }
    const isUpdate = this.viewState !== undefined;
    this.viewState = viewState;
    const theme = this.theme;
    this.placed ??= this.place(theme);
    const layout = this.createLayout(this.placed, viewState);
    this.style.textContent = this.createCss(theme);
    this.root.setAttribute('transform', `translate(${layout.origin})`);
    this.drawLinks(layout, this.placed, theme, viewState);
    this.nodes.replaceChildren(
      ...layout.nodes.map((node) => this.drawNode(node, theme, viewState)),
    );
    this.config.onLayout?.(layout, {
      animated: isUpdate && Boolean(this.config.animate),
    });
  }

  /** Describes the chart as Topola does, seen from the selected person. */
  private createLayout(
    placed: PlacedFullGraph,
    {startIndi, baseGeneration = 0}: ViewState,
  ): LayoutResult {
    const startId = this.plan.nodeOfPerson.get(startIndi);
    const start = placed.nodes.find((n) => n.id === startId) ?? placed.nodes[0];
    const origin: [number, number] = [start?.x ?? 0, start?.y ?? 0];
    return {
      direction: 'down',
      size: placed.size,
      origin,
      nodes: placed.nodes.map((node) => ({
        ...node,
        x: node.x - origin[0],
        y: node.y - origin[1],
        generation: node.generation - start.generation + baseGeneration,
        isRoot: node.id === startId,
      })),
      links: this.plan.links,
      problems: [],
    };
  }

  /** Puts the rules in the order in which Topola writes its stylesheet. */
  private createCss(theme: TTheme): string {
    const {nodePlugin, schemes = [], overrideCss = ''} = this.config;
    const scope = `.${this.scope}`;
    return [
      `${scope} text { font-family: ${theme.fontFamily}; }`,
      `${scope} .link { fill: none; stroke: ${theme.linkColor}; stroke-width: ${theme.linkStrokeWidth}px; }`,
      `${scope} .additional-marriage { stroke-dasharray: ${theme.additionalMarriageDash}; }`,
      `${scope} .person-region { cursor: pointer; }`,
      nodePlugin.getCss?.(scope, theme, schemes) ?? '',
      ...schemes.map((scheme) => scheme.getCss?.(scope) ?? ''),
      overrideCss.replaceAll('{scope}', scope),
    ].join('\n\n');
  }

  private drawLinks(
    layout: LayoutResult,
    placed: PlacedFullGraph,
    theme: TTheme,
    viewState: ViewState,
  ) {
    const route = createLinkRouter(layout, theme);
    const childCount = new Map<string, number>();
    for (const {kind, fromNodeId} of layout.links) {
      if (kind === 'parentChild') {
        childCount.set(fromNodeId, (childCount.get(fromNodeId) ?? 0) + 1);
      }
    }
    const paths = layout.links.map((link) => {
      const points = route(link);
      const laneY = placed.laneY.get(link.id);
      if (laneY !== undefined && points.length === 4) {
        points[1].y = points[2].y = laneY - layout.origin[1];
        // Brothers and sisters share the line that comes from their parents.
        const isOnlyChild = childCount.get(link.fromNodeId) === 1;
        if (
          isOnlyChild &&
          Math.abs(points[0].x - points[3].x) < SMALLEST_STEP
        ) {
          points[0].x = points[1].x = points[3].x;
        }
      }
      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('class', this.linkClass(link, viewState));
      path.setAttribute(
        'd',
        `M ${points.map((p) => `${p.x} ${p.y}`).join(' L ')}`,
      );
      return path;
    });
    this.links.replaceChildren(...paths);
  }

  private linkClass(link: LayoutLink, viewState: ViewState): string {
    return [
      'link',
      link.kind === 'additionalMarriage' && 'additional-marriage',
      ...(this.config.schemes ?? []).map((scheme) =>
        scheme.classifyLink?.({link, viewState}),
      ),
    ]
      .filter(Boolean)
      .join(' ');
  }

  private drawNode(
    node: LayoutNode,
    theme: TTheme,
    viewState: ViewState,
  ): SVGGElement {
    const group = document.createElementNS(SVG_NS, 'g');
    group.setAttribute('class', 'node');
    group.setAttribute('data-node-id', node.id);
    group.setAttribute('transform', `translate(${node.x}, ${node.y})`);
    const context = {
      nodeId: node.id,
      generation: node.generation,
      viewState,
    };
    const schemes = this.config.schemes ?? [];
    const addClasses = (element: SVGElement, tokens: (string | undefined)[]) =>
      element.classList.add(...tokens.filter((t): t is string => Boolean(t)));
    this.config.nodePlugin.drawNode(group, node, {
      direction: 'down',
      theme,
      instanceId: this.scope,
      helpers: {
        // Nothing moves in this chart: attributes get their value at once.
        move: (element, attributes) =>
          Object.entries(attributes).forEach(([name, value]) =>
            element.setAttribute(name, String(value)),
          ),
        appear: () => undefined,
        disappear: (element) => element.remove(),
        markPerson: (element, personId) => {
          addClasses(element, [
            'person-region',
            ...schemes.map((s) => s.classifyPerson?.({...context, personId})),
          ]);
          this.addClickHandler(element, node, personId);
        },
        markFamily: (element, familyId) =>
          addClasses(element, [
            'family-region',
            ...schemes.map((s) => s.classifyFamily?.({...context, familyId})),
          ]),
      },
    });
    return group;
  }

  private addClickHandler(element: SVGElement, node: LayoutNode, id: string) {
    select(element).on('click', (event: MouseEvent) => {
      event.stopPropagation();
      const {shiftKey, ctrlKey, altKey, metaKey} = event;
      this.config.onPersonClick?.({
        id,
        nodeId: node.id,
        generation: node.generation,
        modifiers: {shiftKey, ctrlKey, altKey, metaKey},
        event,
      });
    });
  }
}
