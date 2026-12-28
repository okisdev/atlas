import { Button } from '@mokiea/react/button';
import { SearchIcon, SearchXIcon, WifiOffIcon } from '@mokiea/react/icon';
import type { ReactNode } from 'react';
import { useWords } from './language.ts';

/** What a card says when it has nothing to list. */
export function None({ sign = <SearchXIcon />, children }: { sign?: ReactNode; children: string }) {
  return (
    <p className="none" role="status">
      {sign}
      {children}
    </p>
  );
}

export function Looking() {
  return <None sign={<SearchIcon />}>{useWords().looking}</None>;
}

/** A file did not arrive. */
export function Failed({ action, onAction, children }: { action: string; onAction: () => void; children?: string }) {
  const { failed } = useWords();
  return (
    <>
      <None sign={<WifiOffIcon />}>{children ?? failed}</None>
      <Button className="again" onClick={onAction}>
        {action}
      </Button>
    </>
  );
}
