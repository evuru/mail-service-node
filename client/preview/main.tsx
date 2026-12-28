// Static preview of the public site (landing, docs, design) for sharing as a page.
// Built with `npm run build:preview`; not part of the production app.
import React from 'react';
import ReactDOM from 'react-dom/client';
import { MemoryRouter, Routes, Route, Link } from 'react-router-dom';
import '../src/index.css';
import { LandingPage } from '../src/pages/LandingPage';
import { DocsPage } from '../src/pages/DocsPage';
import { DesignPage } from '../src/pages/DesignPage';
import { FeaturesPage } from '../src/pages/FeaturesPage';
import { HowItWorksPage } from '../src/pages/HowItWorksPage';
import { LegacyDocsPage } from '../src/pages/LegacyDocsPage';
import { PublicPage, PageHero } from '../src/components/PublicLayout';
import { useUIStore } from '../src/store/uiStore';

// Follow the viewer's light/dark setting when it sets one on <html data-theme>.
function syncViewerTheme() {
  const t = document.documentElement.getAttribute('data-theme');
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  let saved = 'system';
  try { saved = JSON.parse(localStorage.getItem('ui-store') || '{}').state?.theme ?? 'system'; } catch { /* storage may be blocked */ }
  const mode = t === 'dark' || t === 'light' ? t : saved;
  document.documentElement.classList.toggle('dark', mode === 'dark' || (mode === 'system' && prefersDark));
}
syncViewerTheme();
new MutationObserver(syncViewerTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
useUIStore.subscribe(() => setTimeout(() => {
  const { theme } = useUIStore.getState();
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.classList.toggle('dark', theme === 'dark' || (theme === 'system' && prefersDark));
}));

function NotInPreview({ what }: { what: string }) {
  return (
    <PublicPage>
      <PageHero badge="Preview" title={what} subtitle="This part runs in the live app, not in this static preview." />
      <div className="mx-auto max-w-3xl px-5 py-12 text-center">
        <Link to="/" className="text-[14px] font-medium text-kor-primary-text underline underline-offset-4">Back to the home page</Link>
      </div>
    </PublicPage>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <MemoryRouter>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/docs" element={<DocsPage />} />
        <Route path="/docs/legacy" element={<LegacyDocsPage />} />
        <Route path="/design" element={<DesignPage />} />
        <Route path="/features" element={<FeaturesPage />} />
        <Route path="/how-it-works" element={<HowItWorksPage />} />
        <Route path="/pricing" element={<NotInPreview what="Pricing" />} />
        <Route path="/login" element={<NotInPreview what="Sign in" />} />
        <Route path="/register" element={<NotInPreview what="Create an account" />} />
        <Route path="*" element={<NotInPreview what="Page" />} />
      </Routes>
    </MemoryRouter>
  </React.StrictMode>,
);
