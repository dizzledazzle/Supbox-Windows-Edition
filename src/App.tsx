import JSZip from 'jszip';
import { Download } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ConfigView } from './components/ConfigView';
import { OutputsView } from './components/OutputsView';
import { SourceBrowser } from './components/SourceBrowser';
import { TrayPreview } from './components/TrayPreview';
import { DEFAULT_CONFIG, SAMPLE_TRACKS, formatTemplate } from './data/tracks';
import { getWindowsProjectFiles } from './data/windowsProject';
import { HotkeyActionId, SupboxConfig, Track, TrayToast, ViewTab } from './types';

const STORAGE_KEY = 'supbox-windows-config-v1';

const NAV_ITEMS: { id: ViewTab; label: string }[] = [
  { id: 'preview', label: 'Tray Preview' },
  { id: 'outputs', label: 'Outputs' },
  { id: 'config', label: 'Config' },
  { id: 'source', label: 'Windows Source' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<ViewTab>('preview');
  const [config, setConfig] = useState<SupboxConfig>(() => loadSavedConfig());
  const [trackIndex, setTrackIndex] = useState(0);
  const [obsTrackIndex, setObsTrackIndex] = useState(0);
  const [monitoring, setMonitoring] = useState(true);
  const [obsFrozen, setObsFrozen] = useState(false);
  const [flyoutOpen, setFlyoutOpen] = useState(true);
  const [toasts, setToasts] = useState<TrayToast[]>([]);
  const [lastTriggeredHotkey, setLastTriggeredHotkey] = useState<string | null>(null);
  const [downloadingZip, setDownloadingZip] = useState(false);
  const toastSeq = useRef(1);

  const currentTrack = SAMPLE_TRACKS[trackIndex];
  const obsTrack = SAMPLE_TRACKS[obsTrackIndex];
  const projectFiles = useMemo(() => getWindowsProjectFiles(config), [config]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    } catch {
      // Ignore storage quota errors in restricted iframe environments.
    }
  }, [config]);

  const pushToast = useCallback(
    (title: string, body: string, kind: TrayToast['kind'] = 'info') => {
      const id = toastSeq.current++;
      const timestamp = new Date().toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
      });
      setToasts((prev) => [...prev.slice(-3), { id, title, body, kind, timestamp }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 4200);
    },
    []
  );

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const selectTrack = useCallback(
    (track: Track) => {
      const idx = SAMPLE_TRACKS.findIndex((t) => t.id === track.id);
      if (idx < 0) return;
      setTrackIndex(idx);
      if (!obsFrozen) {
        setObsTrackIndex(idx);
      }
      pushToast(
        track.artist,
        obsFrozen ? `${track.title} (OBS output frozen)` : track.title,
        'active'
      );
    },
    [obsFrozen, pushToast]
  );

  const nextTrack = useCallback(() => {
    const nextIdx = (trackIndex + 1) % SAMPLE_TRACKS.length;
    selectTrack(SAMPLE_TRACKS[nextIdx]);
  }, [trackIndex, selectTrack]);

  const toggleFlyout = useCallback(() => {
    setFlyoutOpen((prev) => !prev);
  }, []);

  const toggleMonitoring = useCallback(() => {
    setMonitoring((prev) => {
      const next = !prev;
      pushToast(
        'Supbox',
        next ? 'Rekordbox monitoring resumed.' : 'Rekordbox monitoring paused.',
        next ? 'active' : 'paused'
      );
      return next;
    });
  }, [pushToast]);

  const toggleObsFreeze = useCallback(() => {
    setObsFrozen((prev) => {
      const next = !prev;
      if (!next) {
        setObsTrackIndex(trackIndex);
        pushToast('Supbox', 'OBS output unfrozen and synced.', 'active');
      } else {
        pushToast(
          'Supbox',
          `OBS output frozen on ${SAMPLE_TRACKS[obsTrackIndex].title}.`,
          'paused'
        );
      }
      return next;
    });
  }, [obsTrackIndex, trackIndex, pushToast]);

  const forceRefresh = useCallback(() => {
    if (!obsFrozen) {
      setObsTrackIndex(trackIndex);
    }
    pushToast(
      'Track refreshed',
      `${currentTrack.artist} — ${currentTrack.title}`,
      'info'
    );
  }, [currentTrack, obsFrozen, trackIndex, pushToast]);

  const copyTrack = useCallback(async () => {
    const formatted = formatTemplate(config.clipboardFormat, currentTrack);
    try {
      await navigator.clipboard.writeText(formatted);
    } catch {
      // Clipboard API may be blocked in some browsers; still show tray confirmation.
    }
    pushToast('Copied to clipboard', formatted, 'info');
  }, [config.clipboardFormat, currentTrack, pushToast]);

  const triggerHotkeyAction = useCallback(
    (id: HotkeyActionId, comboLabel?: string) => {
      if (comboLabel) {
        setLastTriggeredHotkey(comboLabel);
        window.setTimeout(() => setLastTriggeredHotkey(null), 2400);
      }
      switch (id) {
        case 'toggleFlyout':
          toggleFlyout();
          break;
        case 'toggleMonitoring':
          toggleMonitoring();
          break;
        case 'forceRefresh':
          forceRefresh();
          break;
        case 'copyTrack':
          void copyTrack();
          break;
        case 'toggleObsFreeze':
          toggleObsFreeze();
          break;
      }
    },
    [copyTrack, forceRefresh, toggleFlyout, toggleMonitoring, toggleObsFreeze]
  );

  // Listen for live keyboard shortcuts matching the user's configured Windows hotkeys.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (!e.ctrlKey && !e.altKey && !e.metaKey) return;

      const pressed = eventToCombo(e);
      if (!pressed) return;

      const match = config.hotkeys.find(
        (hk) => hk.enabled && hk.combo.toLowerCase() === pressed.toLowerCase()
      );
      if (match) {
        e.preventDefault();
        triggerHotkeyAction(match.id, match.combo);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [config.hotkeys, triggerHotkeyAction]);

  const handleDownloadZip = useCallback(async () => {
    setDownloadingZip(true);
    try {
      const zip = new JSZip();
      const folder = zip.folder('supbox-windows');
      if (folder) {
        for (const file of projectFiles) {
          folder.file(file.path, file.content);
        }
      }
      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'supbox-windows.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      pushToast('Archive downloaded', 'supbox-windows.zip is ready to build.', 'active');
    } catch {
      pushToast('Download failed', 'Could not package the project archive.', 'paused');
    } finally {
      setDownloadingZip(false);
    }
  }, [projectFiles, pushToast]);

  const handleResetConfig = useCallback(() => {
    setConfig(DEFAULT_CONFIG);
    pushToast('Config reset', 'Restored default Windows paths and hotkeys.', 'info');
  }, [pushToast]);

  return (
    <div className="min-h-screen flex flex-col bg-[#0E0F12] text-[#F2F4F8]">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-50 border-b border-white/8 bg-[#0E0F12]/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1280px] items-center justify-between gap-8 px-6">
          {/* Zone 1: Brand wordmark only */}
          <button
            onClick={() => setActiveTab('preview')}
            className="text-lg font-bold tracking-tight text-[#F2F4F8] whitespace-nowrap shrink-0 font-[var(--font-display)]"
          >
            Supbox
          </button>

          {/* Zone 2: Single-line navigation links */}
          <nav
            aria-label="Primary navigation"
            className="flex items-center gap-6 overflow-x-auto no-scrollbar"
          >
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`relative py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active ? 'text-[#F2F4F8]' : 'text-[#9AA1AE] hover:text-[#F2F4F8]'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute inset-x-0 -bottom-[17px] h-[2px] bg-[#4CC2FF]" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single primary action */}
          <button
            onClick={() => void handleDownloadZip()}
            disabled={downloadingZip}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#0E0F12] bg-[#4CC2FF] hover:bg-[#6ECEFF] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            {downloadingZip ? 'Zipping…' : 'Download ZIP'}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-[1280px] flex-1 px-6 py-10">
        {activeTab === 'preview' && (
          <TrayPreview
            tracks={SAMPLE_TRACKS}
            currentTrack={currentTrack}
            config={config}
            monitoring={monitoring}
            obsFrozen={obsFrozen}
            flyoutOpen={flyoutOpen}
            toasts={toasts}
            lastTriggeredHotkey={lastTriggeredHotkey}
            onSelectTrack={selectTrack}
            onNextTrack={nextTrack}
            onToggleFlyout={toggleFlyout}
            onToggleMonitoring={toggleMonitoring}
            onToggleObsFreeze={toggleObsFreeze}
            onForceRefresh={forceRefresh}
            onCopyTrack={() => void copyTrack()}
            onTriggerHotkeyAction={triggerHotkeyAction}
            onOpenTab={(tab) => setActiveTab(tab)}
            onDismissToast={dismissToast}
          />
        )}

        {activeTab === 'outputs' && (
          <OutputsView
            currentTrack={currentTrack}
            obsTrack={obsTrack}
            config={config}
            obsFrozen={obsFrozen}
            onNextTrack={nextTrack}
            onToggleObsFreeze={toggleObsFreeze}
          />
        )}

        {activeTab === 'config' && (
          <ConfigView
            config={config}
            onChange={setConfig}
            onReset={handleResetConfig}
          />
        )}

        {activeTab === 'source' && (
          <SourceBrowser
            files={projectFiles}
            onDownloadZip={() => void handleDownloadZip()}
            downloadingZip={downloadingZip}
          />
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-white/8 mt-8">
        <div className="mx-auto flex max-w-[1280px] flex-col sm:flex-row items-start sm:items-center justify-between gap-2 px-6 py-6 text-xs text-[#9AA1AE]">
          <span>
            Windows native tray port inspired by{' '}
            <a
              href="https://github.com/gabek/supbox"
              target="_blank"
              rel="noreferrer"
              className="text-[#E2E6EE] hover:text-[#4CC2FF] underline underline-offset-4"
            >
              gabek/supbox
            </a>{' '}
            (MIT License).
          </span>
          <span>Requires Windows 10/11, Go 1.22+, and MinGW-w64 to compile locally.</span>
        </div>
      </footer>
    </div>
  );
}

function loadSavedConfig(): SupboxConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_CONFIG;
    const parsed = JSON.parse(raw) as Partial<SupboxConfig>;
    return {
      ...DEFAULT_CONFIG,
      ...parsed,
      hotkeys:
        Array.isArray(parsed.hotkeys) && parsed.hotkeys.length > 0
          ? parsed.hotkeys
          : DEFAULT_CONFIG.hotkeys,
    };
  } catch {
    return DEFAULT_CONFIG;
  }
}

function eventToCombo(e: KeyboardEvent): string | null {
  if (['Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) {
    return null;
  }
  const parts: string[] = [];
  if (e.ctrlKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  if (e.metaKey) parts.push('Win');

  const key =
    e.key.length === 1
      ? e.key.toUpperCase()
      : e.key === ' '
        ? 'Space'
        : e.key.startsWith('F') && e.key.length <= 3
          ? e.key.toUpperCase()
          : e.key;
  parts.push(key);
  return parts.join('+');
}
