import {List, Text} from '@mantine/core';
import {IconPointFilled} from '@tabler/icons-react';
import {useIntl} from 'react-intl';
import {formatDateOrRange} from '../../util/date_util';
import {Source} from '../../util/gedcom_util';
import {LinkifyNewTab} from './linkify-new-tab';

interface Props {
  sources?: Source[];
}

export function Sources({sources}: Props) {
  const intl = useIntl();

  if (!sources?.length) return null;

  return (
    <List spacing={6} size="sm">
      {sources.map((source, index) => (
        <List.Item
          key={index}
          icon={
            <IconPointFilled
              size={10}
              style={{color: 'var(--accent)', verticalAlign: 'middle'}}
            />
          }
        >
          <Text
            size="sm"
            fw={700}
            style={{color: 'var(--ink-primary)', lineHeight: 1.3}}
          >
            <LinkifyNewTab>
              {[source.author, source.title, source.publicationInfo]
                .filter((sourceElement) => !!sourceElement)
                .join(', ')}
            </LinkifyNewTab>
          </Text>
          <Text
            size="sm"
            style={{color: 'var(--ink-secondary)', lineHeight: 1.35}}
          >
            <LinkifyNewTab>{source.page}</LinkifyNewTab>
            {source.date && ` [${formatDateOrRange(source.date, intl)}]`}
          </Text>
        </List.Item>
      ))}
    </List>
  );
}
