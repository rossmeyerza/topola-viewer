import {useMemo} from 'react';
import {ModelData} from 'topola/model';
import {getTreeComponents} from '../util/full_graph_layout';

interface Props {
  data: ModelData;
  onShowPerson: (id: string) => void;
}

/** Tells how many people the chart shows, and leads to those without a link. */
export function EveryoneBadge({data, onShowPerson}: Props) {
  const unlinked = useMemo(
    () => getTreeComponents(data).slice(1).flat(),
    [data],
  );
  return (
    <div className="full-tree-badge">
      <span>All {data.indis.length.toLocaleString()} people</span>
      {unlinked.length > 0 && (
        <button
          type="button"
          className="full-tree-island-btn"
          onClick={() => onShowPerson(unlinked[0])}
        >
          Jump to unlinked ({unlinked.length})
        </button>
      )}
    </div>
  );
}
