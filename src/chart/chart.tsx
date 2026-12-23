import {Tooltip} from '@mantine/core';
import {
  IconArrowsMaximize,
  IconFocusCentered,
  IconMaximize,
  IconMinus,
  IconPlus,
} from '@tabler/icons-react';
import {useEffect, useMemo, useRef} from 'react';
import {useIntl} from 'react-intl';
import {PlaceDisplay} from '../sidepanel/config/config';
import {DEFAULT_PLACE_DISPLAY_COUNT, shortenPlace} from '../util/place_util';
import {usePrevious} from '../util/previous-hook';
import {ChartProps, ChartType} from './chart_types';
import {ChartWrapper, ZOOM_FACTOR} from './chart_wrapper';
import {EveryoneBadge} from './everyone_badge';

export function Chart(props: ChartProps) {
  const chartWrapper = useRef(new ChartWrapper());
  const prevProps = usePrevious(props);
  const intl = useIntl();
  const prevLocale = usePrevious(intl.locale);

  const placeDisplay = props.placeDisplay ?? PlaceDisplay.FULL;
  const placeCount = props.placeCount ?? DEFAULT_PLACE_DISPLAY_COUNT;

  const processedData = useMemo(() => {
    if (placeDisplay === PlaceDisplay.FULL) {
      return props.data;
    }
    return {
      ...props.data,
      indis: props.data.indis.map((indi) => ({
        ...indi,
        birth: indi.birth
          ? {
              ...indi.birth,
              place: shortenPlace(indi.birth.place, placeDisplay, placeCount),
            }
          : undefined,
        death: indi.death
          ? {
              ...indi.death,
              place: shortenPlace(indi.death.place, placeDisplay, placeCount),
            }
          : undefined,
      })),
      fams: props.data.fams.map((fam) => ({
        ...fam,
        marriage: fam.marriage
          ? {
              ...fam.marriage,
              place: shortenPlace(fam.marriage.place, placeDisplay, placeCount),
            }
          : undefined,
      })),
    };
  }, [props.data, placeDisplay, placeCount]);

  useEffect(() => {
    const wrapper = chartWrapper.current;
    return () => {
      wrapper.dispose();
    };
  }, []);

  useEffect(() => {
    const propsWithProcessedData: ChartProps = {...props, data: processedData};
    if (prevProps) {
      const expandAllChanged =
        props.expandAllRequest !== prevProps.expandAllRequest;
      if (expandAllChanged || props.data !== prevProps.data) {
        chartWrapper.current.expandAll();
      }
      const initialRender =
        props.data !== prevProps.data ||
        props.chartType !== prevProps.chartType ||
        props.colors !== prevProps.colors ||
        props.colorTarget !== prevProps.colorTarget ||
        props.fontFamily !== prevProps.fontFamily ||
        props.hideIds !== prevProps.hideIds ||
        props.hideSex !== prevProps.hideSex ||
        props.occupations !== prevProps.occupations ||
        props.titles !== prevProps.titles ||
        props.placeDisplay !== prevProps.placeDisplay ||
        props.placeCount !== prevProps.placeCount ||
        props.colorScheme !== prevProps.colorScheme ||
        intl.locale !== prevLocale;
      const limitsChanged =
        props.generationsUp !== prevProps.generationsUp ||
        props.generationsDown !== prevProps.generationsDown;
      const resetPosition =
        props.chartType !== prevProps.chartType ||
        props.data !== prevProps.data ||
        props.selection.id !== prevProps.selection.id ||
        props.selection.generation !== prevProps.selection.generation ||
        limitsChanged ||
        expandAllChanged;
      chartWrapper.current.renderChart(propsWithProcessedData, intl, {
        initialRender,
        resetPosition,
        limitsChanged,
        expandAll: expandAllChanged,
      });
    } else {
      chartWrapper.current.renderChart(propsWithProcessedData, intl, {
        initialRender: true,
        resetPosition: true,
      });
      props.onFirstRender?.();
    }
  });

  const canExpandAll =
    props.chartType !== ChartType.Fancy &&
    props.chartType !== ChartType.Donatso &&
    props.chartType !== ChartType.Everyone;

  return (
    <div id="svgContainer">
      <div className="canvas-dock" role="toolbar" aria-label="Canvas controls">
        <Tooltip label="Zoom in" position="right">
          <button
            type="button"
            className="canvas-dock-btn"
            aria-label="Zoom in"
            onClick={() => chartWrapper.current.zoom(ZOOM_FACTOR)}
          >
            <IconPlus size={17} stroke={2} />
          </button>
        </Tooltip>
        <Tooltip label="Zoom out" position="right">
          <button
            type="button"
            className="canvas-dock-btn"
            aria-label="Zoom out"
            onClick={() => chartWrapper.current.zoom(1 / ZOOM_FACTOR)}
          >
            <IconMinus size={17} stroke={2} />
          </button>
        </Tooltip>
        <div className="canvas-dock-divider" />
        <Tooltip label="Re-centre on selected person" position="right">
          <button
            type="button"
            className="canvas-dock-btn"
            aria-label="Re-centre on selected person"
            onClick={() => chartWrapper.current.resetView()}
          >
            <IconFocusCentered size={17} stroke={1.9} />
          </button>
        </Tooltip>
        <Tooltip label="Fit entire tree on screen" position="right">
          <button
            type="button"
            className="canvas-dock-btn"
            aria-label="Fit entire tree on screen"
            onClick={() => chartWrapper.current.fitToScreen()}
          >
            <IconMaximize size={16} stroke={1.9} />
          </button>
        </Tooltip>
        {canExpandAll && (
          <Tooltip label="Expand all branches" position="right">
            <button
              type="button"
              className="canvas-dock-btn"
              aria-label="Expand all branches"
              onClick={() => {
                chartWrapper.current.expandAll();
                if (props.data && prevProps) {
                  chartWrapper.current.renderChart(
                    {...props, data: processedData},
                    intl,
                    {
                      initialRender: false,
                      resetPosition: true,
                      expandAll: true,
                    },
                  );
                }
              }}
            >
              <IconArrowsMaximize size={16} stroke={1.9} />
            </button>
          </Tooltip>
        )}
      </div>
      {props.chartType === ChartType.Everyone && (
        <EveryoneBadge
          data={props.data}
          onShowPerson={(id) => chartWrapper.current.showPerson(id)}
        />
      )}
      <svg id="chartSvg">
        <g id="chart" data-testid="chart" />
      </svg>
    </div>
  );
}
