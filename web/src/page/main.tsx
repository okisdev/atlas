import '@mokiea/fonts/sans.css';
import '@mokiea/fonts/mono.css';
import '@mokiea/react/styles.css';
import './page.css';
import { KitProvider } from '@mokiea/react/provider';
import { Toaster } from '@mokiea/react/toast';
import { createRoot } from 'react-dom/client';
import { useWords } from './language.ts';
import { Page } from './page.tsx';

function Root() {
  const { tag, kit } = useWords();
  return (
    <KitProvider locale={tag} messages={kit}>
      <Page />
      <Toaster position="top-center" variant="pill" />
    </KitProvider>
  );
}

createRoot(document.getElementById('root')!).render(<Root />);

/* The foot of the page belongs to the bar, so the inspector docks at the side. */
if (import.meta.env.DEV && !new URLSearchParams(location.search).has('__mokiea_probe')) {
  void import('@mokiea/inspect/react').then(({ getInspect }) => getInspect()?.setEdge('right'));
}
