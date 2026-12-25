import { useState } from 'react';
import WorkspaceLayout, { type View } from './layouts/WorkspaceLayout';
import AssistantPage from './pages/assistant/AssistantPage';

export default function App() {
  const [view, setView] = useState<View>('assistant');

  function navigate(next: View) {
    setView(next);
  }

  return <WorkspaceLayout view={view} navigate={navigate}>
    <AssistantPage monitorView={view === 'android'} openMonitor={() => navigate('android')}/>
  </WorkspaceLayout>;
}