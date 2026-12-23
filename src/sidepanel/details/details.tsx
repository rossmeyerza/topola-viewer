import {Text} from '@mantine/core';
import flatMap from 'array.prototype.flatmap';
import {GedcomEntry} from 'parse-gedcom';
import {FormattedMessage, useIntl} from 'react-intl';
import {parseGedcomDate} from 'topola/gedcom';
import type {ModelData} from 'topola/model';
import {useMemo} from 'react';
import {calcAge} from '../../util/age_util';
import {formatDateOrRange} from '../../util/date_util';
import {findRelationship} from '../../util/relationship';
import {
  dereference,
  GedcomData,
  getData,
  getExidData,
  getFileName,
  getImageFileEntry,
  getNonImageFileEntry,
  mapToSource,
  resolveDate,
  resolveFileUrl,
} from '../../util/gedcom_util';
import {Config, Ids} from '../config/config';
import {AdditionalFiles, FileEntry} from './additional-files';
import {ALL_SUPPORTED_EVENT_TYPES, Events} from './events';
import {ImmediateFamily} from './immediate-family';
import {MultilineText} from './multiline-text';
import {Sources} from './sources';
import {TranslatedTag} from './translated-tag';
import {WrappedImage} from './wrapped-image';

const EXCLUDED_TAGS = [
  ...ALL_SUPPORTED_EVENT_TYPES,
  'NAME',
  'SEX',
  'FAMC',
  'FAMS',
  'NOTE',
  'SOUR',
  'FACT',
];

function dataDetails(entry: GedcomEntry) {
  const lines = [];
  if (entry.data) {
    lines.push(...(entry.tag === 'EXID' ? getExidData(entry) : getData(entry)));
  }
  entry.tree
    .filter((subentry) => subentry.tag === 'NOTE')
    .forEach((note) =>
      getData(note).forEach((line) => lines.push(<i>{line}</i>)),
    );
  if (!lines.length) {
    return null;
  }
  return (
    <>
      <div className="details-section-title">
        <TranslatedTag tag={entry.tag} />
      </div>
      <span>
        <MultilineText lines={lines} />
      </span>
    </>
  );
}

function attributeDetails(entry: GedcomEntry) {
  if (!entry.data) {
    return null;
  }

  const attributeName = entry.tree
    .filter((subentry) => subentry.tag === 'TYPE')
    .flatMap((type) => getData(type))
    .join()
    .trim();

  const attributeValue = getData(entry).join(' ').trim();
  return (
    <>
      <div className="details-section-title">
        <TranslatedTag tag={entry.tag} />
      </div>
      <div>
        {attributeName ? (
          <>
            <b>{attributeName}</b>: {attributeValue}
          </>
        ) : (
          attributeValue
        )}
      </div>
    </>
  );
}

function imageDetails(
  objectEntryReference: GedcomEntry,
  gedcom: GedcomData,
  images?: Map<string, string>,
) {
  const imageEntry = dereference(
    objectEntryReference,
    gedcom,
    (gedcom) => gedcom.other,
  );

  const imageFileEntry = getImageFileEntry(imageEntry);

  if (!imageFileEntry || !hasData(imageEntry)) {
    return null;
  }

  return (
    <div className="person-image">
      <WrappedImage
        url={resolveFileUrl(imageFileEntry.data, images)}
        filename={getFileName(imageFileEntry) || ''}
      />
    </div>
  );
}

function sourceDetails(
  sourceReferenceEntries: GedcomEntry[],
  gedcom: GedcomData,
) {
  const sources = sourceReferenceEntries.map((sourceEntryReference) =>
    mapToSource(sourceEntryReference, gedcom),
  );

  if (!sources.length) {
    return null;
  }

  return (
    <>
      <div className="details-section-title">
        <TranslatedTag tag="SOUR" />
      </div>
      <Sources sources={sources} />
    </>
  );
}

function fileDetails(
  objectEntries: GedcomEntry[],
  gedcom: GedcomData,
  images?: Map<string, string>,
) {
  const files: FileEntry[] = [];
  objectEntries
    .map((objectEntry) =>
      dereference(objectEntry, gedcom, (gedcom) => gedcom.other),
    )
    .forEach((objectEntry) => {
      const fileEntry = getNonImageFileEntry(objectEntry);
      if (fileEntry) {
        files.push({
          url: resolveFileUrl(fileEntry.data, images),
          filename: getFileName(fileEntry),
          titl: objectEntry.tree.find((entry) => entry.tag === 'TITL')?.data,
        });
      }
    });

  if (!files.length) {
    return null;
  }

  return (
    <>
      <div className="details-section-title">
        <TranslatedTag tag="OBJE" />
      </div>
      <AdditionalFiles files={files} />
    </>
  );
}

function noteDetails(noteEntryReference: GedcomEntry, gedcom: GedcomData) {
  const noteEntry = dereference(
    noteEntryReference,
    gedcom,
    (gedcom) => gedcom.other,
  );

  if (!noteEntry || !hasData(noteEntry)) {
    return null;
  }

  return (
    <div className="config-card">
      <div className="details-section-title">Note</div>
      <MultilineText
        lines={getData(noteEntry).map((line, index) => (
          <i key={index}>{line}</i>
        ))}
      />
    </div>
  );
}

function getFullNameParts(entry: GedcomEntry | undefined) {
  if (!entry) {
    return {fullName: '', nameType: undefined as string | undefined};
  }
  const prefix = entry.tree.find((e) => e.tag === 'NPFX')?.data;
  let given = entry.tree.find((e) => e.tag === 'GIVN')?.data;
  let rufname = entry.tree.find((e) => e.tag === '_RUFNAME')?.data;
  const nickname = entry.tree.find((e) => e.tag === 'NICK')?.data;
  const surnamePrefix = entry.tree.find((e) => e.tag === 'SPFX')?.data;
  const surname = entry.tree.find((e) => e.tag === 'SURN')?.data;
  const suffix = entry.tree.find((e) => e.tag === 'NSFX')?.data;

  if (given && rufname && given.includes(rufname)) {
    given = given.replace(rufname, `"${rufname}"`);
    rufname = undefined;
  }

  const parts = [
    prefix,
    given,
    rufname && `"${rufname}"`,
    nickname && `(${nickname})`,
    surnamePrefix,
    surname,
    suffix,
  ].filter(Boolean);

  const fullName = parts.join(' ').trim() || entry.data.replaceAll('/', '');
  const nameType = entry.tree.find(
    (e) => e.tag === 'TYPE' && e.data !== 'Unknown',
  )?.data;
  return {fullName, nameType};
}

function getInitials(name: string): string {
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

function getSectionForEachMatchingEntry(
  entries: GedcomEntry[],
  gedcom: GedcomData,
  tags: string[],
  detailsFunction: (
    entry: GedcomEntry,
    gedcom: GedcomData,
    images?: Map<string, string>,
  ) => React.ReactNode | null,
  images?: Map<string, string>,
): React.ReactNode[] {
  return flatMap(tags, (tag) =>
    entries
      .filter((entry) => entry.tag === tag)
      .map((entry) => detailsFunction(entry, gedcom, images)),
  )
    .filter((element) => element !== null)
    .map((element, index) => (
      <div className="details-section" key={index}>
        {element}
      </div>
    ));
}

function combineAllMatchingEntriesIntoSingleSection(
  entries: GedcomEntry[],
  gedcom: GedcomData,
  tags: string[],
  detailsFunction: (
    entries: GedcomEntry[],
    gedcom: GedcomData,
    images?: Map<string, string>,
  ) => React.ReactNode | null,
  images?: Map<string, string>,
): React.ReactNode {
  const entriesWithMatchingTag = flatMap(tags, (tag) =>
    entries.filter((entry) => entry.tag === tag),
  ).filter((element) => element !== null);

  const sectionWithDetails = entriesWithMatchingTag.length
    ? detailsFunction(entriesWithMatchingTag, gedcom, images)
    : null;

  if (!sectionWithDetails) {
    return null;
  }

  return <div className="details-section">{sectionWithDetails}</div>;
}

function hasData(entry: GedcomEntry) {
  return entry.tree.length > 0 || (entry.data && !entry.data.startsWith('@'));
}

function getOtherSections(entries: GedcomEntry[], gedcom: GedcomData) {
  return entries
    .filter((entry) => !EXCLUDED_TAGS.includes(entry.tag))
    .map((entry) => dereference(entry, gedcom, (gedcom) => gedcom.other))
    .filter(hasData)
    .map((entry) => dataDetails(entry))
    .filter((element) => element !== null)
    .map((element, index) => (
      <div className="details-section" key={index}>
        {element}
      </div>
    ));
}

interface Props {
  gedcom: GedcomData;
  modelData?: ModelData;
  indi: string;
  anchorIndiId?: string;
  onSelectPerson?: (id: string) => void;
  config: Config;
  images?: Map<string, string>;
}

export function Details(props: Props) {
  const intl = useIntl();
  const entries = props.gedcom.indis[props.indi].tree;

  const anchorName = useMemo(() => {
    if (!props.modelData || !props.anchorIndiId) {
      return '';
    }
    const anchor = props.modelData.indis.find(
      (p) => p.id === props.anchorIndiId,
    );
    return anchor?.firstName?.split(/\s+/)[0] || '';
  }, [props.modelData, props.anchorIndiId]);

  const relationship = useMemo(() => {
    if (
      !props.modelData ||
      !props.anchorIndiId ||
      props.anchorIndiId === props.indi
    ) {
      return null;
    }
    return findRelationship(props.modelData, props.anchorIndiId, props.indi);
  }, [props.modelData, props.anchorIndiId, props.indi]);

  const primaryName = entries.find((e) => e.tag === 'NAME');
  const {fullName, nameType} = getFullNameParts(primaryName);
  const sex = entries.find((e) => e.tag === 'SEX')?.data;
  const monogramClass =
    sex === 'F' ? 'is-female' : sex === 'M' ? 'is-male' : '';

  const birthEntry = entries.find((e) => e.tag === 'BIRT');
  const deathEntry = entries.find((e) => e.tag === 'DEAT');
  const birthDateRaw = birthEntry ? resolveDate(birthEntry) : undefined;
  const deathDateRaw = deathEntry ? resolveDate(deathEntry) : undefined;
  const birthLabel = birthDateRaw
    ? formatDateOrRange(parseGedcomDate(birthDateRaw.data), intl)
    : '';
  const deathLabel = deathDateRaw
    ? formatDateOrRange(parseGedcomDate(deathDateRaw.data), intl)
    : '';
  const lifespan =
    birthLabel && deathLabel
      ? `${birthLabel} – ${deathLabel}`
      : birthLabel
        ? `b. ${birthLabel}`
        : deathLabel
          ? `d. ${deathLabel}`
          : '';
  const ageAtDeath =
    birthDateRaw && deathDateRaw
      ? calcAge(birthDateRaw.data, deathDateRaw.data, intl)
      : undefined;

  return (
    <div className="details" data-testid="details">
      <div className="details-hero">
        <div className={`person-monogram ${monogramClass}`} aria-hidden="true">
          {getInitials(fullName)}
        </div>
        <div style={{minWidth: 0, flex: 1}}>
          <h2 className="details-hero-name">
            {fullName ? (
              fullName
            ) : (
              <FormattedMessage id="name.unknown_name" defaultMessage="N.N." />
            )}
          </h2>
          {nameType && (
            <Text size="xs" style={{color: 'var(--ink-muted)', marginTop: 2}}>
              <TranslatedTag tag={nameType} />
            </Text>
          )}
          {(lifespan || ageAtDeath || props.config.id === Ids.SHOW) && (
            <div className="details-hero-meta">
              {lifespan && <span className="meta-pill">{lifespan}</span>}
              {ageAtDeath && (
                <span className="meta-pill meta-pill--accent">{ageAtDeath}</span>
              )}
              {props.config.id === Ids.SHOW && (
                <span className="meta-pill">{props.indi}</span>
              )}
            </div>
          )}
        </div>
      </div>

      {relationship && (
        <details className="relation-disclosure">
          <summary>
            <span className="relation-pill">{relationship.label}</span>
            {anchorName && (
              <span className="relation-anchor">of {anchorName}</span>
            )}
          </summary>
          <ol className="relation-path">
            {relationship.path.map((step, idx) => (
              <li key={`${step.id}-${idx}`} className="relation-step">
                {idx > 0 && step.edgeLabel && (
                  <span className="relation-edge">{step.edgeLabel}</span>
                )}
                <button
                  type="button"
                  className="relation-step-btn"
                  onClick={() => props.onSelectPerson?.(step.id)}
                >
                  {step.name}
                </button>
              </li>
            ))}
          </ol>
        </details>
      )}

      {getSectionForEachMatchingEntry(
        entries,
        props.gedcom,
        ['OBJE'],
        imageDetails,
        props.images,
      )}
      <ImmediateFamily gedcom={props.gedcom} indi={props.indi} />
      <Events
        gedcom={props.gedcom}
        entries={entries}
        indi={props.indi}
        images={props.images}
      />
      {getSectionForEachMatchingEntry(
        entries,
        props.gedcom,
        ['FACT'],
        attributeDetails,
      )}
      {getOtherSections(entries, props.gedcom)}
      {getSectionForEachMatchingEntry(
        entries,
        props.gedcom,
        ['NOTE'],
        noteDetails,
      )}
      {combineAllMatchingEntriesIntoSingleSection(
        entries,
        props.gedcom,
        ['OBJE'],
        fileDetails,
        props.images,
      )}
      {combineAllMatchingEntriesIntoSingleSection(
        entries,
        props.gedcom,
        ['SOUR'],
        sourceDetails,
      )}
    </div>
  );
}
