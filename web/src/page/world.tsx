import { Component, type ComponentProps, lazy, type ReactNode, Suspense } from 'react';
import { again } from './again.ts';
import { useWords } from './language.ts';
import type WorldMap from './map.tsx';
import { Failed } from './none.tsx';

const Loaded = lazy(() => again(() => import('./map.tsx')));

/** Without it a map that does not load or draw takes the whole page down. */
class Guard extends Component<{ children: ReactNode; instead: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  render() {
    return this.state.failed ? this.props.instead : this.props.children;
  }
}

function Missing() {
  const words = useWords();
  return (
    <div className="missing">
      <Failed action={words.reload} onAction={() => location.reload()}>
        {words.mapFailed}
      </Failed>
    </div>
  );
}

/** The map, which the rest of the page works without. */
export function World({ children, ...props }: ComponentProps<typeof WorldMap> & { children: ReactNode }) {
  return (
    <Guard instead={<Missing />}>
      <Suspense>
        <Loaded {...props} />
      </Suspense>
      {children}
    </Guard>
  );
}
