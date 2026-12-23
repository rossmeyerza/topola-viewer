export const LOCAL_GEDCOM_URL = '/__local__/tree.ged';
export const LOCAL_CHRONICLE_URL = '/__local__/chronicle.json';

export interface LocalBookmark {
  id: string;
  label: string;
}

export interface ChroniclePerson {
  id: string;
  name: string;
  lifespan: string;
  place: string;
  bio: string;
}

export interface ChronicleChapter {
  id: string;
  num: number;
  label: string;
  title: string;
  mapFile: string | null;
  paragraphs: string[];
  people: ChroniclePerson[];
}

export interface ChronicleDocument {
  id: string;
  title: string;
  archive: string;
  summary: string;
  content: string;
}

export interface ChronicleExportItem {
  filename: string;
  label: string;
  kind: 'svg' | 'pdf' | 'html' | 'ged';
  sizeKb: number;
}

export interface LocalChronicleData {
  title: string;
  subtitle: string;
  span: string;
  totalPeople: number;
  chapters: ChronicleChapter[];
  documents: ChronicleDocument[];
  exports: ChronicleExportItem[];
}

/** Returns true when a local GEDCOM file is wired via `.env` and served by Vite. */
export function isLocalTreeAvailable(): boolean {
  return import.meta.env?.VITE_LOCAL_TREE_AVAILABLE === 'true';
}

/** Returns true when a local chronicle JSON bundle is wired via `.env`. */
export function isLocalChronicleAvailable(): boolean {
  return import.meta.env?.VITE_LOCAL_CHRONICLE_AVAILABLE === 'true';
}

export function getLocalTreeTitle(): string | undefined {
  const raw = import.meta.env?.VITE_LOCAL_TITLE?.trim();
  return raw || undefined;
}

export function getLocalDefaultIndi(): string | undefined {
  const raw = import.meta.env?.VITE_LOCAL_DEFAULT_INDI?.trim();
  return raw || undefined;
}

export function getLocalDefaultGenUp(): number | undefined {
  const raw = import.meta.env?.VITE_LOCAL_DEFAULT_GEN_UP?.trim();
  if (!raw) {
    return undefined;
  }
  const parsed = parseInt(raw, 10);
  return Number.isInteger(parsed) && parsed >= 0 && parsed <= 99
    ? parsed
    : undefined;
}

/**
 * Parses `VITE_LOCAL_BOOKMARKS` formatted as `ID1:Label 1,ID2:Label 2`.
 * Keeps personal names in git-ignored `.env` rather than tracked source code.
 */
export function getLocalBookmarks(): LocalBookmark[] {
  const raw = import.meta.env?.VITE_LOCAL_BOOKMARKS?.trim();
  if (!raw) {
    return [];
  }
  return raw
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const sep = entry.indexOf(':');
      if (sep <= 0) {
        return null;
      }
      const id = entry.slice(0, sep).trim();
      const label = entry.slice(sep + 1).trim();
      return id && label ? {id, label} : null;
    })
    .filter((item): item is LocalBookmark => item !== null);
}
