import {
  IconLayoutSidebarRightCollapse,
  IconLayoutSidebarRightExpand,
} from '@tabler/icons-react';
import {useState} from 'react';
import {TopolaData} from '../util/gedcom_util';
import {Config, ConfigPanel} from './config/config';
import {CollapsedDetails} from './details/collapsed-details';
import {Details} from './details/details';

interface SidePanelProps {
  data: TopolaData;
  selectedIndiId: string;
  anchorIndiId?: string;
  onSelectPerson?: (id: string) => void;
  config: Config;
  onConfigChange: (patch: Partial<Config>) => void;
  onExpandAll?: () => void;
  expanded: boolean;
  onToggle: () => void;
}

export function SidePanel({
  data,
  selectedIndiId,
  anchorIndiId,
  onSelectPerson,
  config,
  onConfigChange,
  onExpandAll,
  expanded,
  onToggle,
}: SidePanelProps) {
  const [activeTab, setActiveTab] = useState<'info' | 'settings'>('info');

  if (!expanded) {
    return (
      <aside id="sidebar" className="very thin" aria-label="Person inspector">
        <div className="sidebar-collapsed-rail">
          <button
            type="button"
            className="sidebar-collapse-btn"
            onClick={() => onToggle()}
            aria-label="Expand sidebar"
            title="Expand inspector"
          >
            <IconLayoutSidebarRightExpand size={18} stroke={1.9} />
          </button>
          <div onClick={() => onToggle()} style={{flex: 1, display: 'flex'}}>
            <CollapsedDetails gedcom={data.gedcom} indi={selectedIndiId} />
          </div>
        </div>
      </aside>
    );
  }

  return (
    <aside id="sidebar" className="wide" aria-label="Person inspector">
      <div className="sidebar-header">
        <div className="sidebar-tabs-list" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'info'}
            className={`sidebar-tab-btn${activeTab === 'info' ? ' is-active' : ''}`}
            onClick={() => setActiveTab('info')}
          >
            Profile
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'settings'}
            className={`sidebar-tab-btn${activeTab === 'settings' ? ' is-active' : ''}`}
            onClick={() => setActiveTab('settings')}
          >
            Appearance
          </button>
        </div>
        <button
          type="button"
          className="sidebar-collapse-btn"
          onClick={() => onToggle()}
          aria-label="Collapse sidebar"
          title="Collapse inspector"
        >
          <IconLayoutSidebarRightCollapse size={18} stroke={1.9} />
        </button>
      </div>
      <div className="sidebar-body">
        {activeTab === 'info' ? (
          <Details
            gedcom={data.gedcom}
            modelData={data.chartData}
            indi={selectedIndiId}
            anchorIndiId={anchorIndiId}
            onSelectPerson={onSelectPerson}
            config={config}
            images={data.images}
          />
        ) : (
          <ConfigPanel
            gedcom={data.gedcom}
            config={config}
            onChange={onConfigChange}
            onExpandAll={onExpandAll}
          />
        )}
      </div>
    </aside>
  );
}
