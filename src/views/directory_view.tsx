import {IconArrowUpRight, IconSearch} from '@tabler/icons-react';
import {useMemo, useState} from 'react';
import type {ModelData, PersonRecord} from 'topola/model';

interface Props {
  data: ModelData;
  onOpenPerson: (id: string) => void;
}

type SortKey = 'name' | 'birth-asc' | 'birth-desc';

function getYear(person: PersonRecord, kind: 'birth' | 'death'): number | undefined {
  const ev = person[kind];
  return ev?.date?.year ?? ev?.dateRange?.from?.year ?? ev?.dateRange?.to?.year;
}

function initials(name: string): string {
  const words = name
    .replaceAll(/[()"]/g, '')
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) {
    return '?';
  }
  if (words.length === 1) {
    return words[0].slice(0, 2).toUpperCase();
  }
  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}

export function DirectoryView({data, onOpenPerson}: Props) {
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('name');

  const {rows, earliestYear, topSurnames} = useMemo(() => {
    const surnameCounts = new Map<string, number>();
    let earliest: number | undefined;
    const mapped = data.indis.map((p) => {
      const name = [p.firstName, p.lastName].filter(Boolean).join(' ').trim() || p.id;
      const surname = (p.lastName || '').trim();
      if (surname) {
        surnameCounts.set(surname, (surnameCounts.get(surname) || 0) + 1);
      }
      const birthYear = getYear(p, 'birth');
      const deathYear = getYear(p, 'death');
      if (birthYear && birthYear > 1000 && (!earliest || birthYear < earliest)) {
        earliest = birthYear;
      }
      return {
        id: p.id,
        name,
        sex: p.sex,
        surname,
        birthYear,
        deathYear,
        lifespan:
          birthYear && deathYear
            ? `${birthYear} – ${deathYear}`
            : birthYear
              ? `b. ${birthYear}`
              : deathYear
                ? `d. ${deathYear}`
                : 'Dates unknown',
        place: p.birth?.place || p.death?.place || '',
      };
    });
    const top = Array.from(surnameCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);
    return {rows: mapped, earliestYear: earliest, topSurnames: top};
  }, [data]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = rows.filter(
      (r) =>
        !q ||
        r.name.toLowerCase().includes(q) ||
        r.place.toLowerCase().includes(q) ||
        (r.birthYear && String(r.birthYear).includes(q)),
    );
    const sorted = [...list];
    if (sortBy === 'name') {
      sorted.sort((a, b) => a.name.localeCompare(b.name));
    } else if (sortBy === 'birth-asc') {
      sorted.sort(
        (a, b) => (a.birthYear ?? 9999) - (b.birthYear ?? 9999) || a.name.localeCompare(b.name),
      );
    } else {
      sorted.sort(
        (a, b) => (b.birthYear ?? 0) - (a.birthYear ?? 0) || a.name.localeCompare(b.name),
      );
    }
    return sorted;
  }, [rows, query, sortBy]);

  return (
    <div className="editorial-page scroller">
      <div className="editorial-container">
        <header className="editorial-header">
          <div className="chronicle-eyebrow">Complete index</div>
          <h1>People directory</h1>
          <p className="chronicle-subtitle">
            Browse, filter, and jump straight to any profile inside the tree.
          </p>
        </header>

        <div className="stats-ribbon">
          <div className="stat-card">
            <div className="stat-value">{data.indis.length.toLocaleString()}</div>
            <div className="stat-label">People</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">{data.fams.length.toLocaleString()}</div>
            <div className="stat-label">Families</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">{earliestYear ?? 'N/A'}</div>
            <div className="stat-label">Earliest record</div>
          </div>
          <div className="stat-card stat-card--wide">
            <div className="stat-label" style={{marginBottom: 6}}>
              Most frequent surnames
            </div>
            <div className="surname-chips">
              {topSurnames.map(([sn, count]) => (
                <button
                  key={sn}
                  type="button"
                  className="surname-chip"
                  onClick={() => setQuery(sn)}
                >
                  {sn} <span>{count}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="editorial-toolbar">
          <div className="editorial-search-box">
            <IconSearch size={14} stroke={2} />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by name, surname, year, or place…"
              aria-label="Search directory"
            />
          </div>
          <div style={{display: 'flex', alignItems: 'center', gap: 10}}>
            <span className="editorial-count">
              {filtered.length.toLocaleString()} shown
            </span>
            <select
              className="archival-select"
              style={{width: 'auto'}}
              aria-label="Sort directory"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
            >
              <option value="name">Name (A–Z)</option>
              <option value="birth-asc">Earliest birth</option>
              <option value="birth-desc">Latest birth</option>
            </select>
          </div>
        </div>

        <div className="directory-grid">
          {filtered.map((person) => {
            const monoClass =
              person.sex === 'F'
                ? 'is-female'
                : person.sex === 'M'
                  ? 'is-male'
                  : '';
            return (
              <div key={person.id} className="directory-card">
                <div className={`person-monogram person-monogram--sm ${monoClass}`}>
                  {initials(person.name)}
                </div>
                <div className="directory-card-body">
                  <div className="directory-card-name">{person.name}</div>
                  <div className="directory-card-meta">{person.lifespan}</div>
                  {person.place && (
                    <div className="directory-card-place">{person.place}</div>
                  )}
                </div>
                <button
                  type="button"
                  className="open-tree-btn"
                  onClick={() => onOpenPerson(person.id)}
                >
                  <span>Tree</span>
                  <IconArrowUpRight size={13} />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
