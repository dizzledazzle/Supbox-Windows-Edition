import { SupboxConfig, Track } from '../types';

export const DESKTOP_WALLPAPER_URL =
  '/src/assets/images/win11_dark_desktop_1798182158646.jpg';

export const SAMPLE_TRACKS: Track[] = [
  {
    id: 'rb-4012',
    title: 'Night Transit',
    artist: 'Maren Lind',
    album: 'Sodium Lines EP',
    label: 'Klangwerk North',
    genre: 'Deep Techno',
    bpm: 126.0,
    key: '8A',
    durationSec: 412,
    deck: 'Deck 1',
    artworkUrl: '/src/assets/images/cover_night_transit_1798182159792.jpg',
    artworkFile: 'nowplaying-obs-track.jpg',
    playedAt: '23:04:18',
  },
  {
    id: 'rb-4013',
    title: 'Glass Horizon',
    artist: 'Sato & Keller',
    album: 'Harbor Reflections',
    label: 'Quiet Frame Records',
    genre: 'Deep House',
    bpm: 121.5,
    key: '4A',
    durationSec: 368,
    deck: 'Deck 2',
    artworkUrl: '/src/assets/images/cover_glass_horizon_1798182161506.jpg',
    artworkFile: 'nowplaying-obs-track.jpg',
    playedAt: '23:10:42',
  },
  {
    id: 'rb-4014',
    title: 'Analog Pulse',
    artist: 'Tomasz Nowak',
    album: 'Detent Studies',
    label: 'Mono Press',
    genre: 'Minimal',
    bpm: 129.0,
    key: '10A',
    durationSec: 389,
    deck: 'Deck 1',
    artworkUrl: '/src/assets/images/cover_analog_pulse_1798182160377.jpg',
    artworkFile: 'nowplaying-obs-track.jpg',
    playedAt: '23:16:05',
  },
];

export const DEFAULT_CONFIG: SupboxConfig = {
  rekordboxDbPath: '%APPDATA%\\Pioneer\\rekordbox\\master.db',
  optionsJsonPath: '%APPDATA%\\Pioneer\\rekordbox\\options.json',
  rekordboxExePath: 'C:\\Program Files\\Pioneer\\rekordbox\\rekordbox.exe',
  outputDir: '%USERPROFILE%\\Music\\supbox-output',
  pollIntervalMs: 1500,
  theme: 'dark',
  micaBackdrop: true,
  startWithWindows: true,
  minimizeToTray: true,
  showNotifications: true,
  obsEnabled: true,
  obsArtistFile: 'nowplaying-obs-artist.txt',
  obsTrackFile: 'nowplaying-obs-track.txt',
  obsArtworkFile: 'nowplaying-obs-track.jpg',
  streamEnabled: true,
  streamFile: 'Now Playing.txt',
  streamFormat: '{{artist}} - {{title}}',
  jsonEnabled: true,
  jsonFile: 'nowplaying.json',
  clipboardEnabled: false,
  clipboardFormat: '{{artist}} - {{title}} ({{bpm}} BPM · {{key}})',
  hotkeys: [
    {
      id: 'toggleFlyout',
      label: 'Toggle tray flyout',
      description: 'Show or hide the dark mode Now Playing panel above the taskbar.',
      combo: 'Ctrl+Alt+W',
      winModifiers: 'MOD_CONTROL | MOD_ALT | MOD_NOREPEAT',
      enabled: true,
    },
    {
      id: 'toggleMonitoring',
      label: 'Pause or resume watcher',
      description: 'Stop or restart polling the encrypted Rekordbox master.db file.',
      combo: 'Ctrl+Alt+S',
      winModifiers: 'MOD_CONTROL | MOD_ALT | MOD_NOREPEAT',
      enabled: true,
    },
    {
      id: 'forceRefresh',
      label: 'Force track refresh',
      description: 'Re-read djmdSongHistory immediately and rewrite all output files.',
      combo: 'Ctrl+Alt+R',
      winModifiers: 'MOD_CONTROL | MOD_ALT | MOD_NOREPEAT',
      enabled: true,
    },
    {
      id: 'copyTrack',
      label: 'Copy current track',
      description: 'Push the formatted Artist - Title string straight to the Windows clipboard.',
      combo: 'Ctrl+Alt+C',
      winModifiers: 'MOD_CONTROL | MOD_ALT | MOD_NOREPEAT',
      enabled: true,
    },
    {
      id: 'toggleObsFreeze',
      label: 'Freeze OBS output',
      description: 'Hold the current OBS text and artwork while cueing or testing decks.',
      combo: 'Ctrl+Alt+M',
      winModifiers: 'MOD_CONTROL | MOD_ALT | MOD_NOREPEAT',
      enabled: true,
    },
  ],
};

export function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function formatTemplate(template: string, track: Track): string {
  return template
    .replaceAll('{{artist}}', track.artist)
    .replaceAll('{{title}}', track.title)
    .replaceAll('{{album}}', track.album)
    .replaceAll('{{label}}', track.label)
    .replaceAll('{{genre}}', track.genre)
    .replaceAll('{{bpm}}', track.bpm.toFixed(1))
    .replaceAll('{{key}}', track.key);
}

export function generateConfigYaml(config: SupboxConfig): string {
  const hk = (id: string) =>
    config.hotkeys.find((item) => item.id === id) ?? config.hotkeys[0];

  return `# Supbox for Windows configuration
# Location: %APPDATA%\\supbox\\config.yaml

rekordbox:
  database: "${config.rekordboxDbPath}"
  options_json: "${config.optionsJsonPath}"
  executable: "${config.rekordboxExePath}"
  poll_interval_ms: ${config.pollIntervalMs}

window:
  theme: "${config.theme}" # dark | system | light
  mica_backdrop: ${config.micaBackdrop}
  minimize_to_tray: ${config.minimizeToTray}
  start_with_windows: ${config.startWithWindows}
  show_toast_notifications: ${config.showNotifications}

output:
  directory: "${config.outputDir}"
  obs:
    enabled: ${config.obsEnabled}
    artist_file: "${config.obsArtistFile}"
    track_file: "${config.obsTrackFile}"
    artwork_file: "${config.obsArtworkFile}"
  stream_metadata:
    enabled: ${config.streamEnabled}
    file: "${config.streamFile}"
    format: "${config.streamFormat}"
  json:
    enabled: ${config.jsonEnabled}
    file: "${config.jsonFile}"
  clipboard:
    enabled: ${config.clipboardEnabled}
    format: "${config.clipboardFormat}"

hotkeys:
  toggle_flyout:
    combo: "${hk('toggleFlyout').combo}"
    enabled: ${hk('toggleFlyout').enabled}
  toggle_monitoring:
    combo: "${hk('toggleMonitoring').combo}"
    enabled: ${hk('toggleMonitoring').enabled}
  force_refresh:
    combo: "${hk('forceRefresh').combo}"
    enabled: ${hk('forceRefresh').enabled}
  copy_track:
    combo: "${hk('copyTrack').combo}"
    enabled: ${hk('copyTrack').enabled}
  toggle_obs_freeze:
    combo: "${hk('toggleObsFreeze').combo}"
    enabled: ${hk('toggleObsFreeze').enabled}
`;
}

export function generateJsonOutput(track: Track, frozen: boolean): string {
  return JSON.stringify(
    {
      title: track.title,
      artist: track.artist,
      album: track.album,
      label: track.label,
      genre: track.genre,
      bpm: track.bpm,
      key: track.key,
      duration_seconds: track.durationSec,
      artwork_path: track.artworkFile,
      deck: track.deck,
      obs_frozen: frozen,
      updated_at: `2026-12-24T${track.playedAt}-08:00`,
      source: 'rekordbox-master-db',
    },
    null,
    2
  );
}
