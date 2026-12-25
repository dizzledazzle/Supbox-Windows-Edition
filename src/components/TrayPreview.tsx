import {
  Copy,
  Disc3,
  FolderOpen,
  Pause,
  Play,
  RefreshCw,
  Snowflake,
  SkipForward,
  Wifi,
  Volume2,
  ChevronUp,
  MoreHorizontal,
  Settings,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { DESKTOP_WALLPAPER_URL, formatDuration } from '../data/tracks';
import { HotkeyActionId, SupboxConfig, Track, TrayToast } from '../types';

interface TrayPreviewProps {
  tracks: Track[];
  currentTrack: Track;
  config: SupboxConfig;
  monitoring: boolean;
  obsFrozen: boolean;
  flyoutOpen: boolean;
  toasts: TrayToast[];
  lastTriggeredHotkey: string | null;
  onSelectTrack: (track: Track) => void;
  onNextTrack: () => void;
  onToggleFlyout: () => void;
  onToggleMonitoring: () => void;
  onToggleObsFreeze: () => void;
  onForceRefresh: () => void;
  onCopyTrack: () => void;
  onTriggerHotkeyAction: (id: HotkeyActionId, via?: string) => void;
  onOpenTab: (tab: 'outputs' | 'config' | 'source') => void;
  onDismissToast: (id: number) => void;
}

export function TrayPreview({
  tracks,
  currentTrack,
  config,
  monitoring,
  obsFrozen,
  flyoutOpen,
  toasts,
  lastTriggeredHotkey,
  onSelectTrack,
  onNextTrack,
  onToggleFlyout,
  onToggleMonitoring,
  onToggleObsFreeze,
  onForceRefresh,
  onCopyTrack,
  onTriggerHotkeyAction,
  onOpenTab,
  onDismissToast,
}: TrayPreviewProps) {
  const [contextMenuOpen, setContextMenuOpen] = useState(false);
  const [trayOverflowOpen, setTrayOverflowOpen] = useState(false);
  const [clock, setClock] = useState(() => formatClock(new Date()));

  useEffect(() => {
    const timer = window.setInterval(() => {
      setClock(formatClock(new Date()));
    }, 15000);
    return () => window.clearInterval(timer);
  }, []);

  const isLightPreview = config.theme === 'light';
  const surfaceClass = isLightPreview
    ? config.micaBackdrop
      ? 'bg-white/88 backdrop-blur-xl text-[#14171D] border-black/10'
      : 'bg-[#F3F4F6] text-[#14171D] border-black/12'
    : config.micaBackdrop
      ? 'bg-[#171A21]/90 backdrop-blur-xl text-[#F2F4F8] border-white/10'
      : 'bg-[#171A21] text-[#F2F4F8] border-white/12';

  const mutedTextClass = isLightPreview ? 'text-[#525A68]' : 'text-[#9AA1AE]';
  const dividerClass = isLightPreview ? 'border-black/10' : 'border-white/8';
  const subtleBtnClass = isLightPreview
    ? 'bg-black/5 hover:bg-black/10 text-[#14171D]'
    : 'bg-white/6 hover:bg-white/12 text-[#F2F4F8]';

  const statusLabel = !monitoring
    ? 'Watcher paused'
    : obsFrozen
      ? 'OBS output frozen'
      : 'Monitoring Rekordbox';

  const statusColorClass = !monitoring
    ? isLightPreview
      ? 'text-[#B45309]'
      : 'text-[#F59E0B]'
    : obsFrozen
      ? isLightPreview
        ? 'text-[#0369A1]'
        : 'text-[#4CC2FF]'
      : isLightPreview
        ? 'text-[#15803D]'
        : 'text-[#4ADE80]';

  const hotkeyById = (id: HotkeyActionId) =>
    config.hotkeys.find((h) => h.id === id);

  return (
    <div className="space-y-10">
      {/* Intro heading + concise action row */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-2 max-w-2xl">
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-[#F2F4F8]">
            Windows system tray edition of Supbox
          </h1>
          <p className="text-[15px] leading-relaxed text-[#9AA1AE]">
            Native Win32 Go port of <span className="font-mono text-[#E2E6EE]">gabek/supbox</span> for
            Pioneer Rekordbox v6/v7 with global hotkeys, dark-mode menus, and atomic OBS, stream,
            and JSON outputs. Click the tray icon or press a hotkey below to test it live.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            onClick={onNextTrack}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#F2F4F8] bg-[#1C1F26] hover:bg-[#252933] border border-white/10 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <SkipForward className="w-4 h-4 text-[#4CC2FF]" />
            Simulate next track
          </button>
          <button
            onClick={() => onOpenTab('source')}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#0E0F12] bg-[#4CC2FF] hover:bg-[#6ECEFF] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Inspect Go source
          </button>
        </div>
      </div>

      {/* Interactive Windows 11 Dark Desktop Stage */}
      <section
        aria-label="Interactive Windows 11 desktop and system tray preview"
        className="relative overflow-hidden rounded-xl border border-white/10 bg-[#0B0D12] select-none"
        onClick={() => {
          if (contextMenuOpen) setContextMenuOpen(false);
          if (trayOverflowOpen) setTrayOverflowOpen(false);
        }}
      >
        <div className="relative h-[470px] sm:h-[520px] w-full overflow-hidden">
          {/* Desktop wallpaper */}
          <img
            src={DESKTOP_WALLPAPER_URL}
            alt="Dark Windows 11 inspired abstract desktop backdrop"
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full object-cover opacity-80"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#0E0F12]/40 via-transparent to-[#0B0D12]/80" />

          {/* Subtle top-left active deck readout on the desktop canvas */}
          <div className="relative z-10 flex items-start justify-between p-5 sm:p-6">
            <div className="max-w-xs space-y-1 text-xs text-[#C8CFD9]">
              <p className="font-mono text-[#F2F4F8] tabular-nums">
                {config.outputDir}
              </p>
              <p className="text-[#9AA1AE]">
                {currentTrack.deck} · {currentTrack.bpm.toFixed(1)} BPM · {currentTrack.key}
              </p>
            </div>

            {lastTriggeredHotkey && (
              <div className="rounded-lg border border-white/12 bg-[#14171D]/90 backdrop-blur-md px-3 py-1.5 text-xs text-[#E5E9F0] font-mono tabular-nums">
                WM_HOTKEY · {lastTriggeredHotkey}
              </div>
            )}
          </div>

          {/* Native-style Toast Notifications */}
          {config.showNotifications && toasts.length > 0 && (
            <div
              className="absolute right-4 top-16 z-30 flex flex-col gap-2 w-[300px] max-w-[calc(100%-2rem)]"
              onClick={(e) => e.stopPropagation()}
            >
              {toasts.slice(-2).map((toast) => (
                <div
                  key={toast.id}
                  className={`rounded-lg border p-3.5 shadow-xl transition-all ${surfaceClass}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-[11px] font-medium tracking-wide opacity-75">
                        Supbox · {toast.timestamp}
                      </p>
                      <p className="text-sm font-semibold truncate">{toast.title}</p>
                      <p className={`text-xs truncate ${mutedTextClass}`}>{toast.body}</p>
                    </div>
                    <button
                      onClick={() => onDismissToast(toast.id)}
                      aria-label="Dismiss notification"
                      className="p-1 rounded hover:bg-white/10 opacity-70 hover:opacity-100 shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Windows 11 System Tray Overflow Popover */}
          {trayOverflowOpen && (
            <div
              className={`absolute bottom-14 right-20 z-40 w-44 rounded-lg border p-2.5 shadow-2xl ${surfaceClass}`}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="grid grid-cols-3 gap-1">
                <button
                  onClick={() => {
                    setTrayOverflowOpen(false);
                    onToggleFlyout();
                  }}
                  title="Supbox for Windows"
                  className={`flex flex-col items-center justify-center h-11 rounded-md transition-colors ${subtleBtnClass}`}
                >
                  <Disc3 className="w-4 h-4 text-[#4CC2FF]" />
                </button>
                <div
                  title="OBS Studio (simulated)"
                  className={`flex items-center justify-center h-11 rounded-md opacity-60 ${mutedTextClass}`}
                >
                  <span className="text-[10px] font-mono">OBS</span>
                </div>
                <div
                  title="Rekordbox Agent (simulated)"
                  className={`flex items-center justify-center h-11 rounded-md opacity-60 ${mutedTextClass}`}
                >
                  <span className="text-[10px] font-mono">RB</span>
                </div>
              </div>
            </div>
          )}

          {/* Dark Mode Win32 Context Menu */}
          {contextMenuOpen && (
            <div
              role="menu"
              aria-label="Supbox system tray context menu"
              className={`absolute bottom-14 right-4 z-40 w-72 rounded-lg border py-1.5 shadow-2xl text-[13px] ${surfaceClass}`}
              onClick={(e) => e.stopPropagation()}
            >
              <MenuItem
                label="Open Now Playing Flyout"
                accel={hotkeyById('toggleFlyout')?.combo}
                isLight={isLightPreview}
                onClick={() => {
                  setContextMenuOpen(false);
                  onToggleFlyout();
                }}
              />
              <div className={`my-1 border-t ${dividerClass}`} />
              <MenuItem
                label={monitoring ? '✓ Monitor Rekordbox' : 'Monitor Rekordbox'}
                accel={hotkeyById('toggleMonitoring')?.combo}
                isLight={isLightPreview}
                onClick={() => {
                  setContextMenuOpen(false);
                  onToggleMonitoring();
                }}
              />
              <MenuItem
                label={obsFrozen ? '✓ Freeze OBS Output' : 'Freeze OBS Output'}
                accel={hotkeyById('toggleObsFreeze')?.combo}
                isLight={isLightPreview}
                onClick={() => {
                  setContextMenuOpen(false);
                  onToggleObsFreeze();
                }}
              />
              <MenuItem
                label="Refresh Now"
                accel={hotkeyById('forceRefresh')?.combo}
                isLight={isLightPreview}
                onClick={() => {
                  setContextMenuOpen(false);
                  onForceRefresh();
                }}
              />
              <MenuItem
                label="Copy Track"
                accel={hotkeyById('copyTrack')?.combo}
                isLight={isLightPreview}
                onClick={() => {
                  setContextMenuOpen(false);
                  onCopyTrack();
                }}
              />
              <div className={`my-1 border-t ${dividerClass}`} />
              <MenuItem
                label="Inspect Output Files"
                isLight={isLightPreview}
                onClick={() => {
                  setContextMenuOpen(false);
                  onOpenTab('outputs');
                }}
              />
              <MenuItem
                label="Edit config.yaml"
                isLight={isLightPreview}
                onClick={() => {
                  setContextMenuOpen(false);
                  onOpenTab('config');
                }}
              />
              <div className={`my-1 border-t ${dividerClass}`} />
              <MenuItem
                label="Minimize to Tray"
                isLight={isLightPreview}
                onClick={() => {
                  setContextMenuOpen(false);
                  if (flyoutOpen) onToggleFlyout();
                }}
              />
            </div>
          )}

          {/* Floating Dark Mode Now Playing Flyout anchored above the system tray */}
          {flyoutOpen && (
            <div
              role="dialog"
              aria-label="Supbox Now Playing tray flyout"
              className={`absolute bottom-16 right-4 z-20 w-[356px] max-w-[calc(100%-2rem)] rounded-xl border shadow-2xl transition-all duration-200 ${surfaceClass}`}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="p-4 space-y-4">
                {/* Header row */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Disc3 className="w-4 h-4 text-[#4CC2FF] shrink-0" />
                    <span className="text-xs font-semibold tracking-tight truncate">
                      Supbox
                    </span>
                    <span className={mutedTextClass} aria-hidden="true">·</span>
                    <span className={`text-xs font-medium truncate ${statusColorClass}`}>
                      {statusLabel}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={() => setContextMenuOpen((prev) => !prev)}
                      title="Tray menu"
                      aria-label="Open tray menu"
                      className={`p-1.5 rounded-md transition-colors ${subtleBtnClass}`}
                    >
                      <MoreHorizontal className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => onOpenTab('config')}
                      title="Settings"
                      aria-label="Open config settings"
                      className={`p-1.5 rounded-md transition-colors ${subtleBtnClass}`}
                    >
                      <Settings className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Now Playing Track Block */}
                <div className="flex items-center gap-3.5">
                  <div className="relative h-[72px] w-[72px] rounded-lg overflow-hidden shrink-0 border border-white/10 bg-[#0E0F12]">
                    <img
                      src={currentTrack.artworkUrl}
                      alt={`${currentTrack.title} cover artwork`}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <h2 className="text-[16px] font-semibold leading-tight truncate">
                      {currentTrack.title}
                    </h2>
                    <p className={`text-[13px] truncate ${mutedTextClass}`}>
                      {currentTrack.artist}
                    </p>
                    <div className={`flex items-center gap-2 text-xs font-mono tabular-nums ${mutedTextClass}`}>
                      <span>{currentTrack.bpm.toFixed(1)} BPM</span>
                      <span aria-hidden="true">·</span>
                      <span>{currentTrack.key}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatDuration(currentTrack.durationSec)}</span>
                    </div>
                  </div>
                </div>

                {/* Action strip */}
                <div className={`grid grid-cols-4 gap-1.5 pt-3 border-t ${dividerClass}`}>
                  <FlyoutActionButton
                    label={monitoring ? 'Pause' : 'Resume'}
                    icon={monitoring ? Pause : Play}
                    active={!monitoring}
                    isLight={isLightPreview}
                    onClick={onToggleMonitoring}
                  />
                  <FlyoutActionButton
                    label={obsFrozen ? 'Unfreeze' : 'Freeze OBS'}
                    icon={Snowflake}
                    active={obsFrozen}
                    isLight={isLightPreview}
                    onClick={onToggleObsFreeze}
                  />
                  <FlyoutActionButton
                    label="Refresh"
                    icon={RefreshCw}
                    isLight={isLightPreview}
                    onClick={onForceRefresh}
                  />
                  <FlyoutActionButton
                    label="Copy"
                    icon={Copy}
                    isLight={isLightPreview}
                    onClick={onCopyTrack}
                  />
                </div>
              </div>

              {/* Quiet bottom output summary */}
              <div className={`flex items-center justify-between px-4 py-2.5 text-[11px] font-mono tabular-nums border-t ${dividerClass} ${mutedTextClass}`}>
                <span className="truncate">
                  {config.obsEnabled ? 'OBS' : ''}{config.obsEnabled && config.streamEnabled ? ' · ' : ''}
                  {config.streamEnabled ? 'Stream' : ''}{(config.obsEnabled || config.streamEnabled) && config.jsonEnabled ? ' · ' : ''}
                  {config.jsonEnabled ? 'JSON' : ''}
                </span>
                <button
                  onClick={() => onOpenTab('outputs')}
                  className="inline-flex items-center gap-1 hover:text-[#4CC2FF] transition-colors shrink-0 whitespace-nowrap"
                >
                  <FolderOpen className="w-3 h-3" />
                  Outputs
                </button>
              </div>
            </div>
          )}

          {/* Windows 11 Dark Taskbar */}
          <div
            className="absolute inset-x-0 bottom-0 z-30 flex h-12 items-center justify-between border-t border-white/10 bg-[#121419]/92 backdrop-blur-xl px-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="hidden sm:flex items-center gap-2 text-[11px] text-[#9AA1AE] min-w-[140px]">
              <span className="font-mono tabular-nums">Win32 · x64</span>
            </div>

            {/* Centered Taskbar Icons */}
            <div className="flex items-center gap-1.5 mx-auto">
              <div
                aria-hidden="true"
                className="flex h-9 w-9 items-center justify-center rounded-md hover:bg-white/8 transition-colors"
              >
                <div className="grid grid-cols-2 gap-[2px]">
                  <span className="h-[6px] w-[6px] bg-[#4CC2FF]" />
                  <span className="h-[6px] w-[6px] bg-[#4CC2FF]" />
                  <span className="h-[6px] w-[6px] bg-[#4CC2FF]" />
                  <span className="h-[6px] w-[6px] bg-[#4CC2FF]" />
                </div>
              </div>
              <div
                title="Rekordbox v6/v7"
                className="flex h-9 px-2.5 items-center justify-center rounded-md text-[11px] font-mono text-[#B7BFC9] hover:bg-white/8"
              >
                RB
              </div>
              <div
                title="OBS Studio"
                className="flex h-9 px-2.5 items-center justify-center rounded-md text-[11px] font-mono text-[#B7BFC9] hover:bg-white/8"
              >
                OBS
              </div>
            </div>

            {/* Right System Tray Area */}
            <div className="flex items-center gap-1 min-w-[140px] justify-end">
              <button
                onClick={() => {
                  setTrayOverflowOpen((prev) => !prev);
                  setContextMenuOpen(false);
                }}
                aria-label="Show hidden tray icons"
                className="flex h-8 w-7 items-center justify-center rounded hover:bg-white/10 text-[#C8CFD9]"
              >
                <ChevronUp className="w-3.5 h-3.5" />
              </button>

              <button
                onClick={() => {
                  onToggleFlyout();
                  setContextMenuOpen(false);
                  setTrayOverflowOpen(false);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setContextMenuOpen((prev) => !prev);
                  setTrayOverflowOpen(false);
                }}
                title="Supbox (left-click: flyout, right-click: menu)"
                aria-label="Toggle Supbox system tray flyout"
                className={`flex h-8 w-8 items-center justify-center rounded transition-colors ${
                  flyoutOpen ? 'bg-white/14' : 'hover:bg-white/10'
                }`}
              >
                <Disc3
                  className={`w-4 h-4 ${
                    !monitoring
                      ? 'text-[#F59E0B]'
                      : obsFrozen
                        ? 'text-[#93C5FD]'
                        : 'text-[#4CC2FF]'
                  }`}
                />
              </button>

              <div className="hidden sm:flex items-center gap-1.5 px-1.5 text-[#C8CFD9]">
                <Wifi className="w-3.5 h-3.5" />
                <Volume2 className="w-3.5 h-3.5" />
              </div>

              <div className="pl-1.5 pr-1 text-right leading-tight font-mono tabular-nums text-[11px] text-[#E5E9F0]">
                <div>{clock}</div>
                <div className="text-[10px] text-[#9AA1AE]">12/24/2026</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Two-column operational workspace below the desktop preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 pt-2">
        {/* Global Hotkeys Table */}
        <section className="lg:col-span-7 space-y-4">
          <div className="flex items-end justify-between border-b border-white/8 pb-3">
            <div>
              <h2 className="text-lg font-semibold text-[#F2F4F8]">Global hotkeys</h2>
              <p className="text-xs text-[#9AA1AE]">
                Registered via Win32 RegisterHotKey. Press any combo on your keyboard or click to trigger.
              </p>
            </div>
            <button
              onClick={() => onOpenTab('config')}
              className="text-xs font-medium text-[#4CC2FF] hover:underline whitespace-nowrap shrink-0"
            >
              Rebind keys
            </button>
          </div>

          <div className="divide-y divide-white/8">
            {config.hotkeys.map((hk) => (
              <div
                key={hk.id}
                className="flex items-center justify-between gap-4 py-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-[#F2F4F8]">
                      {hk.label}
                    </span>
                    {!hk.enabled && (
                      <span className="text-xs text-[#9AA1AE]">Disabled</span>
                    )}
                  </div>
                  <p className="text-xs text-[#9AA1AE] truncate">{hk.description}</p>
                </div>

                <button
                  onClick={() => onTriggerHotkeyAction(hk.id, hk.combo)}
                  disabled={!hk.enabled}
                  className="font-mono tabular-nums text-xs px-3 py-1.5 rounded-md border border-white/12 bg-[#15171C] hover:border-[#4CC2FF]/60 hover:text-[#4CC2FF] text-[#E5E9F0] disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
                >
                  {hk.combo}
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* Simulated Rekordbox Track History */}
        <section className="lg:col-span-5 space-y-4">
          <div className="flex items-end justify-between border-b border-white/8 pb-3">
            <div>
              <h2 className="text-lg font-semibold text-[#F2F4F8]">Recent deck plays</h2>
              <p className="text-xs text-[#9AA1AE]">
                Select a row to simulate a new djmdSongHistory insert.
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-[#9AA1AE]">
              {tracks.length} tracks
            </span>
          </div>

          <div className="divide-y divide-white/8">
            {tracks.map((track) => {
              const isCurrent = track.id === currentTrack.id;
              return (
                <button
                  key={track.id}
                  onClick={() => onSelectTrack(track)}
                  className={`w-full flex items-center gap-3.5 py-3 px-2 -mx-2 rounded-lg text-left transition-colors ${
                    isCurrent ? 'bg-white/6' : 'hover:bg-white/4'
                  }`}
                >
                  <img
                    src={track.artworkUrl}
                    alt={track.title}
                    referrerPolicy="no-referrer"
                    className="h-11 w-11 rounded-md object-cover border border-white/10 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-[#F2F4F8] truncate">
                        {track.title}
                      </span>
                      {isCurrent && (
                        <span className="text-[11px] font-medium text-[#4CC2FF] whitespace-nowrap shrink-0">
                          Playing
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#9AA1AE] truncate">
                      {track.artist} · {track.bpm.toFixed(1)} BPM · {track.key}
                    </p>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-[#9AA1AE] shrink-0">
                    {track.playedAt}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}

function MenuItem({
  label,
  accel,
  isLight,
  onClick,
}: {
  label: string;
  accel?: string;
  isLight: boolean;
  onClick: () => void;
}) {
  return (
    <button
      role="menuitem"
      onClick={onClick}
      className={`flex w-full items-center justify-between gap-4 px-3.5 py-1.5 text-left transition-colors ${
        isLight ? 'hover:bg-black/6 text-[#14171D]' : 'hover:bg-white/8 text-[#F2F4F8]'
      }`}
    >
      <span className="truncate">{label}</span>
      {accel && (
        <span
          className={`text-[11px] font-mono tabular-nums shrink-0 ${
            isLight ? 'text-[#525A68]' : 'text-[#9AA1AE]'
          }`}
        >
          {accel}
        </span>
      )}
    </button>
  );
}

function FlyoutActionButton({
  label,
  icon: Icon,
  active,
  isLight,
  onClick,
}: {
  label: string;
  icon: typeof Pause;
  active?: boolean;
  isLight: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap ${
        active
          ? 'bg-[#4CC2FF]/20 text-[#4CC2FF]'
          : isLight
            ? 'bg-black/5 hover:bg-black/10 text-[#14171D]'
            : 'bg-white/6 hover:bg-white/12 text-[#E5E9F0]'
      }`}
    >
      <Icon className="w-3.5 h-3.5" />
      <span>{label}</span>
    </button>
  );
}

function formatClock(date: Date): string {
  return date.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  });
}
