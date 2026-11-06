import { useState } from 'react';
import { PasswordProvider } from './password';
import { ImagesTool } from './components/ImagesTool';
import { OrganizeTool } from './components/OrganizeTool';
import { SplitTool } from './components/SplitTool';
import { UnlockTool } from './components/UnlockTool';

const TABS = [
  { id: 'organize', label: 'Merge & rearrange' },
  { id: 'split', label: 'Split' },
  { id: 'images', label: 'Images to PDF' },
  { id: 'unlock', label: 'Remove password' },
] as const;

type TabId = (typeof TABS)[number]['id'];

export function App() {
  const [tab, setTab] = useState<TabId>('organize');

  return (
    <PasswordProvider>
      <div className="shell">
        <header>
          <h1>Static PDF Operations</h1>
          <p className="privacy">
            <span aria-hidden="true">🔒</span> Your files are processed inside this browser tab. Nothing is uploaded
            or stored.
          </p>
        </header>

        <div role="tablist" aria-label="Tools" className="tabs">
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              id={`tab-${t.id}`}
              aria-selected={tab === t.id}
              aria-controls={`panel-${t.id}`}
              className={tab === t.id ? 'tab active' : 'tab'}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* All tools stay mounted so switching tabs keeps your work. */}
        <main>
          <div role="tabpanel" id="panel-organize" aria-labelledby="tab-organize" hidden={tab !== 'organize'}>
            <OrganizeTool />
          </div>
          <div role="tabpanel" id="panel-split" aria-labelledby="tab-split" hidden={tab !== 'split'}>
            <SplitTool />
          </div>
          <div role="tabpanel" id="panel-images" aria-labelledby="tab-images" hidden={tab !== 'images'}>
            <ImagesTool />
          </div>
          <div role="tabpanel" id="panel-unlock" aria-labelledby="tab-unlock" hidden={tab !== 'unlock'}>
            <UnlockTool />
          </div>
        </main>

        <footer>
          <p>
            Closing or reloading this tab clears everything. You can check that nothing leaves your device by
            watching the Network tab in your browser's developer tools, or by switching off your connection after the
            page loads.
          </p>
        </footer>
      </div>
    </PasswordProvider>
  );
}
