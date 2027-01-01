import { useState } from 'react';
import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider, useToast } from './context/ToastContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppShell } from './components/Layout';
import { TokenGateModal } from './components/TokenGate';
import { ImportModal } from './components/ImportModal';
import { LandingPage } from './pages/LandingPage';
import { DashboardPage } from './pages/DashboardPage';
import { RelationshipsPage } from './pages/RelationshipsPage';
import { PipelinesPage } from './pages/PipelinesPage';
import { ExplorePage } from './pages/ExplorePage';
import { JobsHistoryPage } from './pages/JobsHistoryPage';
import { AppSettingsPage } from './pages/AppSettingsPage';
import { DatasetLayout } from './pages/DatasetLayout';
import { OverviewTab } from './pages/OverviewTab';
import { WorkspaceTab } from './pages/WorkspaceTab';
import { ProfileTab } from './pages/ProfileTab';
import { ReviewTab } from './pages/ReviewTab';
import { ReadinessTab } from './pages/ReadinessTab';
import { AssistantTab } from './pages/AssistantTab';
import { HistoryTab } from './pages/HistoryTab';
import { SettingsTab } from './pages/SettingsTab';
import { ExportsTab } from './pages/ExportsTab';

function SessionWorkspace() {
  const [client] = useState(() => new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
  }));
  useEffect(() => () => client.clear(), [client]);
  return (
    <QueryClientProvider client={client}>
      <ToastProvider>
        <AppRoutes />
      </ToastProvider>
    </QueryClientProvider>
  );
}

function OwnerBoundary() {
  const { sessionEpoch } = useAuth();
  // Discard local drafts, results, toasts and dialogs as well as query data.
  return <SessionWorkspace key={sessionEpoch} />;
}

function AppRoutes() {
  const navigate = useNavigate();
  const toast = useToast();
  const [importOpen, setImportOpen] = useState(false);
  const [importSheet, setImportSheet] = useState('');

  const openImport = (sheet = '') => {
    setImportSheet(sheet);
    setImportOpen(true);
  };

  return (
    <>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route
          path="/dashboard"
          element={
            <AppShell onOpenImport={() => openImport()}>
              <DashboardPage onOpenImport={() => openImport()} />
            </AppShell>
          }
        />
        <Route
          path="/relationships"
          element={
            <AppShell onOpenImport={() => openImport()}>
              <RelationshipsPage />
            </AppShell>
          }
        />
        <Route
          path="/pipelines"
          element={
            <AppShell onOpenImport={() => openImport()}>
              <PipelinesPage />
            </AppShell>
          }
        />
        <Route
          path="/assistant"
          element={
            <AppShell onOpenImport={() => openImport()}>
              <ExplorePage />
            </AppShell>
          }
        />
        <Route
          path="/history"
          element={
            <AppShell onOpenImport={() => openImport()}>
              <JobsHistoryPage />
            </AppShell>
          }
        />
        <Route
          path="/settings"
          element={
            <AppShell onOpenImport={() => openImport()}>
              <AppSettingsPage />
            </AppShell>
          }
        />
        <Route
          path="/datasets/:datasetId"
          element={
            <AppShell onOpenImport={() => openImport()}>
              <DatasetLayout onOpenImport={openImport} />
            </AppShell>
          }
        >
          <Route index element={<OverviewTab />} />
          <Route path="workspace" element={<WorkspaceTab />} />
          <Route path="profile" element={<ProfileTab />} />
          <Route path="review" element={<ReviewTab />} />
          <Route path="readiness" element={<ReadinessTab />} />
          <Route path="assistant" element={<AssistantTab />} />
          <Route path="history" element={<HistoryTab />} />
          <Route path="settings" element={<SettingsTab />} />
          <Route path="exports" element={<ExportsTab />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>

      <TokenGateModal />
      <ImportModal
        open={importOpen}
        defaultSheet={importSheet}
        onClose={() => setImportOpen(false)}
        onSuccess={(dataset) => {
          setImportOpen(false);
          toast.push('Dataset imported', 'success', `${dataset.name} loaded at revision v0.`);
          navigate(`/datasets/${dataset.id}`);
        }}
      />
    </>
  );
}

export function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <BrowserRouter>
            <OwnerBoundary />
          </BrowserRouter>
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
