import {IconArrowUpRight, IconSearch} from '@tabler/icons-react';
import {useMemo, useState} from 'react';
import type {ModelData, PersonRecord} from 'topola/model';

interface Props {
  data: ModelData;
  onOpenPerson: (id: string) => void;
}

interface TimelineEntry {
  id: string;
  name: string;
  birthYear: number;
  deathYear?: number;
  century: number;
  place: string;
}

function getYear(person: PersonRecord, kind: 'birth' | 'death'): number | undefined {
  const ev = person[kind];
  return ev?.date?.year ?? ev?.dateRange?.from?.year ?? ev?.dateRange?.to?.year;
}

export function TimelineView({data, onOpenPerson}: Props) {
  const [selectedCentury, setSelectedCentury] = useState<number | 'all'>('all');
  const [query, setQuery] = useState('');

  const {entries, centuries, maxCount} = useMemo(() => {
    const list: TimelineEntry[] = [];
    const countMap = new Map<number, number>();
    for (const p of data.indis) {
      const by = getYear(p, 'birth');
      if (by === undefined || by < 1000 || by > 2100) {
        continue;
      }
      const cent = Math.floor(by / 100) * 100;
      countMap.set(cent, (countMap.get(cent) || 0) + 1);
      const name = [p.firstName, p.lastName].filter(Boolean).join(' ').trim() || p.id;
      list.push({
        id: p.id,
        name,
        birthYear: by,
        deathYear: getYear(p, 'death'),
        century: cent,
        place: p.birth?.place || p.death?.place || '',
      });
    }
    list.sort((a, b) => a.birthYear - b.birthYear || a.name.localeCompare(b.name));
    const centList = Array.from(countMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([century, count]) => ({century, count}));
    const peak = Math.max(1, ...centList.map((c) => c.count));
    return {entries: list, centuries: centList, maxCount: peak};
  }, [data]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((e) => {
      if (selectedCentury !== 'all' && e.century !== selectedCentury) {
        return false;
      }
      if (!q) {
        return true;
      }
      return (
        e.name.toLowerCase().includes(q) ||
        e.place.toLowerCase().includes(q) ||
        String(e.birthYear).includes(q)
      );
    });
  }, [entries, selectedCentury, query]);

  const grouped = useMemo(() => {
    const map = new Map<number, TimelineEntry[]>();
    for (const e of filtered) {
      const arr = map.get(e.century) || [];
      arr.push(e);
      map.set(e.century, arr);
    }
    return Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
  }, [filtered]);

  return (
    <div className="editorial-page scroller">
      <div className="editorial-container">
        <header className="editorial-header">
          <div className="chronicle-eyebrow">Chronological view</div>
          <h1>Century timeline</h1>
          <p className="chronicle-subtitle">
            {entries.length.toLocaleString()} people with recorded birth or
            baptism years across {centuries.length} centuries.
          </p>
        </header>

        <div className="century-bars" aria-label="Filter by century">
          <button
            type="button"
            className={`century-pill${selectedCentury === 'all' ? ' is-active' : ''}`}
            onClick={() => setSelectedCentury('all')}
          >
            All ({entries.length})
          </button>
          {centuries.map(({century, count}) => (
            <button
              key={century}
              type="button"
              className={`century-bar-card${selectedCentury === century ? ' is-active' : ''}`}
              onClick={() =>
                setSelectedCentury(selectedCentury === century ? 'all' : century)
              }
            >
              <span className="century-bar-label">{century}s</span>
              <span className="century-bar-track">
                <span
                  className="century-bar-fill"
                  style={{width: `${Math.max(8, (count / maxCount) * 100)}%`}}
                />
              </span>
              <span className="century-bar-count">{count}</span>
            </button>
          ))}
        </div>

        <div className="editorial-toolbar">
          <div className="editorial-search-box">
            <IconSearch size={14} stroke={2} />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, year, or place…"
              aria-label="Search timeline"
            />
          </div>
          <span className="editorial-count">
            Showing {filtered.length.toLocaleString()} records
          </span>
        </div>

        {grouped.map(([century, items]) => (
          <section key={century} className="timeline-century-group">
            <h2 className="timeline-century-heading">
              {century}s <span>{items.length} people</span>
            </h2>
            <div className="timeline-grid">
              {items.map((item) => (
                <div key={item.id} className="timeline-entry-card">
                  <div className="timeline-year-badge">{item.birthYear}</div>
                  <div className="timeline-entry-body">
                    <div className="timeline-entry-name">{item.name}</div>
                    <div className="timeline-entry-meta">
                      {item.deathYear
                        ? `${item.birthYear} – ${item.deathYear}`
                        : `Born ${item.birthYear}`}
                      {item.place ? ` · ${item.place}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="open-tree-btn"
                    onClick={() => onOpenPerson(item.id)}
                  >
                    <span>Tree</span>
                    <IconArrowUpRight size={13} />
                  </button>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
