export type ViewTab = 'preview' | 'outputs' | 'config' | 'source';

export interface Track {
  id: string;
  title: string;
  artist: string;
  album: string;
  label: string;
  genre: string;
  bpm: number;
  key: string;
  durationSec: number;
  deck: 'Deck 1' | 'Deck 2';
  artworkUrl: string;
  artworkFile: string;
  playedAt: string;
}

export type HotkeyActionId =
  | 'toggleMonitoring'
  | 'toggleFlyout'
  | 'forceRefresh'
  | 'copyTrack'
  | 'toggleObsFreeze';

export interface HotkeyBinding {
  id: HotkeyActionId;
  label: string;
  description: string;
  combo: string; // e.g. "Ctrl+Alt+S"
  winModifiers: string; // e.g. "MOD_CONTROL | MOD_ALT | MOD_NOREPEAT"
  enabled: boolean;
}

export interface SupboxConfig {
  rekordboxDbPath: string;
  optionsJsonPath: string;
  rekordboxExePath: string;
  outputDir: string;
  pollIntervalMs: number;
  theme: 'dark' | 'system' | 'light';
  micaBackdrop: boolean;
  startWithWindows: boolean;
  minimizeToTray: boolean;
  showNotifications: boolean;
  obsEnabled: boolean;
  obsArtistFile: string;
  obsTrackFile: string;
  obsArtworkFile: string;
  streamEnabled: boolean;
  streamFile: string;
  streamFormat: string;
  jsonEnabled: boolean;
  jsonFile: string;
  clipboardEnabled: boolean;
  clipboardFormat: string;
  hotkeys: HotkeyBinding[];
}

export interface ProjectFile {
  path: string;
  language: 'go' | 'yaml' | 'powershell' | 'xml' | 'markdown' | 'gomod';
  summary: string;
  content: string;
}

export interface TrayToast {
  id: number;
  title: string;
  body: string;
  kind: 'info' | 'active' | 'paused';
  timestamp: string;
}
