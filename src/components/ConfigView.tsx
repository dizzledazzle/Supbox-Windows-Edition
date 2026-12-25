import { Check, Copy, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { generateConfigYaml } from '../data/tracks';
import { HotkeyActionId, SupboxConfig } from '../types';

interface ConfigViewProps {
  config: SupboxConfig;
  onChange: (next: SupboxConfig) => void;
  onReset: () => void;
}

export function ConfigView({ config, onChange, onReset }: ConfigViewProps) {
  const [recordingId, setRecordingId] = useState<HotkeyActionId | null>(null);
  const [copiedYaml, setCopiedYaml] = useState(false);

  const yamlText = generateConfigYaml(config);

  useEffect(() => {
    if (!recordingId) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();

      if (e.key === 'Escape') {
        setRecordingId(null);
        return;
      }

      if (['Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) {
        return;
      }

      const parts: string[] = [];
      if (e.ctrlKey) parts.push('Ctrl');
      if (e.altKey) parts.push('Alt');
      if (e.shiftKey) parts.push('Shift');
      if (e.metaKey) parts.push('Win');

      // Require at least one modifier for a global Windows hotkey
      if (parts.length === 0) return;

      const normalizedKey =
        e.key.length === 1
          ? e.key.toUpperCase()
          : e.key === ' '
            ? 'Space'
            : e.key.startsWith('F') && e.key.length <= 3
              ? e.key.toUpperCase()
              : e.key;

      parts.push(normalizedKey);
      const combo = parts.join('+');

      onChange({
        ...config,
        hotkeys: config.hotkeys.map((hk) =>
          hk.id === recordingId ? { ...hk, combo, enabled: true } : hk
        ),
      });
      setRecordingId(null);
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [recordingId, config, onChange]);

  const conflicts = findHotkeyConflicts(config);

  const updateField = <K extends keyof SupboxConfig>(key: K, value: SupboxConfig[K]) => {
    onChange({ ...config, [key]: value });
  };

  const toggleHotkey = (id: HotkeyActionId) => {
    onChange({
      ...config,
      hotkeys: config.hotkeys.map((hk) =>
        hk.id === id ? { ...hk, enabled: !hk.enabled } : hk
      ),
    });
  };

  const copyYaml = async () => {
    try {
      await navigator.clipboard.writeText(yamlText);
      setCopiedYaml(true);
      window.setTimeout(() => setCopiedYaml(false), 1600);
    } catch {
      setCopiedYaml(false);
    }
  };

  return (
    <div className="space-y-10">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-2 max-w-2xl">
          <h1 className="text-3xl font-semibold tracking-tight text-[#F2F4F8]">
            Configuration and global hotkeys
          </h1>
          <p className="text-[15px] leading-relaxed text-[#9AA1AE]">
            Changes here update the live preview immediately and are bundled straight into
            <span className="font-mono text-[#E2E6EE]"> config/config.yaml</span> when you download
            the Windows project archive.
          </p>
        </div>

        <button
          onClick={onReset}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#E5E9F0] bg-[#1C1F26] hover:bg-[#252933] border border-white/10 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <RotateCcw className="w-4 h-4" />
          Reset defaults
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-10 items-start">
        {/* Left Form Sections */}
        <div className="xl:col-span-7 space-y-10">
          {/* Rekordbox Paths */}
          <section className="space-y-4">
            <div className="border-b border-white/8 pb-2.5">
              <h2 className="text-lg font-semibold text-[#F2F4F8]">Rekordbox paths</h2>
              <p className="text-xs text-[#9AA1AE]">
                Windows environment variables like %APPDATA% are expanded automatically at launch.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-4">
              <TextInput
                label="Database path (master.db)"
                value={config.rekordboxDbPath}
                onChange={(v) => updateField('rekordboxDbPath', v)}
                mono
              />
              <TextInput
                label="Options file (options.json)"
                value={config.optionsJsonPath}
                onChange={(v) => updateField('optionsJsonPath', v)}
                mono
              />
              <TextInput
                label="Rekordbox executable"
                value={config.rekordboxExePath}
                onChange={(v) => updateField('rekordboxExePath', v)}
                mono
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <TextInput
                  label="Output directory"
                  value={config.outputDir}
                  onChange={(v) => updateField('outputDir', v)}
                  mono
                />
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#C8CFD9]">
                    Poll interval (ms)
                  </span>
                  <input
                    type="number"
                    min={500}
                    max={10000}
                    step={250}
                    value={config.pollIntervalMs}
                    onChange={(e) =>
                      updateField('pollIntervalMs', Math.max(500, Number(e.target.value) || 1500))
                    }
                    className="w-full rounded-lg border border-white/10 bg-[#15171C] px-3 py-2 text-sm font-mono tabular-nums text-[#F2F4F8] focus:border-[#4CC2FF] focus:outline-none"
                  />
                </label>
              </div>
            </div>
          </section>

          {/* Window & Dark Mode */}
          <section className="space-y-4">
            <div className="border-b border-white/8 pb-2.5">
              <h2 className="text-lg font-semibold text-[#F2F4F8]">Appearance and tray behavior</h2>
              <p className="text-xs text-[#9AA1AE]">
                Controls Win32 uxtheme menus, DWM dark frames, and Windows startup integration.
              </p>
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-4 py-1">
                <div>
                  <p className="text-sm font-medium text-[#F2F4F8]">Flyout theme</p>
                  <p className="text-xs text-[#9AA1AE]">
                    Applies to the Windows tray flyout preview and config.yaml.
                  </p>
                </div>
                <div className="flex items-center gap-1 p-1 rounded-lg bg-[#15171C] border border-white/8">
                  {(['dark', 'system', 'light'] as const).map((themeOption) => (
                    <button
                      key={themeOption}
                      onClick={() => updateField('theme', themeOption)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap ${
                        config.theme === themeOption
                          ? 'bg-[#262B36] text-[#F2F4F8]'
                          : 'text-[#9AA1AE] hover:text-[#F2F4F8]'
                      }`}
                    >
                      {themeOption}
                    </button>
                  ))}
                </div>
              </div>

              <ToggleRow
                label="Windows 11 Mica backdrop"
                description="Applies DWMWA_SYSTEMBACKDROP_TYPE to the tray flyout."
                checked={config.micaBackdrop}
                onChange={(v) => updateField('micaBackdrop', v)}
              />
              <ToggleRow
                label="Launch at Windows sign-in"
                description="Registers Supbox in HKCU\Software\Microsoft\Windows\CurrentVersion\Run."
                checked={config.startWithWindows}
                onChange={(v) => updateField('startWithWindows', v)}
              />
              <ToggleRow
                label="Minimize to system tray"
                description="Keep monitoring in the background when the flyout loses focus."
                checked={config.minimizeToTray}
                onChange={(v) => updateField('minimizeToTray', v)}
              />
              <ToggleRow
                label="Balloon toast notifications"
                description="Show a native Shell_NotifyIconW notification on track changes."
                checked={config.showNotifications}
                onChange={(v) => updateField('showNotifications', v)}
              />
            </div>
          </section>

          {/* Global Hotkey Recorder */}
          <section className="space-y-4">
            <div className="border-b border-white/8 pb-2.5 flex items-end justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold text-[#F2F4F8]">Global hotkeys</h2>
                <p className="text-xs text-[#9AA1AE]">
                  Click a shortcut button, then press a modifier combination (for example Ctrl+Shift+F9).
                </p>
              </div>
              {conflicts.size > 0 && (
                <span className="text-xs font-medium text-[#F59E0B] whitespace-nowrap">
                  Duplicate shortcut detected
                </span>
              )}
            </div>

            <div className="divide-y divide-white/8">
              {config.hotkeys.map((hk) => {
                const isRecording = recordingId === hk.id;
                const hasConflict = conflicts.has(hk.combo.toLowerCase());
                return (
                  <div
                    key={hk.id}
                    className="flex flex-wrap items-center justify-between gap-4 py-3.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-[#F2F4F8]">{hk.label}</span>
                        {hasConflict && (
                          <span className="text-xs text-[#F59E0B]">Conflict</span>
                        )}
                      </div>
                      <p className="text-xs text-[#9AA1AE]">{hk.description}</p>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <button
                        onClick={() => setRecordingId(isRecording ? null : hk.id)}
                        className={`font-mono tabular-nums text-xs px-3 py-1.5 rounded-md border transition-colors whitespace-nowrap min-w-[116px] text-center ${
                          isRecording
                            ? 'border-[#4CC2FF] bg-[#4CC2FF]/15 text-[#4CC2FF]'
                            : hasConflict
                              ? 'border-[#F59E0B]/60 bg-[#F59E0B]/10 text-[#F59E0B]'
                              : 'border-white/12 bg-[#15171C] text-[#E5E9F0] hover:border-white/25'
                        }`}
                      >
                        {isRecording ? 'Press keys…' : hk.combo}
                      </button>

                      <button
                        onClick={() => toggleHotkey(hk.id)}
                        aria-label={`Toggle ${hk.label}`}
                        className={`text-xs font-medium px-2.5 py-1.5 rounded-md border transition-colors whitespace-nowrap ${
                          hk.enabled
                            ? 'border-white/12 text-[#E5E9F0] hover:bg-white/6'
                            : 'border-white/8 text-[#9AA1AE] hover:text-[#F2F4F8]'
                        }`}
                      >
                        {hk.enabled ? 'On' : 'Off'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Output Formats */}
          <section className="space-y-4">
            <div className="border-b border-white/8 pb-2.5">
              <h2 className="text-lg font-semibold text-[#F2F4F8]">Output formats</h2>
              <p className="text-xs text-[#9AA1AE]">
                Supports {'{{artist}}'}, {'{{title}}'}, {'{{album}}'}, {'{{bpm}}'}, and {'{{key}}'}.
              </p>
            </div>

            <div className="space-y-4">
              <ToggleRow
                label="OBS Studio files"
                description={`Writes ${config.obsArtistFile}, ${config.obsTrackFile}, and ${config.obsArtworkFile}.`}
                checked={config.obsEnabled}
                onChange={(v) => updateField('obsEnabled', v)}
              />
              <ToggleRow
                label="Stream metadata file"
                description="Drop-in replacement for Audio Hijack Shoutcast/Icecast text output on Windows."
                checked={config.streamEnabled}
                onChange={(v) => updateField('streamEnabled', v)}
              />
              <TextInput
                label="Stream metadata template"
                value={config.streamFormat}
                onChange={(v) => updateField('streamFormat', v)}
                mono
              />
              <ToggleRow
                label="JSON export"
                description={`Continuously updates ${config.jsonFile} for web overlays or Last.fm scrobblers.`}
                checked={config.jsonEnabled}
                onChange={(v) => updateField('jsonEnabled', v)}
              />
              <ToggleRow
                label="Auto-copy to clipboard on track change"
                description="Optional; you can always copy manually with the copy hotkey."
                checked={config.clipboardEnabled}
                onChange={(v) => updateField('clipboardEnabled', v)}
              />
              <TextInput
                label="Clipboard template"
                value={config.clipboardFormat}
                onChange={(v) => updateField('clipboardFormat', v)}
                mono
              />
            </div>
          </section>
        </div>

        {/* Sticky YAML Preview */}
        <aside className="xl:col-span-5 xl:sticky xl:top-24 rounded-xl border border-white/10 bg-[#121419] flex flex-col">
          <div className="flex items-center justify-between gap-4 border-b border-white/8 px-5 py-3.5">
            <div className="min-w-0">
              <p className="text-sm font-mono text-[#F2F4F8] truncate">config/config.yaml</p>
              <p className="text-xs text-[#9AA1AE]">Synced with ZIP download</p>
            </div>
            <button
              onClick={copyYaml}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-white/10 bg-[#1A1D24] hover:bg-[#232730] text-[#E5E9F0] whitespace-nowrap shrink-0"
            >
              {copiedYaml ? <Check className="w-3.5 h-3.5 text-[#4ADE80]" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedYaml ? 'Copied' : 'Copy YAML'}
            </button>
          </div>
          <pre className="p-5 text-xs leading-relaxed font-mono text-[#C9D4E3] overflow-x-auto max-h-[680px]">
            {yamlText}
          </pre>
        </aside>
      </div>
    </div>
  );
}

function TextInput({
  label,
  value,
  onChange,
  mono,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  mono?: boolean;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs font-medium text-[#C8CFD9]">{label}</span>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`w-full rounded-lg border border-white/10 bg-[#15171C] px-3 py-2 text-sm text-[#F2F4F8] focus:border-[#4CC2FF] focus:outline-none ${
          mono ? 'font-mono text-[13px]' : ''
        }`}
      />
    </label>
  );
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-1.5">
      <div className="min-w-0">
        <p className="text-sm font-medium text-[#F2F4F8]">{label}</p>
        <p className="text-xs text-[#9AA1AE]">{description}</p>
      </div>
      <button
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${
          checked
            ? 'bg-[#4CC2FF] border-[#4CC2FF]'
            : 'bg-[#1C1F26] border-white/16'
        }`}
      >
        <span
          className={`inline-block h-4 w-4 rounded-full transition-transform ${
            checked ? 'translate-x-6 bg-[#0E0F12]' : 'translate-x-1 bg-[#9AA1AE]'
          }`}
        />
      </button>
    </div>
  );
}

function findHotkeyConflicts(config: SupboxConfig): Set<string> {
  const seen = new Set<string>();
  const dupes = new Set<string>();
  for (const hk of config.hotkeys) {
    if (!hk.enabled) continue;
    const key = hk.combo.trim().toLowerCase();
    if (!key) continue;
    if (seen.has(key)) dupes.add(key);
    seen.add(key);
  }
  return dupes;
}
