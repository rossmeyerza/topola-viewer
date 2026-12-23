import {max, min} from 'd3-array';
import {interpolateNumber} from 'd3-interpolate';
import {BaseType, select, Selection} from 'd3-selection';
import 'd3-transition';
import {
  D3ZoomEvent,
  zoom,
  ZoomBehavior,
  ZoomedElementBaseType,
  zoomTransform,
} from 'd3-zoom';
import {IntlShape} from 'react-intl';
import {
  ANIMATION_FADE_MS,
  ANIMATION_MOVE_MS,
  ChartConfig,
  ClickInfo,
  createChart,
  LayoutNode,
  LayoutResult,
  Slot,
  StyleScheme,
  ViewState,
} from 'topola/core';
import {
  createModelGraph,
  ModelData,
  ModelGraph,
  PersonRecord,
} from 'topola/model';
import {
  createDetailedNodePlugin,
  createFancyConfig,
  DEFAULT_FANCY_THEME,
  FancyTheme,
  quayScheme,
} from 'topola/presets';
import {
  archivalChartCss,
  archivalGenerationScheme,
  archivalSexScheme,
} from './archival_schemes';
import {TextBoxTheme} from 'topola/toolkit';
import {PRIVATE_ID_PREFIX} from '../datasource/wikitree_api';
import {
  AllowedFont,
  ChartColors,
  DEFAULT_FONT_FAMILY,
  ensureChartFontLoaded,
  getFontFamilyStack,
  Ids,
  Occupations,
  Sex,
  Titles,
} from '../sidepanel/config/config';
import {ChartProps, ChartType} from './chart_types';
import {FullGraphChart, ViewerChart} from './full_graph_chart';
import {createTransitConfig, TransitLabels, TransitTheme} from './transit_look';

/** How much to zoom when using the +/- buttons. */
const ZOOM_FACTOR = 1.3;

type ViewerChartTheme = TextBoxTheme & FancyTheme & TransitTheme;

/** Returns whether the regular and bold faces of `font` are already loaded. */
function isChartFontLoaded(font: AllowedFont): boolean {
  if (typeof document === 'undefined' || !document.fonts?.check) {
    return true;
  }
  const quoted = font.includes(' ') ? `"${font}"` : font;
  return (
    document.fonts.check(`400 12px ${quoted}`) &&
    document.fonts.check(`700 12px ${quoted}`)
  );
}

/**
 * A node whose expander position on screen should be kept after the next
 * layout, given by its position in the scrollable container.
 */
interface ScrollAnchor {
  nodeId: string;
  slot: Slot;
  x: number;
  y: number;
  /** Set when the click expanded a branch. */
  revealed?: Slot;
}

/** Converts a layout coordinate into the scrollable container's coordinates. */
function toContainerPoint(
  layout: LayoutResult,
  offsetX: number,
  offsetY: number,
  scale: number,
  x: number,
  y: number,
): [number, number] {
  return [
    offsetX + (layout.origin[0] + x) * scale,
    offsetY + (layout.origin[1] + y) * scale,
  ];
}

/** Returns the nodes of the branch shown again under or above a node. */
function getRevealedNodes(
  layout: LayoutResult,
  nodeId: string,
  revealed: Slot,
): LayoutNode[] {
  const revealedIds = new Set<string>();
  for (const link of layout.links) {
    if (link.kind !== 'parentChild') {
      continue;
    }
    if (revealed === 'children') {
      if (link.fromNodeId === nodeId && link.fromSlot === 'children') {
        revealedIds.add(link.toNodeId);
      }
    } else if (link.toNodeId === nodeId && link.toSlot === revealed) {
      revealedIds.add(link.fromNodeId);
    }
  }
  return layout.nodes.filter((node) => revealedIds.has(node.id));
}

function transitLabels(intl: IntlShape): TransitLabels {
  return {
    title: intl.formatMessage({
      id: 'transit.title',
      defaultMessage: 'Family transit map',
    }),
    zone: (relativeGeneration) =>
      intl.formatMessage(
        {id: 'transit.zone', defaultMessage: 'Zone {zone}'},
        {
          zone:
            relativeGeneration > 0
              ? `+${relativeGeneration}`
              : String(relativeGeneration).replace('-', '\u2212'),
        },
      ),
    person: intl.formatMessage({
      id: 'transit.person',
      defaultMessage: 'Person',
    }),
    marriage: intl.formatMessage({
      id: 'transit.marriage',
      defaultMessage: 'Marriage',
    }),
    otherMarriage: intl.formatMessage({
      id: 'transit.other_marriage',
      defaultMessage: 'Another marriage of the same person',
    }),
  };
}

/**
 * Called when the view is dragged with the mouse.
 *
 * @param size the size of the chart
 */
function zoomed(
  size: [number, number],
  event: D3ZoomEvent<ZoomedElementBaseType, unknown>,
) {
  const parent = select('#svgContainer').node() as Element;

  const scale = event.transform.k;
  const offsetX = max([0, (parent.clientWidth - size[0] * scale) / 2]);
  const offsetY = max([0, (parent.clientHeight - size[1] * scale) / 2]);
  select('#chartSvg')
    .attr('width', size[0] * scale)
    .attr('height', size[1] * scale)
    .attr('transform', `translate(${offsetX}, ${offsetY})`);
  select('#chart').attr('transform', `scale(${scale})`);

  parent.scrollLeft = -event.transform.x;
  parent.scrollTop = -event.transform.y;
}

/** Called when the scrollbars are used. */
function scrolled() {
  const parent = select('#svgContainer').node() as Element;
  const x = parent.scrollLeft + parent.clientWidth / 2;
  const y = parent.scrollTop + parent.clientHeight / 2;
  const scale = zoomTransform(parent).k;
  select(parent).call(zoom().translateTo, x / scale, y / scale);
}

/** Returns the element's usable width and height by subtracting the assumed scrollbar size. */
function getScrollbarAwareSize(
  element: Element,
  scrollbarSize = 20,
): [number, number] {
  const htmlElement = element as HTMLElement;
  return [
    htmlElement.clientWidth - scrollbarSize,
    htmlElement.clientHeight - scrollbarSize,
  ];
}

/**
 * Calculates the allowed zoom scale range.
 * Sets the minimum scale so the chart cannot zoom out beyond full visibility,
 * and fixes the maximum scale at 2.
 */
function calculateScaleExtent(
  parent: Element,
  scale: number,
  layout: Pick<LayoutResult, 'size'>,
): [number, number] {
  const [availWidth, availHeight] = getScrollbarAwareSize(parent);

  // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
  const zoomOutFactor = min([
    1,
    scale,
    availWidth / layout.size[0],
    availHeight / layout.size[1],
  ])!;

  // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
  return [max([0.04, zoomOutFactor])!, 2];
}

function buildSchemes(
  colors: ChartColors | undefined,
  graph: ModelGraph,
  isDark: boolean,
): StyleScheme[] {
  switch (colors) {
    case ChartColors.NO_COLOR:
      return [quayScheme(graph)];
    case ChartColors.COLOR_BY_SEX:
      return [archivalSexScheme(isDark, graph), quayScheme(graph)];
    case ChartColors.COLOR_BY_GENERATION:
    default:
      return [archivalGenerationScheme(isDark), quayScheme(graph)];
  }
}

export class ChartWrapper {
  private chart?: ViewerChart<ViewerChartTheme>;
  /** The d3 zoom behavior object. */
  private zoomBehavior?: ZoomBehavior<Element, unknown>;
  private graph?: ModelGraph;
  private lastData?: ModelData;
  private lastChartType?: ChartType;
  private lastStartIndi?: string;
  private latestProps?: ChartProps;
  private lastLayout?: LayoutResult;
  private collapsed = new Set<`${string}:${Slot}`>();
  /** Whether the next layout should scroll the start person into view. */
  private resetPositionOnLayout = false;
  /**
   * Keeps centering the start person when the initial layout ran before the
   * chart's web font finished loading and Topola remeasures once it arrives.
   */
  private recenterOnFontLoad = false;
  /** Node to keep in place after the next expander layout. */
  private scrollAnchor?: ScrollAnchor;

  /**
   * Keeps the viewport in step with the chart. The chart reports every layout
   * here, also the ones it starts itself, e.g. when its font has loaded.
   */
  private readonly handleLayout = (
    layout: LayoutResult,
    info: {animated: boolean},
  ) => {
    this.lastLayout = layout;
    const anchor = this.scrollAnchor;
    this.scrollAnchor = undefined;
    const activeFont = this.latestProps?.fontFamily ?? DEFAULT_FONT_FAMILY;
    const resetPosition =
      this.resetPositionOnLayout || (!anchor && this.recenterOnFontLoad);
    this.syncViewport(layout, {
      animate: info.animated,
      resetPosition,
      anchor,
    });
    this.resetPositionOnLayout = false;
    if (this.recenterOnFontLoad && isChartFontLoaded(activeFont)) {
      this.recenterOnFontLoad = false;
    }
  };

  private viewState(props: ChartProps): ViewState {
    return {
      startIndi: props.selection.id,
      baseGeneration: props.selection.generation,
      collapsed: this.collapsed,
    };
  }

  zoom(factor: number) {
    this.recenterOnFontLoad = false;
    const parent = select('#svgContainer') as Selection<
      Element,
      unknown,
      BaseType,
      unknown
    >;
    this.zoomBehavior?.scaleBy(parent, factor);
  }

  resetView() {
    this.recenterOnFontLoad = false;
    const layout = this.lastLayout;
    const parent = select('#svgContainer').node() as Element | null;
    if (!layout || !parent) {
      return;
    }
    if (this.zoomBehavior) {
      const sel = select(parent) as Selection<
        Element,
        unknown,
        BaseType,
        unknown
      >;
      sel.call(this.zoomBehavior.scaleTo, 1);
    }
    this.syncViewport(layout, {animate: true, resetPosition: true});
  }

  fitToScreen() {
    this.recenterOnFontLoad = false;
    const layout = this.lastLayout;
    const parent = select('#svgContainer').node() as Element | null;
    if (!layout || !parent) {
      return;
    }
    const [availW, availH] = getScrollbarAwareSize(parent);
    const fitScale = Math.max(
      0.04,
      Math.min(
        1,
        (availW - 48) / Math.max(1, layout.size[0]),
        (availH - 48) / Math.max(1, layout.size[1]),
      ),
    );
    if (this.zoomBehavior) {
      const sel = select(parent) as Selection<
        Element,
        unknown,
        BaseType,
        unknown
      >;
      sel.call(this.zoomBehavior.scaleTo, fitScale);
    }
    const offsetX = Math.max(0, (parent.clientWidth - layout.size[0] * fitScale) / 2);
    const offsetY = Math.max(0, (parent.clientHeight - layout.size[1] * fitScale) / 2);
    select('#chartSvg')
      .attr('width', layout.size[0] * fitScale)
      .attr('height', layout.size[1] * fitScale)
      .attr('transform', `translate(${offsetX}, ${offsetY})`);
    select('#chart').attr('transform', `scale(${fitScale})`);
    parent.scrollLeft = Math.max(0, (layout.size[0] * fitScale - parent.clientWidth) / 2);
    parent.scrollTop = Math.max(0, (layout.size[1] * fitScale - parent.clientHeight) / 2);
  }

  /** Scrolls a person into view without selecting them. */
  showPerson(id: string) {
    const layout = this.lastLayout;
    const node = layout?.nodes.find(
      (n) => n.indiId === id || n.spouseId === id,
    );
    const parent = select('#svgContainer') as Selection<
      Element,
      unknown,
      BaseType,
      unknown
    >;
    if (layout && node && this.zoomBehavior) {
      this.recenterOnFontLoad = false;
      const x = layout.origin[0] + node.x;
      const y = layout.origin[1] + node.y;
      parent.call(this.zoomBehavior.scaleTo, 1);
      parent.call(this.zoomBehavior.translateTo, x, y);
    }
  }

  dispose() {
    this.chart?.dispose();
    this.chart = undefined;
  }

  /** Expands all the collapsed branches, from the next render. */
  expandAll() {
    this.collapsed.clear();
  }

  private captureScrollAnchor(
    nodeId: string,
    slot: Slot,
    expanding: boolean,
  ): ScrollAnchor | undefined {
    const layout = this.lastLayout;
    const parent = select('#svgContainer').node() as Element | null;
    if (!layout || !parent) {
      return undefined;
    }
    const node = layout.nodes.find((n) => n.id === nodeId);
    if (!node) {
      return undefined;
    }
    const scale = zoomTransform(parent).k;
    const offsetX =
      max([0, (parent.clientWidth - layout.size[0] * scale) / 2]) ?? 0;
    const offsetY =
      max([0, (parent.clientHeight - layout.size[1] * scale) / 2]) ?? 0;
    const anchorOffset = node.expanderAnchors[slot];
    const [x, y] = toContainerPoint(
      layout,
      offsetX,
      offsetY,
      scale,
      node.x + anchorOffset.x,
      node.y + anchorOffset.y,
    );
    return {
      nodeId,
      slot,
      x,
      y,
      revealed: expanding ? slot : undefined,
    };
  }

  private handlePersonClick = (info: ClickInfo) => {
    const props = this.latestProps;
    if (!props) {
      return;
    }
    const selection = {id: info.id, generation: info.generation};
    if (info.modifiers.shiftKey) {
      // Shift+click updates the details tab without changing the root selection in the chart.
      props.onDetailSelection(selection);
    } else {
      props.onSelection(selection);
    }
  };

  private handleExpanderClick = ({
    nodeId,
    slot,
  }: {
    nodeId: string;
    slot: Slot;
  }) => {
    if (!this.chart || !this.latestProps) {
      return;
    }
    const key: `${string}:${Slot}` = `${nodeId}:${slot}`;
    const expanding = this.collapsed.has(key);
    if (expanding) {
      this.collapsed.delete(key);
    } else {
      this.collapsed.add(key);
    }
    this.recenterOnFontLoad = false;
    this.scrollAnchor = this.captureScrollAnchor(nodeId, slot, expanding);
    const shouldAnimate =
      !this.latestProps.freezeAnimation &&
      this.latestProps.chartType !== ChartType.Fancy;
    this.chart.patchConfig({animate: shouldAnimate});
    this.chart.update(this.viewState(this.latestProps));
  };

  /** In the transit map, clicking a marriage folds or unfolds its children. */
  private handleFamilyClick = (info: ClickInfo) => {
    this.handleExpanderClick({nodeId: info.nodeId, slot: 'children'});
  };

  private buildConfig(
    props: ChartProps,
    graph: ModelGraph,
    intl: IntlShape,
    animate: boolean,
  ): ChartConfig<ViewerChartTheme> {
    const locale = intl.locale;
    const fontFamily = getFontFamilyStack(
      props.fontFamily ?? DEFAULT_FONT_FAMILY,
    );
    const isDark = props.colorScheme === 'dark';
    const colorTarget = props.colorTarget ?? 'background';
    const schemes = buildSchemes(props.colors, graph, isDark);

    if (props.chartType === ChartType.Fancy) {
      const fancy = createFancyConfig({
        model: graph,
        schemes,
        animate: false,
        expanders: false,
        updateSvgSize: false,
        maxDescendantGenerations: props.generationsDown,
        theme: {
          ...DEFAULT_FANCY_THEME,
          fontFamily,
          colorTarget,
          textColor: isDark ? '#f2ebe1' : '#241e18',
          linkColor: isDark ? '#6c5f4e' : '#b7a68d',
        },
        onPersonClick: this.handlePersonClick,
        onLayout: this.handleLayout,
      });
      return fancy as ChartConfig<ViewerChartTheme>;
    }

    const hideId = (person: PersonRecord) =>
      props.hideIds === Ids.HIDE ||
      Boolean(person.hideId) ||
      person.id.startsWith(PRIVATE_ID_PREFIX);
    const hideSex = props.hideSex === Sex.HIDE;

    if (props.chartType === ChartType.Transit) {
      const transit = createTransitConfig({
        graph,
        locale,
        labels: transitLabels(intl),
        schemes,
        coloredLines: props.colors !== ChartColors.NO_COLOR,
        fontFamily,
        colorTarget,
        hideId,
        hideSex,
        animate,
        maxAncestorGenerations: props.generationsUp,
        maxDescendantGenerations: props.generationsDown,
        onPersonClick: this.handlePersonClick,
        onFamilyClick: this.handleFamilyClick,
        onExpanderClick: this.handleExpanderClick,
        onLayout: this.handleLayout,
      });
      return transit as ChartConfig<ViewerChartTheme>;
    }

    const nodePlugin = createDetailedNodePlugin({
      model: graph,
      locale,
      hideId,
      hideSex,
      showOccupations: props.occupations === Occupations.SHOW,
      showTitles: props.titles === Titles.SHOW,
    });

    return {
      graph,
      chart:
        props.chartType === ChartType.Relatives ? 'relatives' : 'hourglass',
      direction: 'down',
      maxAncestorGenerations: props.generationsUp,
      maxDescendantGenerations: props.generationsDown,
      expanders: true,
      animate,
      updateSvgSize: false,
      nodePlugin,
      schemes,
      overrideCss: archivalChartCss(isDark),
      theme: {
        fontFamily,
        colorTarget,
        boxFill: isDark ? '#241f1a' : '#fffdf9',
        boxStroke: isDark ? '#584c3d' : '#cbbca4',
        boxStrokeWidth: 1.4,
        underlayFill: isDark ? '#141210' : '#f4efe4',
        textColor: isDark ? '#f2ebe1' : '#241e18',
        cornerRadius: 10,
        padding: {top: 10, right: 14, bottom: 10, left: 14},
        siblingSpacing: 18,
        generationSpacing: 46,
        margin: 56,
        linkColor: isDark ? '#6e604f' : '#a9977d',
        linkStrokeWidth: 1.6,
      },
      onPersonClick: this.handlePersonClick,
      onExpanderClick: this.handleExpanderClick,
      onLayout: this.handleLayout,
    };
  }

  private syncViewport(
    layout: LayoutResult,
    options: {
      animate: boolean;
      resetPosition: boolean;
      anchor?: ScrollAnchor;
    },
  ) {
    const svg = select('#chartSvg');
    const parent = select('#svgContainer').node() as Element | null;
    if (!parent) {
      return;
    }
    const scale = zoomTransform(parent).k;
    const extent: [number, number] = calculateScaleExtent(
      parent,
      scale,
      layout,
    );

    this.zoomBehavior = zoom()
      .scaleExtent(extent)
      .translateExtent([[0, 0], layout.size])
      .on('zoom', (event) => zoomed(layout.size, event));

    select(parent).on('scroll', scrolled).call(this.zoomBehavior);

    const scrollTopTween = (scrollTop: number) => () => {
      const i = interpolateNumber(parent.scrollTop, scrollTop);
      return (t: number) => {
        parent.scrollTop = i(t);
      };
    };
    const scrollLeftTween = (scrollLeft: number) => () => {
      const i = interpolateNumber(parent.scrollLeft, scrollLeft);
      return (t: number) => {
        parent.scrollLeft = i(t);
      };
    };

    const dx = parent.clientWidth / 2 - layout.origin[0] * scale;
    const dy = parent.clientHeight / 2 - layout.origin[1] * scale;
    const offsetX =
      max([0, (parent.clientWidth - layout.size[0] * scale) / 2]) ?? 0;
    const offsetY =
      max([0, (parent.clientHeight - layout.size[1] * scale) / 2]) ?? 0;

    let targetScrollLeft: number | undefined;
    let targetScrollTop: number | undefined;
    if (options.resetPosition) {
      targetScrollLeft = -dx;
      targetScrollTop = -dy;
    } else if (options.anchor) {
      // After a click on a [+]/[-] button, keep the clicked node where it was
      // on the screen, so that the branch appears or disappears around it.
      const anchor = options.anchor;
      const anchorNode = layout.nodes.find((node) => node.id === anchor.nodeId);
      if (anchorNode) {
        const anchorOffset = anchorNode.expanderAnchors[anchor.slot];
        const [anchorX, anchorY] = toContainerPoint(
          layout,
          offsetX,
          offsetY,
          scale,
          anchorNode.x + anchorOffset.x,
          anchorNode.y + anchorOffset.y,
        );
        let scrollLeft = parent.scrollLeft + anchorX - anchor.x;
        let scrollTop = parent.scrollTop + anchorY - anchor.y;

        // In a wide chart, the branch shown again by a [+] button can be far
        // from the button. If it would be out of view, center it.
        const revealed = anchor.revealed
          ? getRevealedNodes(layout, anchorNode.id, anchor.revealed)
          : [];
        if (revealed.length > 0) {
          const [revealedX, revealedY] = toContainerPoint(
            layout,
            offsetX,
            offsetY,
            scale,
            revealed.reduce((sum, node) => sum + node.x, 0) / revealed.length,
            revealed.reduce((sum, node) => sum + node.y, 0) / revealed.length,
          );
          const margin = 100;
          if (
            revealedX < scrollLeft + margin ||
            revealedX > scrollLeft + parent.clientWidth - margin
          ) {
            scrollLeft = revealedX - parent.clientWidth / 2;
          }
          if (
            revealedY < scrollTop + margin ||
            revealedY > scrollTop + parent.clientHeight - margin
          ) {
            scrollTop = revealedY - parent.clientHeight / 2;
          }
        }
        targetScrollLeft = scrollLeft;
        targetScrollTop = scrollTop;
      }
    }

    // Interrupt any in-flight viewport transition so rapid clicks stay synchronized.
    svg.interrupt();

    if (options.animate) {
      const svgTransition = svg
        .transition()
        .delay(ANIMATION_FADE_MS)
        .duration(ANIMATION_MOVE_MS);
      svgTransition
        .attr('transform', `translate(${offsetX}, ${offsetY})`)
        .attr('width', layout.size[0] * scale)
        .attr('height', layout.size[1] * scale);
      if (targetScrollLeft !== undefined && targetScrollTop !== undefined) {
        svgTransition
          .tween('scrollLeft', scrollLeftTween(targetScrollLeft))
          .tween('scrollTop', scrollTopTween(targetScrollTop));
      }
    } else {
      svg
        .attr('transform', `translate(${offsetX}, ${offsetY})`)
        .attr('width', layout.size[0] * scale)
        .attr('height', layout.size[1] * scale);
      if (targetScrollLeft !== undefined && targetScrollTop !== undefined) {
        parent.scrollLeft = targetScrollLeft;
        parent.scrollTop = targetScrollTop;
      }
    }
  }

  /**
   * Renders the chart or performs a transition animation to a new state,
   * retaining a single Topola 4 `Chart` instance across config toggles.
   */
  renderChart(
    props: ChartProps,
    intl: IntlShape,
    args: {
      initialRender: boolean;
      resetPosition: boolean;
      limitsChanged?: boolean;
      expandAll?: boolean;
    } = {
      initialRender: false,
      resetPosition: false,
    },
  ) {
    this.latestProps = props;

    // Nothing changed — the SVG is already correct. Skip re-render.
    if (
      !args.initialRender &&
      !args.resetPosition &&
      !args.limitsChanged &&
      !args.expandAll
    ) {
      return;
    }

    // Freeze changing selection after initial rendering.
    if (
      this.chart &&
      !args.initialRender &&
      !args.limitsChanged &&
      !args.expandAll &&
      props.freezeAnimation
    ) {
      return;
    }

    const activeFont = props.fontFamily ?? DEFAULT_FONT_FAMILY;
    void ensureChartFontLoaded(activeFont);

    // Everyone has a chart of its own, which is made for one set of data.
    const isEveryone = props.chartType === ChartType.Everyone;
    const wasEveryone = this.lastChartType === ChartType.Everyone;
    if (
      isEveryone !== wasEveryone ||
      (isEveryone && this.lastData !== props.data)
    ) {
      this.dispose();
    }

    if (!this.graph || this.lastData !== props.data) {
      this.graph = createModelGraph(props.data);
      this.lastData = props.data;
    }

    if (
      this.lastChartType !== props.chartType ||
      this.lastStartIndi !== props.selection.id
    ) {
      this.collapsed.clear();
      this.lastChartType = props.chartType;
      this.lastStartIndi = props.selection.id;
    }

    const isFirstMount = !this.chart;
    const shouldAnimate =
      !isFirstMount &&
      !args.initialRender &&
      !props.freezeAnimation &&
      props.chartType !== ChartType.Fancy;

    // The viewport follows from handleLayout.
    this.resetPositionOnLayout = args.resetPosition;
    this.recenterOnFontLoad =
      args.resetPosition && !isChartFontLoaded(activeFont);
    const viewState = this.viewState(props);
    let chart = this.chart;
    if (!chart) {
      const containerNode = select('#chart').node() as HTMLElement | null;
      if (containerNode) {
        containerNode.innerHTML = '';
      }
      const config = this.buildConfig(props, this.graph, intl, false);
      chart =
        isEveryone && containerNode
          ? new FullGraphChart(containerNode, props.data, config)
          : createChart<ViewerChartTheme>({svg: '#chart', config});
      this.chart = chart;
      chart.update(viewState);
    } else if (args.initialRender) {
      // A different look or different data: nothing of the old config stays.
      chart.setConfig(
        this.buildConfig(props, this.graph, intl, false),
        viewState,
      );
    } else if (args.limitsChanged) {
      const limitPatch =
        props.chartType === ChartType.Fancy
          ? {maxDescendantGenerations: props.generationsDown}
          : {
              maxAncestorGenerations: props.generationsUp,
              maxDescendantGenerations: props.generationsDown,
            };
      chart.patchConfig({...limitPatch, animate: shouldAnimate}, viewState);
    } else {
      chart.patchConfig({animate: shouldAnimate});
      chart.update(viewState);
    }

    if (props.chartType !== ChartType.Fancy) {
      chart.patchConfig({animate: true});
    }
  }
}

export {ZOOM_FACTOR};
