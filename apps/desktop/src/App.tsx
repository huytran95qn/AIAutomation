import { useState } from 'react';
import WorkspaceLayout, { type View } from './layouts/WorkspaceLayout';
import AssistantPage from './pages/assistant/AssistantPage';
import StudioPage from './pages/studio/StudioPage';

export default function App() {
  const [view, setView] = useState<View>('assistant');

  function navigate(next: View) {
    setView(next);
  }

  return <WorkspaceLayout view={view} navigate={navigate}>
    {view === 'studio' ? <StudioPage /> : <AssistantPage />}
  </WorkspaceLayout>;
}