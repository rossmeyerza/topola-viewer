import {GedcomEntry} from 'parse-gedcom';
import {FormattedMessage} from 'react-intl';
import {parseGedcomDate} from 'topola/gedcom';
import {compareDates} from '../../util/date_util';
import {GedcomData, pointerToId, resolveDate} from '../../util/gedcom_util';
import {PersonLink} from './person-link';

interface Props {
  gedcom: GedcomData;
  indi: string;
}

function mapSpousalFamily(
  familyRecord: GedcomEntry,
  gedcom: GedcomData,
  indi: string,
) {
  const spouseSubEntry = familyRecord.tree?.find(
    (sub) =>
      ['HUSB', 'WIFE'].includes(sub.tag) && pointerToId(sub.data) !== indi,
  );
  const spouseId = spouseSubEntry
    ? pointerToId(spouseSubEntry.data)
    : undefined;
  const spouseRecord = spouseId ? gedcom.indis[spouseId] : undefined;

  const chilSubEntries =
    familyRecord.tree?.filter((sub) => sub.tag === 'CHIL') || [];

  const validChildren = chilSubEntries.filter(
    (childSub) => !!gedcom.indis[pointerToId(childSub.data)],
  );

  const mappedChildren = validChildren.map((childSub) => {
    const childEntry = gedcom.indis[pointerToId(childSub.data)];
    const birt = childEntry?.tree.find((sub) => sub.tag === 'BIRT');
    const dateSub = birt ? resolveDate(birt) : undefined;
    const parsedDate = dateSub ? parseGedcomDate(dateSub.data) : undefined;
    return {childEntry, parsedDate};
  });

  const sortedChildren = mappedChildren
    .sort((a, b) => compareDates(a.parsedDate, b.parsedDate))
    .map((item) => item.childEntry);

  return {
    familyId: pointerToId(familyRecord.pointer),
    spouseTag: spouseSubEntry?.tag,
    spouseRecord,
    children: sortedChildren,
  };
}

export function ImmediateFamily(props: Props) {
  const personEntry = props.gedcom.indis[props.indi];
  if (!personEntry) {
    return null;
  }

  const entries = personEntry.tree;

  const famcEntry = entries.find((sub) => sub.tag === 'FAMC');
  const parentalFamily = famcEntry
    ? props.gedcom.fams[pointerToId(famcEntry.data)]
    : undefined;

  const isParentalFamilyValid = parentalFamily?.tag === 'FAM';
  const husbEntry = isParentalFamilyValid
    ? parentalFamily?.tree.find((sub) => sub.tag === 'HUSB')
    : undefined;
  const wifeEntry = isParentalFamilyValid
    ? parentalFamily?.tree.find((sub) => sub.tag === 'WIFE')
    : undefined;

  const fatherId = husbEntry ? pointerToId(husbEntry.data) : undefined;
  const fatherRecord = fatherId ? props.gedcom.indis[fatherId] : undefined;
  const motherId = wifeEntry ? pointerToId(wifeEntry.data) : undefined;
  const motherRecord = motherId ? props.gedcom.indis[motherId] : undefined;
  const hasParents = fatherRecord || motherRecord;

  const famsEntries = entries.filter((sub) => sub.tag === 'FAMS');
  const spousalFamilies = famsEntries.map(
    (entry) => props.gedcom.fams[pointerToId(entry.data)],
  );
  const validMappedFamilies = spousalFamilies
    .filter(Boolean)
    .map((familyRecord) =>
      mapSpousalFamily(familyRecord, props.gedcom, props.indi),
    )
    .filter((group) => group.spouseRecord || group.children.length > 0);

  if (!hasParents && validMappedFamilies.length === 0) {
    return null;
  }

  return (
    <div className="details-section">
      <div className="details-section-title">
        <FormattedMessage
          id="family.immediate_family"
          defaultMessage="Immediate family"
        />
      </div>

      {hasParents && (
        <>
          <div className="family-group-label">Parents</div>
          <div className="family-chip-list">
            {fatherRecord && (
              <div className="family-chip">
                <PersonLink person={fatherRecord} />
                <span className="family-chip-role">
                  <FormattedMessage id="family.father" defaultMessage="Father" />
                </span>
              </div>
            )}
            {motherRecord && (
              <div className="family-chip">
                <PersonLink person={motherRecord} />
                <span className="family-chip-role">
                  <FormattedMessage id="family.mother" defaultMessage="Mother" />
                </span>
              </div>
            )}
          </div>
        </>
      )}

      {validMappedFamilies.map((group) => {
        const showUnknownSpouse =
          !group.spouseRecord && validMappedFamilies.length > 1;
        return (
          <div key={group.familyId}>
            {(group.spouseRecord || showUnknownSpouse) && (
              <>
                <div className="family-group-label">
                  {group.spouseTag === 'HUSB' ? (
                    <FormattedMessage
                      id="family.husband"
                      defaultMessage="Husband"
                    />
                  ) : (
                    <FormattedMessage id="family.wife" defaultMessage="Wife" />
                  )}
                </div>
                <div className="family-chip-list">
                  <div className="family-chip">
                    {group.spouseRecord ? (
                      <PersonLink person={group.spouseRecord} />
                    ) : (
                      <span style={{color: 'var(--ink-muted)'}}>
                        <FormattedMessage
                          id="family.unknown_spouse"
                          defaultMessage="Unknown spouse"
                        />
                      </span>
                    )}
                    <span className="family-chip-role">Spouse</span>
                  </div>
                </div>
              </>
            )}

            {group.children.length > 0 && (
              <>
                <div className="family-group-label">
                  {group.children.length === 1 ? (
                    <FormattedMessage id="family.child" defaultMessage="Child" />
                  ) : (
                    <FormattedMessage
                      id="family.children"
                      defaultMessage="Children"
                    />
                  )}
                </div>
                <div className="family-chip-list">
                  {group.children.map((child) => (
                    <div key={child.pointer} className="family-chip">
                      <PersonLink person={child} />
                      <span className="family-chip-role">Child</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}
