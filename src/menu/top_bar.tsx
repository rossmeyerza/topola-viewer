import {Menu, Tooltip} from '@mantine/core';
import {
  IconBook2,
  IconBrandGithub,
  IconChevronDown,
  IconClock,
  IconDownload,
  IconFileExport,
  IconFolderOpen,
  IconHourglass,
  IconLayoutDistributeHorizontal,
  IconLogout,
  IconMenu2,
  IconMoon,
  IconPhoto,
  IconPrinter,
  IconRefresh,
  IconSitemap,
  IconSun,
  IconTrain,
  IconUsers,
} from '@tabler/icons-react';
import queryString from 'query-string';
import {FormattedMessage} from 'react-intl';
import {Link, useLocation, useNavigate} from 'react-router';
import {ModelData} from 'topola/model';
import {ChartType} from '../chart/chart_types';
import {isGoogleDriveConfigured} from '../datasource/google_drive_service';
import {useColorScheme} from '../theme/color_scheme';
import {IndiInfo} from '../util/gedcom_util';
import {
  type ChronicleExportItem,
  getLocalTreeTitle,
} from '../util/local_tree';
import {buildSearchWithPreservedLang} from '../util/locale';
import {Media} from '../util/media';
import {getUrlForArgs} from '../util/url_args';
import {isOnWikitreeDomain} from '../util/wikitree_util';
import {GoogleDriveMenu} from './google_drive_menu';
import {MenuItem, MenuType} from './menu_item';
import {SearchBar} from './search';
import {UploadMenu} from './upload_menu';
import {UrlMenu} from './url_menu';
import {useSearch} from './use_search';
import {WikiTreeLoginMenu, WikiTreeMenu} from './wikitree_menu';

export type WorkspaceMode = 'tree' | 'chronicle' | 'timeline' | 'directory';

enum ScreenSize {
  LARGE,
  SMALL,
}

interface EventHandlers {
  onSelection: (indiInfo: IndiInfo) => void;
  onPrint: () => void;
  onDownloadPdf: () => void;
  onDownloadPng: () => void;
  onDownloadSvg: () => void;
}

interface Props {
  showingChart: boolean;
  data?: ModelData;
  chartType?: ChartType;
  workspaceMode?: WorkspaceMode;
  onWorkspaceModeChange?: (mode: WorkspaceMode) => void;
  showChronicle?: boolean;
  archivalExports?: ChronicleExportItem[];
  personCount?: number;
  isLocalTree?: boolean;
  onReloadLocalTree?: () => void;
  standalone: boolean;
  allowAllRelativesChart?: boolean;
  allowPrintAndDownload?: boolean;
  eventHandlers?: EventHandlers;
  showWikiTreeMenus?: boolean;
  hasGoogleToken?: boolean;
  onGoogleSignOut?: () => void;
  onGoogleTokenAcquired?: () => void;
}

function TreeEmblem() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="5" r="2.2" />
      <circle cx="6" cy="18.5" r="2.2" />
      <circle cx="18" cy="18.5" r="2.2" />
      <path d="M12 7.2v4.8M12 12H6v4.3M12 12h6v4.3" />
    </svg>
  );
}

function getViewLabel(chartType?: ChartType): string {
  switch (chartType) {
    case ChartType.Relatives:
      return 'All relatives';
    case ChartType.Donatso:
      return 'Family chart';
    case ChartType.Fancy:
      return 'Fancy tree';
    case ChartType.Transit:
      return 'Transit map';
    case ChartType.Everyone:
      return 'Everyone';
    case ChartType.Hourglass:
    default:
      return 'Hourglass';
  }
}

export function TopBar(props: Props) {
  const navigate = useNavigate();
  const location = useLocation();
  const {resolved, toggle} = useColorScheme();

  const showWikiTree = props.showWikiTreeMenus && isOnWikitreeDomain();

  const {searchResults, searchString, setSearchString, handleResultSelect} =
    useSearch({
      data: props.data,
      onSelection: (info) => {
        props.onWorkspaceModeChange?.('tree');
        props.eventHandlers?.onSelection(info);
      },
    });

  const homeLink = {
    pathname: '/',
    search: buildSearchWithPreservedLang(location.search),
  };

  const brandTitle = getLocalTreeTitle() || 'Topola Genealogy';

  function changeView(view: string) {
    props.onWorkspaceModeChange?.('tree');
    const search = queryString.parse(location.search);
    if (search.view !== view) {
      navigate(getUrlForArgs(location, {view}));
    }
  }

  const themeToggleLabel =
    resolved === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';

  function themeToggleButton() {
    return (
      <Tooltip label={themeToggleLabel} position="bottom">
        <button
          type="button"
          className="topbar-item topbar-item--icon topbar-item--subtle"
          onClick={toggle}
          aria-label={themeToggleLabel}
        >
          {resolved === 'dark' ? (
            <IconSun size={16} stroke={1.9} />
          ) : (
            <IconMoon size={16} stroke={1.9} />
          )}
        </button>
      </Tooltip>
    );
  }

  function workspaceNav() {
    if (!props.showingChart) {
      return null;
    }
    const items: Array<{
      id: WorkspaceMode;
      label: string;
      icon: React.ReactNode;
    }> = [
      {id: 'tree', label: 'Tree', icon: <IconSitemap size={14} />},
      ...(props.showChronicle
        ? [{id: 'chronicle' as const, label: 'Chronicle', icon: <IconBook2 size={14} />}]
        : []),
      {id: 'timeline', label: 'Timeline', icon: <IconClock size={14} />},
      {id: 'directory', label: 'Directory', icon: <IconUsers size={14} />},
    ];
    return (
      <nav className="workspace-nav" aria-label="Workspace views">
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            className="workspace-nav-btn"
            aria-current={
              (props.workspaceMode ?? 'tree') === item.id ? 'page' : undefined
            }
            onClick={() => props.onWorkspaceModeChange?.(item.id)}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </nav>
    );
  }

  function chartMenus(screenSize: ScreenSize) {
    if (!props.showingChart || !props.data) {
      return null;
    }
    const chartTypeItems = (
      <>
        <Menu.Item
          leftSection={<IconHourglass size={16} />}
          onClick={() => changeView('hourglass')}
        >
          <FormattedMessage
            id="menu.hourglass"
            defaultMessage="Hourglass chart"
          />
        </Menu.Item>
        {props.allowAllRelativesChart ? (
          <Menu.Item
            leftSection={<IconUsers size={16} />}
            onClick={() => changeView('relatives')}
          >
            <FormattedMessage
              id="menu.relatives"
              defaultMessage="All relatives"
            />
          </Menu.Item>
        ) : null}
        <Menu.Item
          leftSection={<IconSitemap size={16} />}
          onClick={() => changeView('donatso')}
        >
          <FormattedMessage
            id="menu.donatso"
            defaultMessage="Donatso family chart"
          />
        </Menu.Item>
        <Menu.Item
          leftSection={<IconLayoutDistributeHorizontal size={16} />}
          onClick={() => changeView('fancy')}
        >
          <FormattedMessage
            id="menu.fancy"
            defaultMessage="Fancy tree (experimental)"
          />
        </Menu.Item>
        <Menu.Item
          leftSection={<IconTrain size={16} />}
          onClick={() => changeView('transit')}
        >
          <FormattedMessage
            id="menu.transit"
            defaultMessage="Transit map (experimental)"
          />
        </Menu.Item>
        <Menu.Divider />
        <Menu.Item
          leftSection={<IconSitemap size={16} />}
          onClick={() => changeView('everyone')}
        >
          Everyone (full tree)
        </Menu.Item>
      </>
    );

    const archivalExportItems =
      props.archivalExports && props.archivalExports.length > 0 ? (
        <>
          <Menu.Divider />
          <Menu.Label>Archival editions</Menu.Label>
          {props.archivalExports.map((exp) => (
            <Menu.Item
              key={exp.filename}
              component="a"
              href={`/__local__/exports/${encodeURIComponent(exp.filename)}`}
              download={exp.filename}
              leftSection={<IconDownload size={15} />}
            >
              <span>{exp.label}</span>
            </Menu.Item>
          ))}
        </>
      ) : null;

    switch (screenSize) {
      case ScreenSize.LARGE:
        return (
          <>
            {(props.workspaceMode ?? 'tree') === 'tree' && (
              <Menu shadow="md" width={220} keepMounted position="bottom-end">
                <Menu.Target>
                  <button
                    type="button"
                    className="topbar-item topbar-item--subtle"
                  >
                    <IconHourglass size={15} stroke={1.9} />
                    <span>{getViewLabel(props.chartType)}</span>
                    <IconChevronDown size={13} />
                  </button>
                </Menu.Target>
                <Menu.Dropdown>{chartTypeItems}</Menu.Dropdown>
              </Menu>
            )}

            <Menu shadow="md" width={260} keepMounted position="bottom-end">
              <Menu.Target>
                <button
                  type="button"
                  className="topbar-item topbar-item--subtle"
                  disabled={!props.allowPrintAndDownload && !archivalExportItems}
                >
                  <IconDownload size={15} stroke={1.9} />
                  <span>Export</span>
                  <IconChevronDown size={13} />
                </button>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Label>Current chart</Menu.Label>
                <Menu.Item
                  leftSection={<IconFileExport size={15} />}
                  onClick={props.eventHandlers?.onDownloadPdf}
                  disabled={
                    (props.workspaceMode ?? 'tree') !== 'tree' ||
                    !props.allowPrintAndDownload
                  }
                >
                  <FormattedMessage
                    id="menu.pdf_file"
                    defaultMessage="PDF file"
                  />
                </Menu.Item>
                <Menu.Item
                  leftSection={<IconFileExport size={15} />}
                  onClick={props.eventHandlers?.onDownloadSvg}
                  disabled={
                    (props.workspaceMode ?? 'tree') !== 'tree' ||
                    !props.allowPrintAndDownload
                  }
                >
                  <FormattedMessage
                    id="menu.svg_file"
                    defaultMessage="SVG file"
                  />
                </Menu.Item>
                <Menu.Item
                  leftSection={<IconPhoto size={15} />}
                  onClick={props.eventHandlers?.onDownloadPng}
                  disabled={
                    (props.workspaceMode ?? 'tree') !== 'tree' ||
                    !props.allowPrintAndDownload
                  }
                >
                  <FormattedMessage
                    id="menu.png_file"
                    defaultMessage="PNG file"
                  />
                </Menu.Item>
                <Menu.Item
                  leftSection={<IconPrinter size={15} />}
                  onClick={props.eventHandlers?.onPrint}
                  disabled={
                    (props.workspaceMode ?? 'tree') !== 'tree' ||
                    !props.allowPrintAndDownload
                  }
                >
                  <FormattedMessage id="menu.print" defaultMessage="Print" />
                </Menu.Item>
                {archivalExportItems}
              </Menu.Dropdown>
            </Menu>
          </>
        );

      case ScreenSize.SMALL:
        return (
          <>
            <Menu.Label>Workspace</Menu.Label>
            <Menu.Item
              leftSection={<IconSitemap size={15} />}
              onClick={() => props.onWorkspaceModeChange?.('tree')}
            >
              Tree
            </Menu.Item>
            {props.showChronicle && (
              <Menu.Item
                leftSection={<IconBook2 size={15} />}
                onClick={() => props.onWorkspaceModeChange?.('chronicle')}
              >
                Chronicle
              </Menu.Item>
            )}
            <Menu.Item
              leftSection={<IconClock size={15} />}
              onClick={() => props.onWorkspaceModeChange?.('timeline')}
            >
              Timeline
            </Menu.Item>
            <Menu.Item
              leftSection={<IconUsers size={15} />}
              onClick={() => props.onWorkspaceModeChange?.('directory')}
            >
              Directory
            </Menu.Item>
            <Menu.Divider />
            {chartTypeItems}
            {archivalExportItems}
            <Menu.Divider />
          </>
        );
    }
  }

  function brandBlock() {
    const content = (
      <>
        <span className="topbar-emblem">
          <TreeEmblem />
        </span>
        <span className="topbar-title-wrap">
          <span className="topbar-title">{brandTitle}</span>
          {props.personCount ? (
            <span className="topbar-meta">
              {props.isLocalTree && (
                <span
                  className="topbar-live-dot"
                  title="Live reload active for local GEDCOM"
                />
              )}
              <span>
                {props.personCount.toLocaleString()} people
                {props.isLocalTree ? ' · Live' : ''}
              </span>
            </span>
          ) : null}
        </span>
      </>
    );
    return props.standalone && !props.isLocalTree ? (
      <Link to={homeLink} className="topbar-brand">
        {content}
      </Link>
    ) : (
      <div className="topbar-brand">{content}</div>
    );
  }

  function googleDriveDisconnectMenu(screenSize: ScreenSize) {
    if (!props.hasGoogleToken || !isGoogleDriveConfigured()) {
      return null;
    }
    return (
      <>
        <MenuItem
          menuType={
            screenSize === ScreenSize.SMALL ? MenuType.Dropdown : MenuType.Menu
          }
          onClick={props.onGoogleSignOut}
        >
          <IconLogout size={16} style={{marginRight: 6}} />
          <FormattedMessage
            id="menu.google_sign_out"
            defaultMessage="Disconnect Google Drive"
          />
        </MenuItem>
        {screenSize === ScreenSize.SMALL ? <Menu.Divider /> : null}
      </>
    );
  }

  function fileMenuItems(menuType: MenuType) {
    return (
      <>
        {props.onReloadLocalTree && (
          <Menu.Item
            leftSection={<IconRefresh size={16} />}
            onClick={props.onReloadLocalTree}
          >
            Reload local GEDCOM
          </Menu.Item>
        )}
        <UploadMenu menuType={menuType} />
        <UrlMenu menuType={menuType} />
        {showWikiTree && <WikiTreeMenu menuType={menuType} />}
        <GoogleDriveMenu
          menuType={menuType}
          onTokenAcquired={props.onGoogleTokenAcquired}
        />
      </>
    );
  }

  function fileMenus(screenSize: ScreenSize) {
    if (!props.standalone && showWikiTree) {
      switch (screenSize) {
        case ScreenSize.LARGE:
          return <WikiTreeMenu menuType={MenuType.Menu} />;
        case ScreenSize.SMALL:
          return (
            <>
              <WikiTreeMenu menuType={MenuType.Dropdown} />
              <Menu.Divider />
            </>
          );
      }
    }

    if (!props.standalone) {
      return null;
    }

    switch (screenSize) {
      case ScreenSize.LARGE:
        return (
          <Menu shadow="md" width={220} keepMounted position="bottom-end">
            <Menu.Target>
              <button
                type="button"
                className="topbar-item topbar-item--icon"
                aria-label="File menu"
                title="Open or reload file"
              >
                <IconFolderOpen size={16} stroke={1.9} />
              </button>
            </Menu.Target>
            <Menu.Dropdown>
              {fileMenuItems(MenuType.Dropdown)}
              <Menu.Divider />
              <Menu.Item
                component="a"
                leftSection={<IconBrandGithub size={16} />}
                href="https://github.com/rossmeyerza/topola-viewer"
                target="_blank"
                rel="noopener noreferrer"
              >
                GitHub fork
              </Menu.Item>
            </Menu.Dropdown>
          </Menu>
        );

      case ScreenSize.SMALL:
        return (
          <>
            {fileMenuItems(MenuType.Dropdown)}
            <Menu.Divider />
          </>
        );
    }
  }

  function wikiTreeLoginMenu(screenSize: ScreenSize) {
    if (!showWikiTree) {
      return null;
    }
    return (
      <>
        <WikiTreeLoginMenu
          menuType={
            screenSize === ScreenSize.SMALL ? MenuType.Dropdown : MenuType.Menu
          }
        />
        {screenSize === ScreenSize.SMALL ? <Menu.Divider /> : null}
      </>
    );
  }

  function mobileMenus() {
    return (
      <>
        <Menu shadow="md" width={250} keepMounted position="bottom-start">
          <Menu.Target>
            <button
              type="button"
              className="topbar-item topbar-item--icon topbar-item--subtle"
              aria-label="Menu"
            >
              <IconMenu2 size={18} />
            </button>
          </Menu.Target>
          <Menu.Dropdown>
            {fileMenus(ScreenSize.SMALL)}
            {chartMenus(ScreenSize.SMALL)}
            {googleDriveDisconnectMenu(ScreenSize.SMALL)}
            {wikiTreeLoginMenu(ScreenSize.SMALL)}
            <Menu.Item
              component="a"
              leftSection={<IconBrandGithub size={16} />}
              href="https://github.com/rossmeyerza/topola-viewer"
              target="_blank"
              rel="noopener noreferrer"
            >
              GitHub fork
            </Menu.Item>
          </Menu.Dropdown>
        </Menu>
        <div className="topbar-search">
          {props.showingChart && props.data && (
            <SearchBar
              results={searchResults}
              value={searchString}
              onSearchChange={setSearchString}
              onResultSelect={handleResultSelect}
              hideShortcutHint={true}
            />
          )}
        </div>
        {themeToggleButton()}
      </>
    );
  }

  function desktopMenus() {
    return (
      <>
        {brandBlock()}
        {workspaceNav()}
        <div className="topbar-search">
          {props.showingChart && props.data && (
            <SearchBar
              results={searchResults}
              value={searchString}
              onSearchChange={setSearchString}
              onResultSelect={handleResultSelect}
            />
          )}
        </div>
        <div className="topbar-actions">
          {chartMenus(ScreenSize.LARGE)}
          {fileMenus(ScreenSize.LARGE)}
          {googleDriveDisconnectMenu(ScreenSize.LARGE)}
          {wikiTreeLoginMenu(ScreenSize.LARGE)}
          {themeToggleButton()}
        </div>
      </>
    );
  }

  return (
    <header>
      <Media greaterThanOrEqual="large">
        <div className="topbar">{desktopMenus()}</div>
      </Media>
      <Media at="small">
        <div className="topbar">{mobileMenus()}</div>
      </Media>
    </header>
  );
}
