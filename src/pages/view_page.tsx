import {Center, Loader} from '@mantine/core';
import {useCallback, useEffect, useMemo, useState} from 'react';
import {useIntl} from 'react-intl';
import {Chart} from '../chart/chart';
import {
  downloadPdf,
  downloadPng,
  downloadSvg,
  printChart,
} from '../chart/chart_export';
import {ChartType} from '../chart/chart_types';
import {ErrorMessage, ErrorPopup} from '../components/error_display';
import {ProgressPill} from '../components/progress_pill';
import {DataSourceEnum} from '../datasource/data_source';
import {DonatsoChart} from '../donatso-chart';
import {useGenealogyLoader} from '../hooks/use_genealogy_loader';
import {useGoogleDriveAuth} from '../hooks/use_google_drive_auth';
import {useUrlState} from '../hooks/use_url_state';
import {useWebMcpBridge} from '../hooks/use_webmcp_bridge';
import {GoogleAuthModal} from '../menu/google_auth_modal';
import {TopBar, type WorkspaceMode} from '../menu/top_bar';
import {getGenerationsDown, getGenerationsUp} from '../sidepanel/config/config';
import {SidePanel} from '../sidepanel/side-panel';
import {useColorScheme} from '../theme/color_scheme';
import {analyticsEvent} from '../util/analytics';
import {IndiInfo} from '../util/gedcom_util';
import {
  getLocalBookmarks,
  getLocalDefaultIndi,
  isLocalChronicleAvailable,
  LOCAL_CHRONICLE_URL,
  LOCAL_GEDCOM_URL,
  type LocalChronicleData,
} from '../util/local_tree';
import {ChronicleView} from '../views/chronicle_view';
import {DirectoryView} from '../views/directory_view';
import {TimelineView} from '../views/timeline_view';

export enum AppState {
  INITIAL,
  LOADING,
  ERROR,
  SHOWING_CHART,
  LOADING_MORE,
}

export function ViewPage() {
  const [expandAllRequest, setExpandAllRequest] = useState(0);
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>('tree');
  const [chronicle, setChronicle] = useState<LocalChronicleData | null>(null);
  const intl = useIntl();
  const {resolved} = useColorScheme();
  const showChronicle = isLocalChronicleAvailable();

  useEffect(() => {
    if (!showChronicle) {
      return;
    }
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch(LOCAL_CHRONICLE_URL, {cache: 'no-store'});
        if (!res.ok) {
          return;
        }
        const json = (await res.json()) as LocalChronicleData;
        if (!cancelled) {
          setChronicle(json);
        }
      } catch {
        // Ignore fetch errors for optional local chronicle bundle.
      }
    };
    void load();
    const hot = import.meta.hot;
    if (!hot) {
      return () => {
        cancelled = true;
      };
    }
    const onChanged = () => void load();
    hot.on('local-chronicle:changed', onChanged);
    return () => {
      cancelled = true;
      hot.off('local-chronicle:changed', onChanged);
    };
  }, [showChronicle]);

  const {
    chartType,
    standalone,
    showWikiTreeMenus,
    freezeAnimation,
    showSidePanel,
    config,
    selection: urlSelection,
    detail: urlDetail,
    onSelection,
    onDetailSelection,
    onToggleSidePanel,
    onConfigChange,
  } = useUrlState();

  const {
    state,
    loadingStatus,
    data,
    error,
    showErrorPopup,
    sourceSpec,
    updatedSelection,
    detailIndi,
    onDismissErrorPopup,
    resetLoader,
    clearData,
    setLoadingStatus,
    displayErrorPopup,
    reloadLocalTree,
  } = useGenealogyLoader({
    intl,
    urlSelection,
    urlDetail,
    onAuthError: useCallback((fileId) => {
      triggerAuthError(fileId);
    }, []),
  });

  const {
    showAuthModal,
    failedFileId,
    hasGoogleToken,
    setHasGoogleToken,
    onGoogleSignOut,
    triggerAuthError,
    onAuthSuccess,
    onCancel,
  } = useGoogleDriveAuth({
    onSignOut: clearData,
    onAuthSuccess: resetLoader,
  });

  useWebMcpBridge(data, detailIndi, onSelection);

  const isLocalTree =
    sourceSpec?.source === DataSourceEnum.GEDCOM_URL &&
    sourceSpec.url === LOCAL_GEDCOM_URL;

  const anchorIndiId = useMemo(() => {
    if (!data) {
      return undefined;
    }
    const localDefault = getLocalDefaultIndi();
    if (localDefault && data.chartData.indis.some((i) => i.id === localDefault)) {
      return localDefault;
    }
    return data.chartData.indis[0]?.id;
  }, [data]);

  const bookmarks = useMemo(() => {
    if (!data) {
      return [];
    }
    const existing = new Set(data.chartData.indis.map((i) => i.id));
    return getLocalBookmarks().filter((bm) => existing.has(bm.id));
  }, [data]);

  const handleOpenPersonInTree = useCallback(
    (id: string) => {
      setWorkspaceMode('tree');
      onSelection({id, generation: 0});
    },
    [onSelection],
  );

  function onPrint() {
    analyticsEvent('print');
    void printChart();
  }

  async function onDownloadPdf() {
    analyticsEvent('download_pdf');
    try {
      await downloadPdf();
    } catch (_e) {
      displayErrorPopup(
        intl.formatMessage({
          id: 'error.failed_pdf',
          defaultMessage:
            'Failed to generate PDF file.' +
            ' Please try with a smaller diagram or download an SVG file.',
        }),
      );
    }
  }

  async function onDownloadPng() {
    analyticsEvent('download_png');
    try {
      await downloadPng();
    } catch (_e) {
      displayErrorPopup(
        intl.formatMessage({
          id: 'error.failed_png',
          defaultMessage:
            'Failed to generate PNG file.' +
            ' Please try with a smaller diagram or download an SVG file.',
        }),
      );
    }
  }

  function onDownloadSvg() {
    analyticsEvent('download_svg');
    void downloadSvg();
  }

  function renderChart(selection: IndiInfo) {
    if (!data) {
      return null;
    }
    if (chartType === ChartType.Donatso) {
      return (
        <DonatsoChart
          data={data.chartData}
          selection={selection}
          onSelection={onSelection}
          onFirstRender={() => setLoadingStatus('')}
        />
      );
    }
    return (
      <Chart
        data={data.chartData}
        selection={selection}
        chartType={chartType}
        onSelection={onSelection}
        onDetailSelection={onDetailSelection}
        freezeAnimation={freezeAnimation}
        colors={config.color}
        colorTarget={config.colorTarget}
        fontFamily={config.fontFamily}
        hideIds={config.id}
        hideSex={config.sex}
        occupations={config.occupations}
        titles={config.titles}
        placeDisplay={config.place}
        placeCount={config.placeCount}
        generationsUp={getGenerationsUp(config)}
        generationsDown={getGenerationsDown(config)}
        expandAllRequest={expandAllRequest}
        colorScheme={resolved}
        onFirstRender={() => setLoadingStatus('')}
      />
    );
  }

  function renderMainArea() {
    switch (state) {
      case AppState.SHOWING_CHART:
      case AppState.LOADING_MORE: {
        if (!data || !updatedSelection) {
          return null;
        }
        const selection = updatedSelection;
        return (
          <div id="content" data-testid="content">
            <ErrorPopup
              open={showErrorPopup}
              message={error}
              onDismiss={onDismissErrorPopup}
            />
            {state === AppState.LOADING_MORE ? (
              <Loader size="sm" className="loading-more" />
            ) : null}

            {workspaceMode === 'chronicle' && (
              <ChronicleView
                chronicle={chronicle}
                onOpenPerson={handleOpenPersonInTree}
              />
            )}

            {workspaceMode === 'timeline' && (
              <TimelineView
                data={data.chartData}
                onOpenPerson={handleOpenPersonInTree}
              />
            )}

            {workspaceMode === 'directory' && (
              <DirectoryView
                data={data.chartData}
                onOpenPerson={handleOpenPersonInTree}
              />
            )}

            <div
              className="pushable"
              style={{display: workspaceMode === 'tree' ? undefined : 'none'}}
            >
              <SidePanel
                data={data}
                selectedIndiId={detailIndi || selection.id}
                anchorIndiId={anchorIndiId}
                onSelectPerson={handleOpenPersonInTree}
                config={config}
                expanded={showSidePanel}
                onToggle={onToggleSidePanel}
                onConfigChange={onConfigChange}
                onExpandAll={
                  chartType !== ChartType.Fancy &&
                  chartType !== ChartType.Donatso
                    ? () => setExpandAllRequest((n) => n + 1)
                    : undefined
                }
              />
              <div className="pusher">
                {bookmarks.length > 0 && (
                  <nav
                    className="quick-jump-bar"
                    aria-label="Quick jump to key people"
                  >
                    <span className="quick-jump-label">Jump to</span>
                    {bookmarks.map((bm) => (
                      <button
                        key={bm.id}
                        type="button"
                        className={`quick-jump-pill${selection.id === bm.id ? ' is-active' : ''}`}
                        onClick={() => onSelection({id: bm.id, generation: 0})}
                      >
                        {bm.label}
                      </button>
                    ))}
                  </nav>
                )}
                {renderChart(selection)}
              </div>
            </div>
          </div>
        );
      }

      case AppState.ERROR:
        return <ErrorMessage message={error || 'Unknown error'} />;

      case AppState.INITIAL:
      case AppState.LOADING:
        return (
          <Center style={{height: '100%'}}>
            <Loader size="lg" color="archival" />
          </Center>
        );
    }
  }

  return (
    <>
      <ProgressPill loadingStatus={loadingStatus} state={state} />
      <TopBar
        data={data?.chartData}
        chartType={chartType}
        workspaceMode={workspaceMode}
        onWorkspaceModeChange={setWorkspaceMode}
        showChronicle={showChronicle}
        archivalExports={chronicle?.exports}
        personCount={data?.chartData.indis.length}
        isLocalTree={isLocalTree}
        onReloadLocalTree={isLocalTree ? reloadLocalTree : undefined}
        allowAllRelativesChart={sourceSpec?.source !== DataSourceEnum.WIKITREE}
        allowPrintAndDownload={chartType !== ChartType.Donatso}
        showingChart={
          state === AppState.SHOWING_CHART || state === AppState.LOADING_MORE
        }
        standalone={standalone}
        eventHandlers={{
          onSelection,
          onPrint,
          onDownloadPdf,
          onDownloadPng,
          onDownloadSvg,
        }}
        showWikiTreeMenus={
          sourceSpec?.source === DataSourceEnum.WIKITREE && showWikiTreeMenus
        }
        hasGoogleToken={hasGoogleToken}
        onGoogleSignOut={onGoogleSignOut}
        onGoogleTokenAcquired={() => setHasGoogleToken(true)}
      />
      {renderMainArea()}
      {showAuthModal && failedFileId && (
        <GoogleAuthModal
          failedFileId={failedFileId}
          onAuthSuccess={onAuthSuccess}
          onCancel={onCancel}
        />
      )}
    </>
  );
}
