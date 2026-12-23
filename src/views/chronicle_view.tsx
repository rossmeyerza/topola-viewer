import {IconArrowUpRight, IconBook2, IconFileText, IconSearch} from '@tabler/icons-react';
import {useMemo, useState} from 'react';
import type {LocalChronicleData} from '../util/local_tree';

interface Props {
  chronicle: LocalChronicleData | null;
  onOpenPerson: (id: string) => void;
}

export function ChronicleView({chronicle, onOpenPerson}: Props) {
  const [filter, setFilter] = useState('');

  const query = filter.trim().toLowerCase();

  const filteredChapters = useMemo(() => {
    if (!chronicle) {
      return [];
    }
    if (!query) {
      return chronicle.chapters;
    }
    return chronicle.chapters
      .map((ch) => {
        const chMatches =
          ch.title.toLowerCase().includes(query) ||
          ch.label.toLowerCase().includes(query) ||
          ch.paragraphs.some((p) => p.toLowerCase().includes(query));
        const matchingPeople = ch.people.filter(
          (p) =>
            p.name.toLowerCase().includes(query) ||
            p.place.toLowerCase().includes(query) ||
            p.bio.toLowerCase().includes(query),
        );
        if (!chMatches && matchingPeople.length === 0) {
          return null;
        }
        return {
          ...ch,
          people: chMatches ? ch.people : matchingPeople,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
  }, [chronicle, query]);

  if (!chronicle) {
    return (
      <div className="editorial-page">
        <div className="editorial-empty">
          <IconBook2 size={32} stroke={1.6} />
          <h2>No local chronicle loaded</h2>
          <p>
            Configure <code>VITE_LOCAL_CHRONICLE</code> in <code>.env</code> to
            read illustrated family chapters, route maps, and primary records.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="chronicle-layout scroller">
      <aside className="chronicle-toc" aria-label="Chronicle contents">
        <div className="chronicle-toc-head">
          <div className="chronicle-toc-title">Contents</div>
          <div className="chronicle-toc-span">{chronicle.span}</div>
        </div>
        <div className="editorial-search-box">
          <IconSearch size={14} stroke={2} />
          <input
            type="search"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter chapters or people…"
            aria-label="Filter chronicle chapters or people"
          />
        </div>
        <nav className="chronicle-toc-list" aria-label="Chapters">
          {filteredChapters.map((ch) => (
            <button
              key={ch.id}
              type="button"
              className="chronicle-toc-link"
              onClick={() => {
                document
                  .getElementById(ch.id)
                  ?.scrollIntoView({behavior: 'smooth', block: 'start'});
              }}
            >
              <span className="chronicle-toc-num">{ch.num}</span>
              <span className="chronicle-toc-text">
                {ch.title.split(':')[0]}
              </span>
            </button>
          ))}
          {chronicle.documents.length > 0 && (
            <button
              type="button"
              className="chronicle-toc-link"
              onClick={() => {
                document
                  .getElementById('chronicle-documents')
                  ?.scrollIntoView({behavior: 'smooth', block: 'start'});
              }}
            >
              <span className="chronicle-toc-num">
                <IconFileText size={12} />
              </span>
              <span className="chronicle-toc-text">Primary documents</span>
            </button>
          )}
        </nav>
      </aside>

      <main className="chronicle-main">
        <header className="chronicle-cover">
          <div className="chronicle-eyebrow">
            Archival chronicle · {chronicle.span} ·{' '}
            {chronicle.totalPeople.toLocaleString()} people
          </div>
          <h1>{chronicle.title}</h1>
          <p className="chronicle-subtitle">{chronicle.subtitle}</p>
        </header>

        {filteredChapters.length === 0 ? (
          <div className="editorial-empty">
            <p>No chapters or biographies match &ldquo;{filter}&rdquo;.</p>
          </div>
        ) : (
          filteredChapters.map((ch) => (
            <article key={ch.id} id={ch.id} className="chronicle-chapter">
              <div className="chronicle-chapter-eyebrow">{ch.label}</div>
              <h2>{ch.title}</h2>

              {ch.mapFile && (
                <figure className="chronicle-map-frame">
                  <img
                    src={`/__local__/maps/${ch.mapFile}`}
                    alt={`Migration route map for ${ch.label}`}
                    loading="lazy"
                  />
                  <figcaption>
                    Archival route map for {ch.label.toLowerCase()}
                  </figcaption>
                </figure>
              )}

              <div className="chronicle-prose">
                {ch.paragraphs.map((paragraph, idx) => (
                  <p key={idx}>{paragraph}</p>
                ))}
              </div>

              <details
                className="archival-accordion"
                open={Boolean(query && ch.people.length <= 12)}
              >
                <summary>
                  <span>
                    People in this chapter ({ch.people.length.toLocaleString()})
                  </span>
                </summary>
                <div className="archival-accordion-body">
                  <div className="chapter-people-grid">
                    {ch.people.map((person) => (
                      <div key={person.id} className="chapter-person-card">
                        <div className="chapter-person-top">
                          <div>
                            <div className="chapter-person-name">
                              {person.name}
                            </div>
                            <div className="chapter-person-meta">
                              {[person.lifespan, person.place]
                                .filter(Boolean)
                                .join(' · ')}
                            </div>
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
                        <p className="chapter-person-bio">{person.bio}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </details>
            </article>
          ))
        )}

        {chronicle.documents.length > 0 && (
          <section
            id="chronicle-documents"
            className="chronicle-chapter"
            aria-labelledby="primary-docs-heading"
          >
            <div className="chronicle-chapter-eyebrow">Archive folio</div>
            <h2 id="primary-docs-heading">Primary documents</h2>
            {chronicle.documents.map((doc) => (
              <div key={doc.id} className="document-folio">
                <div className="document-folio-meta">{doc.archive}</div>
                <p className="document-folio-summary">{doc.summary}</p>
                <details className="archival-accordion">
                  <summary>
                    <span>Read full transcription: {doc.title}</span>
                  </summary>
                  <div className="archival-accordion-body">
                    <div className="document-transcription">
                      {doc.content.split(/\n\n+/).map((block, i) => (
                        <p key={i}>{block}</p>
                      ))}
                    </div>
                  </div>
                </details>
              </div>
            ))}
          </section>
        )}
      </main>
    </div>
  );
}
