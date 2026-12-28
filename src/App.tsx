import { useCallback, useEffect, useState } from 'react';
import { CheckCircle, Info, WarningCircle, X } from '@phosphor-icons/react';
import type {
  AppSettings,
  Project,
  ProjectWithTab,
  ReaperMode,
  ReaperTelemetry,
} from '@shared/types';
import { Sidebar, type NavSection } from '@/components/Sidebar';
import { ProjectsPage } from '@/pages/ProjectsPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { StudioPage } from '@/pages/StudioPage';
import { NewProjectModal } from '@/pages/NewProjectModal';
import { EditProjectModal } from '@/pages/EditProjectModal';
import { cn } from '@/lib/utils';

interface ToastMessage {
  id: number;
  text: string;
  tone: 'info' | 'warning' | 'success';
}

const INITIAL_TELEMETRY: ReaperTelemetry = {
  connectionState: 'mock',
  isMock: true,
  playState: 0,
  playPositionSec: 0,
  cursorPositionSec: 0,
  guitarPeakDb: -60,
  trackCount: 2,
  armedCount: 1,
  sessionReady: false,
  activeTrimStartSec: 0,
  activeTrimEndSec: 48,
  updatedAt: Date.now(),
};

export default function App() {
  const [navSection, setNavSection] = useState<NavSection>('projects');
  const [projects, setProjects] = useState<Project[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [activeProject, setActiveProject] = useState<ProjectWithTab | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [telemetry, setTelemetry] = useState<ReaperTelemetry>(INITIAL_TELEMETRY);
  const [newModalOpen, setNewModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const notify = useCallback((text: string, tone: ToastMessage['tone'] = 'info') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-2), { id, text, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const refreshProjects = useCallback(async () => {
    setLoadingProjects(true);
    try {
      const list = await window.coverflow.listProjects();
      setProjects(list);
    } finally {
      setLoadingProjects(false);
    }
  }, []);

  useEffect(() => {
    void Promise.all([
      refreshProjects(),
      window.coverflow.getSettings().then(setSettings),
      window.coverflow.getReaperTelemetry().then(setTelemetry),
    ]);
    const unsubTel = window.coverflow.onReaperTelemetry((t) => setTelemetry(t));
    return unsubTel;
  }, [refreshProjects]);

  const handleOpenProject = useCallback(
    async (id: string) => {
      const full = await window.coverflow.getProject(id);
      if (!full) {
        notify('Проект не найден или был удалён.', 'warning');
        return;
      }
      setActiveProject(full);
    },
    [notify]
  );

  const handleOpenDemo = useCallback(async () => {
    const existing = projects.find((p) => p.id === 'demo-midnight-drive');
    if (existing) {
      await handleOpenProject(existing.id);
      return;
    }
    const created = await window.coverflow.createDemoProject();
    await refreshProjects();
    setActiveProject(created);
  }, [projects, handleOpenProject, refreshProjects]);

  const handleDeleteProject = useCallback(
    async (id: string) => {
      const ok = await window.coverflow.deleteProject(id);
      if (ok) {
        if (activeProject?.id === id) setActiveProject(null);
        await refreshProjects();
        notify('Проект удалён из истории.', 'info');
      }
    },
    [activeProject?.id, refreshProjects, notify]
  );

  const handleSaveSettings = useCallback(async (patch: Partial<AppSettings>): Promise<string[]> => {
    const res = await window.coverflow.updateSettings(patch);
    setSettings(res.settings);
    return res.hotkeyWarnings;
  }, []);

  const handleTestReaper = useCallback(async () => {
    const t = await window.coverflow.testReaperConnection();
    setTelemetry(t);
    if (t.connectionState === 'connected_lua') {
      notify('Подключено к REAPER + coverflow_bridge.lua.', 'success');
    } else if (t.connectionState === 'http_only') {
      notify('HTTP API доступен. Запустите coverflow_bridge.lua в REAPER для автодорожек.', 'warning');
    } else if (t.isMock) {
      notify('Активен Mock REAPER Mode — можно тестировать всё без DAW.', 'info');
    } else {
      notify(t.lastError ?? 'REAPER не отвечает.', 'warning');
    }
  }, [notify]);

  const handleQuickModeChange = useCallback(
    async (mode: ReaperMode) => {
      await handleSaveSettings({ reaperMode: mode });
      const t = await window.coverflow.testReaperConnection();
      setTelemetry(t);
    },
    [handleSaveSettings]
  );

  if (!settings) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-app text-[13px] text-text-secondary">
        Инициализация Gita Studio...
      </div>
    );
  }

  return (
    <div className="relative flex h-full w-full overflow-hidden bg-app text-text-primary">
      {activeProject ? (
        <StudioPage
          project={activeProject}
          settings={settings}
          telemetry={telemetry}
          onBack={() => {
            setActiveProject(null);
            setNavSection('projects');
            void refreshProjects();
          }}
          onOpenSettings={() => {
            setActiveProject(null);
            setNavSection('settings');
          }}
          onProjectUpdated={(patch) => {
            setActiveProject((prev) => (prev ? { ...prev, ...patch } : prev));
            setProjects((prev) =>
              prev.map((p) => (p.id === activeProject.id ? { ...p, ...patch } : p))
            );
          }}
          onSaveSettings={handleSaveSettings}
          onNotify={notify}
          onTakeSaved={refreshProjects}
        />
      ) : (
        <>
          <Sidebar
            activeSection={navSection}
            telemetry={telemetry}
            reaperMode={settings.reaperMode}
            reaperHost={settings.reaperHost}
            reaperPort={settings.reaperPort}
            inputTracks={settings.inputTracks}
            onNavigate={setNavSection}
            onQuickModeChange={(m) => void handleQuickModeChange(m)}
            onTestReaper={() => void handleTestReaper()}
          />

          <main className="min-w-0 flex-1">
            {navSection === 'projects' ? (
              <ProjectsPage
                projects={projects}
                loading={loadingProjects}
                onOpenProject={(id) => void handleOpenProject(id)}
                onNewProject={() => setNewModalOpen(true)}
                onOpenDemo={() => void handleOpenDemo()}
                onEditProject={(proj) => setEditingProject(proj)}
                onDeleteProject={(id) => void handleDeleteProject(id)}
              />
            ) : (
              <SettingsPage
                settings={settings}
                telemetry={telemetry}
                onSaveSettings={handleSaveSettings}
                onTestReaper={handleTestReaper}
                onNotify={notify}
              />
            )}
          </main>
        </>
      )}

      <NewProjectModal
        open={newModalOpen}
        onOpenChange={setNewModalOpen}
        onProjectCreated={(proj) => {
          void refreshProjects();
          setActiveProject(proj);
          notify(`Проект «${proj.title}» открыт в студии.`, 'success');
        }}
        onOpenDemo={() => void handleOpenDemo()}
      />

      <EditProjectModal
        project={editingProject}
        onClose={() => setEditingProject(null)}
        onSaved={(updated) => {
          setProjects((prev) => prev.map((p) => (p.id === updated.id ? { ...p, ...updated } : p)));
          setActiveProject((prev) => (prev && prev.id === updated.id ? { ...prev, ...updated } : prev));
        }}
        onNotify={notify}
      />

      {/* Global subtle toast stack */}
      {toasts.length > 0 && (
        <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex flex-col gap-2">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={cn(
                'cf-popover pointer-events-auto flex max-w-[380px] items-start gap-2.5 rounded-xl px-3.5 py-2.5 text-[12px] text-text-primary',
                t.tone === 'success'
                  ? 'border-ready/50'
                  : t.tone === 'warning'
                    ? 'border-warning/50'
                    : 'border-accent/40'
              )}
            >
              {t.tone === 'success' ? (
                <CheckCircle size={15} weight="fill" className="mt-0.5 shrink-0 text-ready" />
              ) : t.tone === 'warning' ? (
                <WarningCircle size={15} className="mt-0.5 shrink-0 text-warning" />
              ) : (
                <Info size={15} className="mt-0.5 shrink-0 text-accent" />
              )}
              <span className="flex-1 leading-snug">{t.text}</span>
              <button
                type="button"
                aria-label="Закрыть уведомление"
                onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
                className="cursor-pointer text-text-muted hover:text-text-primary"
              >
                <X size={13} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
