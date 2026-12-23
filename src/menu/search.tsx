import {Combobox, TextInput, useCombobox} from '@mantine/core';
import {IconSearch} from '@tabler/icons-react';
import React, {useEffect, useRef} from 'react';
import {IntlShape, useIntl} from 'react-intl';
import {PersonRecord} from 'topola/model';
import {formatDateOrRange} from '../util/date_util';
import {SearchResult} from './search_index';
import {
  registerSearchInput,
  unregisterSearchInput,
} from './use_search_shortcut';

function getNameLine(result: SearchResult) {
  return [result.indi.firstName, result.indi.lastName].join(' ').trim();
}

function getDescriptionLine(indi: PersonRecord, currentIntl: IntlShape) {
  const birthDate = formatDateOrRange(indi.birth, currentIntl);
  const deathDate = formatDateOrRange(indi.death, currentIntl);
  if (!birthDate && !deathDate) {
    return '';
  }
  if (!deathDate) {
    return `b. ${birthDate}`;
  }
  if (!birthDate) {
    return `d. ${deathDate}`;
  }
  return `${birthDate} – ${deathDate}`;
}

interface Props {
  results: SearchResult[];
  value: string;
  onSearchChange: (value: string) => void;
  onResultSelect: (id: string) => void;
  hideShortcutHint?: boolean;
}

/** Displays and handles the search box in the top bar. */
export const SearchBar = React.memo(function SearchBar(props: Props) {
  const intl = useIntl();
  const wrapperRef = useRef<HTMLDivElement>(null);

  const combobox = useCombobox({
    onDropdownClose: () => combobox.resetSelectedOption(),
  });

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) {
      return;
    }
    const input = el.querySelector('input');
    if (input) {
      registerSearchInput(input);
      return () => unregisterSearchInput(input);
    }
  }, []);

  const placeholder = intl.formatMessage({
    id: 'menu.search.placeholder',
    defaultMessage: 'Search ancestors…',
  });

  const hasResults = props.results.length > 0;
  const hasValue = props.value.trim().length > 0;

  return (
    <div ref={wrapperRef} className="archival-search-wrapper ui search">
      <Combobox
        store={combobox}
        width={320}
        position="bottom"
        shadow="md"
        onOptionSubmit={(val) => {
          props.onResultSelect(val);
          combobox.closeDropdown();
        }}
      >
        <Combobox.Target>
          <TextInput
            placeholder={placeholder}
            value={props.value}
            onChange={(event) => {
              props.onSearchChange(event.currentTarget.value);
              combobox.openDropdown();
              combobox.updateSelectedOptionIndex();
            }}
            onClick={() => {
              if (hasValue) combobox.openDropdown();
            }}
            onFocus={() => {
              if (hasValue) combobox.openDropdown();
            }}
            onBlur={() => combobox.closeDropdown()}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && hasResults) {
                props.onResultSelect(props.results[0].id);
                combobox.closeDropdown();
              }
            }}
            leftSection={
              <IconSearch
                size={15}
                stroke={2}
                style={{color: 'var(--ink-muted)'}}
              />
            }
            rightSection={
              !props.hideShortcutHint && !hasValue ? (
                <kbd className="search-kbd">/</kbd>
              ) : null
            }
            rightSectionPointerEvents="none"
            aria-keyshortcuts="/"
            size="sm"
            radius="xl"
            classNames={{input: 'archival-search-input'}}
          />
        </Combobox.Target>

        {hasValue && (
          <Combobox.Dropdown className="search-dropdown results" p={0}>
            <Combobox.Options mah={340} style={{overflowY: 'auto'}}>
              {hasResults ? (
                props.results.map((result) => {
                  const desc = getDescriptionLine(result.indi, intl);
                  return (
                    <Combobox.Option
                      value={result.id}
                      key={result.id}
                      className="search-result-option result"
                    >
                      <div className="search-result-name">
                        {getNameLine(result)}
                      </div>
                      {desc && (
                        <div className="search-result-dates">{desc}</div>
                      )}
                    </Combobox.Option>
                  );
                })
              ) : (
                <Combobox.Empty style={{color: 'var(--ink-muted)'}}>
                  {intl.formatMessage({
                    id: 'menu.search.no_results',
                    defaultMessage: 'No results found',
                  })}
                </Combobox.Empty>
              )}
            </Combobox.Options>
          </Combobox.Dropdown>
        )}
      </Combobox>
    </div>
  );
});
