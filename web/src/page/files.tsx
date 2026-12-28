import {
  ChevronRightIcon,
  DownloadIcon,
  EllipsisIcon,
  ExternalLinkIcon,
  LinkIcon,
  TerminalIcon,
} from '@mokiea/react/icon';
import * as Menu from '@mokiea/react/menu';
import { Segmented } from '@mokiea/react/segmented';
import { useState } from 'react';
import { BASE } from './directory.ts';
import { useWords } from './language.ts';
import { Fact, Go, Head, type Shared } from './panel.tsx';
import { tellCopied } from './tell.ts';

const BOOKS = ['all', 'cn', 'hk'] as const;
const HOST = new URL(BASE).host;

/** One file. The whole row opens what can be done with it. */
function FileRow({ name, total, file }: { name: string; total: string; file: string }) {
  const words = useWords();
  const { data } = words;
  const address = `${BASE}catalog/${file}`;
  const local = `/latest/catalog/${file}`;
  const copy = (text: string, what: string) =>
    navigator.clipboard.writeText(text).then(
      () => tellCopied(true, what, words),
      () => tellCopied(false, what, words),
    );
  return (
    <Menu.Root
      label={file}
      trigger={({ open, toggle }) => (
        <button type="button" aria-haspopup="menu" aria-expanded={open} onClick={toggle}>
          <b>{name}</b>
          <span>{total}</span>
          <small>{file}</small>
          <EllipsisIcon />
        </button>
      )}
    >
      <Menu.Content>
        <Menu.Item icon={<LinkIcon />} onSelect={() => copy(address, data.link)}>
          {words.copy(data.link)}
        </Menu.Item>
        <Menu.Item icon={<TerminalIcon />} onSelect={() => copy(`curl -O ${address}`, data.command)}>
          {words.copy(data.command)}
        </Menu.Item>
        <Menu.Separator />
        <Menu.Item
          icon={<DownloadIcon />}
          onSelect={() => Object.assign(document.createElement('a'), { href: local, download: file }).click()}
        >
          {data.download}
        </Menu.Item>
        <Menu.Item icon={<ExternalLinkIcon />} onSelect={() => window.open(local, '_blank', 'noopener')}>
          {data.view}
        </Menu.Item>
      </Menu.Content>
    </Menu.Root>
  );
}

/** What the page is made of, to take away. */
export function Files({ directory, go }: Shared) {
  const { tag, data } = useWords();
  const files = [
    ['brands', directory.brands.length, 'brands.json'],
    ['carriers', directory.carriers.length, 'carriers.json'],
    ['airlines', directory.airlines.length, 'airlines.json'],
    ['airports', directory.airports.length, 'airports.json'],
    ['callingCodes', directory.callingCodes.length, 'calling-codes.json'],
    ['domains', directory.brands.reduce((total, { domains }) => total + domains.length, 0), 'services.json'],
  ] as const;
  return (
    <>
      <Head title={data.title} go={go} />
      <ul className="rows files">
        {files.map(([name, total, file]) => (
          <li key={name}>
            <FileRow name={data[name]} total={total.toLocaleString(tag)} file={file} />
          </li>
        ))}
        <li>
          <Go to={{ data: 'contacts' }} go={go}>
            <b>{data.contacts}</b>
            <span>{directory.books.all.toLocaleString(tag)}</span>
            <ChevronRightIcon />
          </Go>
        </li>
      </ul>
    </>
  );
}

export function Contacts({ directory, go }: Shared) {
  const [book, setBook] = useState<(typeof BOOKS)[number]>('all');
  const { data } = useWords();
  const file = `${BASE}contacts/${book}.vcf`;
  return (
    <>
      <Head title={data.contacts} note={data.calls} back={{ data: 'files' }} go={go} />
      <div className="books">
        <Segmented
          label={data.book}
          value={book}
          onChange={setBook}
          options={BOOKS.map((value) => ({ value, label: data.books[value], count: directory.books[value] }))}
        />
      </div>
      <dl className="facts">
        <Fact label="CardDAV" values={[book === 'all' ? HOST : `https://${HOST}/dav/${book}/`]} />
        <div>
          <dt>{data.signIn}</dt>
          <dd>
            <span>{data.anyone}</span>
          </dd>
        </div>
        <Fact
          label={data.file}
          values={[file]}
          href={() => `/latest/contacts/${book}.vcf`}
          show={() => `${book}.vcf`}
        />
      </dl>
    </>
  );
}
