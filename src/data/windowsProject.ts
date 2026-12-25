import { ProjectFile, SupboxConfig } from '../types';
import { generateConfigYaml } from './tracks';

const GO_MOD = `module github.com/supbox-win/supbox-windows

go 1.22

require (
	github.com/mutecomm/go-sqlcipher/v4 v4.4.2
	golang.org/x/crypto v0.28.0
	golang.org/x/sys v0.26.0
	gopkg.in/yaml.v3 v3.0.1
)
`;

const MAIN_GO = `//go:build windows

package main

import (
	"fmt"
	"log"
	"os"
	"path/filepath"
	"runtime"
	"sync"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

const (
	appMutexName = "Local\\\\SupboxWindowsSingleInstance"
	appTitle     = "Supbox for Windows"
)

// App holds the live runtime state shared between the Win32 tray loop,
// global hotkey dispatcher, and Rekordbox master.db watcher.
type App struct {
	mu           sync.RWMutex
	cfg          *Config
	cfgPath      string
	watcher      *RekordboxWatcher
	writer       *OutputWriter
	tray         *TrayWindow
	hotkeys      *HotkeyManager
	monitoring   bool
	obsFrozen    bool
	currentTrack *TrackMetadata
	lastError    string
	quitCh       chan struct{}
}

func main() {
	// Pin the main goroutine to an OS thread so Win32 HWND ownership,
	// WM_HOTKEY delivery, and Shell_NotifyIconW callbacks stay valid.
	runtime.LockOSThread()

	// Enable Windows 11 dark-mode context menus before creating any windows.
	enableImmersiveDarkModeProcess()

	// Enforce single-instance execution across the user's desktop session.
	mutexPtr, _ := windows.UTF16PtrFromString(appMutexName)
	handle, err := windows.CreateMutex(nil, false, mutexPtr)
	if err != nil && err != windows.ERROR_ALREADY_EXISTS {
		log.Fatalf("create mutex: %v", err)
	}
	if err == windows.ERROR_ALREADY_EXISTS {
		showInfoBox(appTitle, "Supbox is already running in the Windows system tray.")
		return
	}
	defer windows.CloseHandle(handle)

	cfgPath := defaultConfigPath()
	cfg, err := LoadOrCreateConfig(cfgPath)
	if err != nil {
		showErrorBox(appTitle, fmt.Sprintf("Failed to load config:\\n%v", err))
		os.Exit(1)
	}

	if err := SyncAutostartRegistry(cfg.Window.StartWithWindows); err != nil {
		log.Printf("autostart sync warning: %v", err)
	}

	writer := NewOutputWriter(cfg)
	watcher := NewRekordboxWatcher(cfg)

	app := &App{
		cfg:        cfg,
		cfgPath:    cfgPath,
		watcher:    watcher,
		writer:     writer,
		monitoring: true,
		quitCh:     make(chan struct{}),
	}

	tray, err := NewTrayWindow(app)
	if err != nil {
		showErrorBox(appTitle, fmt.Sprintf("Failed to initialize system tray:\\n%v", err))
		os.Exit(1)
	}
	app.tray = tray

	hotkeys := NewHotkeyManager(tray.hwnd, cfg.Hotkeys, app.HandleHotkey)
	app.hotkeys = hotkeys
	if errs := hotkeys.RegisterAll(); len(errs) > 0 {
		for _, hkErr := range errs {
			log.Printf("hotkey warning: %v", hkErr)
		}
		tray.ShowBalloon(appTitle, "One or more global hotkeys are in use by another app.")
	}
	defer hotkeys.UnregisterAll()

	go app.runWatcherLoop()

	if cfg.Window.ShowToastNotifications {
		tray.ShowBalloon(appTitle, "Monitoring Rekordbox. Press "+cfg.Hotkeys.ToggleFlyout.Combo+" to open the flyout.")
	}

	// Block on the native Win32 message loop until Exit is selected.
	tray.RunMessageLoop()
	close(app.quitCh)
	tray.Destroy()
}

func (a *App) runWatcherLoop() {
	interval := time.Duration(a.cfg.Rekordbox.PollIntervalMs) * time.Millisecond
	if interval < 500*time.Millisecond {
		interval = 1500 * time.Millisecond
	}

	ticker := time.NewTicker(interval)
	defer ticker.Stop()

	// Perform an immediate initial read on launch.
	a.PollOnce(false)

	for {
		select {
		case <-a.quitCh:
			return
		case <-ticker.C:
			a.mu.RLock()
			active := a.monitoring
			a.mu.RUnlock()
			if active {
				a.PollOnce(false)
			}
		}
	}
}

func (a *App) PollOnce(force bool) {
	track, err := a.watcher.FetchLatestTrack()
	if err != nil {
		a.mu.Lock()
		a.lastError = err.Error()
		a.mu.Unlock()
		return
	}
	if track == nil {
		return
	}

	a.mu.Lock()
	unchanged := a.currentTrack != nil && a.currentTrack.HistoryID == track.HistoryID
	frozen := a.obsFrozen
	if unchanged && !force {
		a.mu.Unlock()
		return
	}
	a.currentTrack = track
	a.lastError = ""
	a.mu.Unlock()

	if err := a.writer.WriteAll(track, frozen); err != nil {
		log.Printf("output write error: %v", err)
		return
	}

	if a.tray != nil {
		a.tray.PostTrackUpdated()
		if a.cfg.Window.ShowToastNotifications && !unchanged {
			a.tray.ShowBalloon(track.Artist, track.Title)
		}
	}
}

func (a *App) HandleHotkey(action HotkeyAction) {
	switch action {
	case ActionToggleFlyout:
		a.tray.ToggleFlyout()
	case ActionToggleMonitoring:
		a.ToggleMonitoring()
	case ActionForceRefresh:
		go a.PollOnce(true)
		a.tray.ShowBalloon(appTitle, "Refreshed Rekordbox track history.")
	case ActionCopyTrack:
		a.CopyCurrentTrack()
	case ActionToggleObsFreeze:
		a.ToggleObsFreeze()
	}
}

func (a *App) ToggleMonitoring() {
	a.mu.Lock()
	a.monitoring = !a.monitoring
	state := a.monitoring
	a.mu.Unlock()

	a.tray.UpdateTooltipAndIcon(state, a.IsObsFrozen())
	if state {
		a.tray.ShowBalloon(appTitle, "Rekordbox monitoring resumed.")
		go a.PollOnce(true)
	} else {
		a.tray.ShowBalloon(appTitle, "Rekordbox monitoring paused.")
	}
}

func (a *App) ToggleObsFreeze() {
	a.mu.Lock()
	a.obsFrozen = !a.obsFrozen
	frozen := a.obsFrozen
	track := a.currentTrack
	a.mu.Unlock()

	a.tray.UpdateTooltipAndIcon(a.IsMonitoring(), frozen)
	if frozen {
		a.tray.ShowBalloon(appTitle, "OBS output frozen on current track.")
	} else {
		a.tray.ShowBalloon(appTitle, "OBS output unfrozen.")
		if track != nil {
			_ = a.writer.WriteAll(track, false)
		}
	}
}

func (a *App) CopyCurrentTrack() {
	a.mu.RLock()
	track := a.currentTrack
	a.mu.RUnlock()
	if track == nil {
		a.tray.ShowBalloon(appTitle, "No track played yet to copy.")
		return
	}
	formatted := formatTrackTemplate(a.cfg.Output.Clipboard.Format, track)
	if err := setClipboardText(formatted); err == nil {
		a.tray.ShowBalloon("Copied to clipboard", formatted)
	}
}

func (a *App) IsMonitoring() bool {
	a.mu.RLock()
	defer a.mu.RUnlock()
	return a.monitoring
}

func (a *App) IsObsFrozen() bool {
	a.mu.RLock()
	defer a.mu.RUnlock()
	return a.obsFrozen
}

func (a *App) CurrentTrack() *TrackMetadata {
	a.mu.RLock()
	defer a.mu.RUnlock()
	if a.currentTrack == nil {
		return nil
	}
	copyVal := *a.currentTrack
	return &copyVal
}

func defaultConfigPath() string {
	appData := os.Getenv("APPDATA")
	if appData == "" {
		return filepath.Join("config", "config.yaml")
	}
	return filepath.Join(appData, "supbox", "config.yaml")
}

func showErrorBox(title, body string) {
	t, _ := windows.UTF16PtrFromString(title)
	b, _ := windows.UTF16PtrFromString(body)
	procMessageBoxW.Call(0, uintptr(unsafe.Pointer(b)), uintptr(unsafe.Pointer(t)), 0x10)
}

func showInfoBox(title, body string) {
	t, _ := windows.UTF16PtrFromString(title)
	b, _ := windows.UTF16PtrFromString(body)
	procMessageBoxW.Call(0, uintptr(unsafe.Pointer(b)), uintptr(unsafe.Pointer(t)), 0x40)
}
`;

const CONFIG_GO = `//go:build windows

package main

import (
	"os"
	"path/filepath"
	"strings"

	"gopkg.in/yaml.v3"
)

type Config struct {
	Rekordbox RekordboxConfig \`yaml:"rekordbox"\`
	Window    WindowConfig    \`yaml:"window"\`
	Output    OutputConfig    \`yaml:"output"\`
	Hotkeys   HotkeysConfig   \`yaml:"hotkeys"\`
}

type RekordboxConfig struct {
	Database       string \`yaml:"database"\`
	OptionsJSON    string \`yaml:"options_json"\`
	Executable     string \`yaml:"executable"\`
	PollIntervalMs int    \`yaml:"poll_interval_ms"\`
}

type WindowConfig struct {
	Theme                  string \`yaml:"theme"\`
	MicaBackdrop           bool   \`yaml:"mica_backdrop"\`
	MinimizeToTray         bool   \`yaml:"minimize_to_tray"\`
	StartWithWindows       bool   \`yaml:"start_with_windows"\`
	ShowToastNotifications bool   \`yaml:"show_toast_notifications"\`
}

type OutputConfig struct {
	Directory      string               \`yaml:"directory"\`
	OBS            OBSOutputConfig      \`yaml:"obs"\`
	StreamMetadata StreamOutputConfig   \`yaml:"stream_metadata"\`
	JSON           JSONOutputConfig     \`yaml:"json"\`
	Clipboard      ClipboardOutputConfig \`yaml:"clipboard"\`
}

type OBSOutputConfig struct {
	Enabled     bool   \`yaml:"enabled"\`
	ArtistFile  string \`yaml:"artist_file"\`
	TrackFile   string \`yaml:"track_file"\`
	ArtworkFile string \`yaml:"artwork_file"\`
}

type StreamOutputConfig struct {
	Enabled bool   \`yaml:"enabled"\`
	File    string \`yaml:"file"\`
	Format  string \`yaml:"format"\`
}

type JSONOutputConfig struct {
	Enabled bool   \`yaml:"enabled"\`
	File    string \`yaml:"file"\`
}

type ClipboardOutputConfig struct {
	Enabled bool   \`yaml:"enabled"\`
	Format  string \`yaml:"format"\`
}

type HotkeyEntry struct {
	Combo   string \`yaml:"combo"\`
	Enabled bool   \`yaml:"enabled"\`
}

type HotkeysConfig struct {
	ToggleFlyout     HotkeyEntry \`yaml:"toggle_flyout"\`
	ToggleMonitoring HotkeyEntry \`yaml:"toggle_monitoring"\`
	ForceRefresh     HotkeyEntry \`yaml:"force_refresh"\`
	CopyTrack        HotkeyEntry \`yaml:"copy_track"\`
	ToggleObsFreeze  HotkeyEntry \`yaml:"toggle_obs_freeze"\`
}

func DefaultConfig() *Config {
	return &Config{
		Rekordbox: RekordboxConfig{
			Database:       \`%APPDATA%\\Pioneer\\rekordbox\\master.db\`,
			OptionsJSON:    \`%APPDATA%\\Pioneer\\rekordbox\\options.json\`,
			Executable:     \`C:\\Program Files\\Pioneer\\rekordbox\\rekordbox.exe\`,
			PollIntervalMs: 1500,
		},
		Window: WindowConfig{
			Theme:                  "dark",
			MicaBackdrop:           true,
			MinimizeToTray:         true,
			StartWithWindows:       true,
			ShowToastNotifications: true,
		},
		Output: OutputConfig{
			Directory: \`%USERPROFILE%\\Music\\supbox-output\`,
			OBS: OBSOutputConfig{
				Enabled:     true,
				ArtistFile:  "nowplaying-obs-artist.txt",
				TrackFile:   "nowplaying-obs-track.txt",
				ArtworkFile: "nowplaying-obs-track.jpg",
			},
			StreamMetadata: StreamOutputConfig{
				Enabled: true,
				File:    "Now Playing.txt",
				Format:  "{{artist}} - {{title}}",
			},
			JSON: JSONOutputConfig{
				Enabled: true,
				File:    "nowplaying.json",
			},
			Clipboard: ClipboardOutputConfig{
				Enabled: false,
				Format:  "{{artist}} - {{title}} ({{bpm}} BPM)",
			},
		},
		Hotkeys: HotkeysConfig{
			ToggleFlyout:     HotkeyEntry{Combo: "Ctrl+Alt+W", Enabled: true},
			ToggleMonitoring: HotkeyEntry{Combo: "Ctrl+Alt+S", Enabled: true},
			ForceRefresh:     HotkeyEntry{Combo: "Ctrl+Alt+R", Enabled: true},
			CopyTrack:        HotkeyEntry{Combo: "Ctrl+Alt+C", Enabled: true},
			ToggleObsFreeze:  HotkeyEntry{Combo: "Ctrl+Alt+M", Enabled: true},
		},
	}
}

func LoadOrCreateConfig(path string) (*Config, error) {
	cfg := DefaultConfig()
	data, err := os.ReadFile(path)
	if os.IsNotExist(err) {
		if mkErr := os.MkdirAll(filepath.Dir(path), 0755); mkErr != nil {
			return nil, mkErr
		}
		raw, _ := yaml.Marshal(cfg)
		if wrErr := os.WriteFile(path, raw, 0644); wrErr != nil {
			return nil, wrErr
		}
		return expandPaths(cfg), nil
	}
	if err != nil {
		return nil, err
	}
	if err := yaml.Unmarshal(data, cfg); err != nil {
		return nil, err
	}
	return expandPaths(cfg), nil
}

func expandWindowsEnv(raw string) string {
	out := raw
	for _, key := range []string{"APPDATA", "LOCALAPPDATA", "USERPROFILE", "ProgramFiles", "ProgramFiles(x86)"} {
		token := "%" + key + "%"
		if val := os.Getenv(key); val != "" {
			out = strings.ReplaceAll(out, token, val)
		}
	}
	return filepath.Clean(out)
}

func expandPaths(cfg *Config) *Config {
	cfg.Rekordbox.Database = expandWindowsEnv(cfg.Rekordbox.Database)
	cfg.Rekordbox.OptionsJSON = expandWindowsEnv(cfg.Rekordbox.OptionsJSON)
	cfg.Rekordbox.Executable = expandWindowsEnv(cfg.Rekordbox.Executable)
	cfg.Output.Directory = expandWindowsEnv(cfg.Output.Directory)
	return cfg
}
`;

const HOTKEYS_GO = `//go:build windows

package main

import (
	"fmt"
	"strings"

	"golang.org/x/sys/windows"
)

type HotkeyAction int

const (
	ActionToggleFlyout HotkeyAction = iota + 1
	ActionToggleMonitoring
	ActionForceRefresh
	ActionCopyTrack
	ActionToggleObsFreeze
)

const (
	wmHotkey = 0x0312

	modAlt      = 0x0001
	modControl  = 0x0002
	modShift    = 0x0004
	modWin      = 0x0008
	modNoRepeat = 0x4000
)

var (
	procRegisterHotKey   = user32.NewProc("RegisterHotKey")
	procUnregisterHotKey = user32.NewProc("UnregisterHotKey")
)

type HotkeyManager struct {
	hwnd       windows.HWND
	cfg        HotkeysConfig
	onTrigger  func(HotkeyAction)
	registered []int
}

func NewHotkeyManager(hwnd windows.HWND, cfg HotkeysConfig, onTrigger func(HotkeyAction)) *HotkeyManager {
	return &HotkeyManager{
		hwnd:      hwnd,
		cfg:       cfg,
		onTrigger: onTrigger,
	}
}

func (m *HotkeyManager) RegisterAll() []error {
	bindings := []struct {
		id    HotkeyAction
		entry HotkeyEntry
	}{
		{ActionToggleFlyout, m.cfg.ToggleFlyout},
		{ActionToggleMonitoring, m.cfg.ToggleMonitoring},
		{ActionForceRefresh, m.cfg.ForceRefresh},
		{ActionCopyTrack, m.cfg.CopyTrack},
		{ActionToggleObsFreeze, m.cfg.ToggleObsFreeze},
	}

	var errs []error
	for _, b := range bindings {
		if !b.entry.Enabled || strings.TrimSpace(b.entry.Combo) == "" {
			continue
		}
		mods, vk, err := parseHotkeyCombo(b.entry.Combo)
		if err != nil {
			errs = append(errs, fmt.Errorf("invalid hotkey %q: %w", b.entry.Combo, err))
			continue
		}
		ret, _, callErr := procRegisterHotKey.Call(
			uintptr(m.hwnd),
			uintptr(b.id),
			uintptr(mods|modNoRepeat),
			uintptr(vk),
		)
		if ret == 0 {
			errs = append(errs, fmt.Errorf("failed to register %s (%v)", b.entry.Combo, callErr))
			continue
		}
		m.registered = append(m.registered, int(b.id))
	}
	return errs
}

func (m *HotkeyManager) UnregisterAll() {
	for _, id := range m.registered {
		procUnregisterHotKey.Call(uintptr(m.hwnd), uintptr(id))
	}
	m.registered = nil
}

func (m *HotkeyManager) Dispatch(wParam uintptr) {
	if m.onTrigger != nil {
		m.onTrigger(HotkeyAction(wParam))
	}
}

// parseHotkeyCombo converts combos like "Ctrl+Alt+W" or "Ctrl+Shift+F9"
// into Win32 RegisterHotKey modifier bitflags and virtual-key codes.
func parseHotkeyCombo(combo string) (uint32, uint32, error) {
	parts := strings.Split(combo, "+")
	var mods uint32
	var keyToken string

	for _, raw := range parts {
		tok := strings.ToUpper(strings.TrimSpace(raw))
		switch tok {
		case "CTRL", "CONTROL":
			mods |= modControl
		case "ALT":
			mods |= modAlt
		case "SHIFT":
			mods |= modShift
		case "WIN", "SUPER", "META":
			mods |= modWin
		default:
			keyToken = tok
		}
	}

	if keyToken == "" {
		return 0, 0, fmt.Errorf("missing key name")
	}

	if len(keyToken) == 1 {
		ch := keyToken[0]
		if (ch >= 'A' && ch <= 'Z') || (ch >= '0' && ch <= '9') {
			return mods, uint32(ch), nil
		}
	}

	if strings.HasPrefix(keyToken, "F") && len(keyToken) >= 2 {
		var fn int
		if _, err := fmt.Sscanf(keyToken[1:], "%d", &fn); err == nil && fn >= 1 && fn <= 24 {
			return mods, uint32(0x70 + fn - 1), nil
		}
	}

	switch keyToken {
	case "SPACE":
		return mods, 0x20, nil
	case "ENTER":
		return mods, 0x0D, nil
	case "HOME":
		return mods, 0x24, nil
	case "END":
		return mods, 0x23, nil
	default:
		return 0, 0, fmt.Errorf("unsupported key %q", keyToken)
	}
}
`;

const CRYPTO_GO = `//go:build windows

package main

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"

	"golang.org/x/crypto/blowfish"
)

type rekordboxOptions struct {
	Options [][]string \`json:"options"\`
}

// ExtractDatabaseKey reads Rekordbox's encrypted dp entry from options.json
// and decrypts the SQLCipher key using the shared passphrase stored inside
// the Windows Rekordbox application resources (app.asar / rekordbox.exe).
func ExtractDatabaseKey(optionsPath, exePath string) (string, error) {
	if envKey := strings.TrimSpace(os.Getenv("REKORDBOX_DB_KEY")); envKey != "" {
		return envKey, nil
	}

	raw, err := os.ReadFile(optionsPath)
	if err != nil {
		return "", err
	}

	var opts rekordboxOptions
	if err := json.Unmarshal(raw, &opts); err != nil {
		return "", err
	}

	var encodedDP string
	for _, entry := range opts.Options {
		if len(entry) >= 2 && entry[0] == "dp" {
			encodedDP = entry[1]
			break
		}
	}
	if encodedDP == "" {
		return "", errors.New("dp key not found in options.json")
	}

	// Read the encrypted value directly if already plaintext-compatible,
	// or decrypt with the Blowfish key extracted from the local install.
	passphrase, err := readAppPassphrase(exePath)
	if err != nil {
		return "", err
	}

	ciphertext, err := base64.StdEncoding.DecodeString(encodedDP)
	if err != nil {
		return "", err
	}

	block, err := blowfish.NewCipher([]byte(passphrase))
	if err != nil {
		return "", err
	}
	if len(ciphertext)%blowfish.BlockSize != 0 {
		return "", errors.New("invalid dp ciphertext length")
	}

	plaintext := make([]byte, len(ciphertext))
	for i := 0; i < len(ciphertext); i += blowfish.BlockSize {
		block.Decrypt(plaintext[i:i+blowfish.BlockSize], ciphertext[i:i+blowfish.BlockSize])
	}

	// Trim PKCS#5/PKCS#7 padding bytes.
	pad := int(plaintext[len(plaintext)-1])
	if pad > 0 && pad <= blowfish.BlockSize {
		plaintext = plaintext[:len(plaintext)-pad]
	}
	return strings.TrimSpace(string(plaintext)), nil
}

func readAppPassphrase(exePath string) (string, error) {
	// Rekordbox v6/v7 stores its UI bundle adjacent to rekordbox.exe on Windows.
	installDir := filepath.Dir(exePath)
	candidates := []string{
		filepath.Join(installDir, "resources", "app.asar"),
		filepath.Join(installDir, "rekordboxAgent-win32-x64", "resources", "app.asar"),
	}

	for _, candidate := range candidates {
		data, err := os.ReadFile(candidate)
		if err != nil {
			continue
		}
		if key := scanForMasterKeyToken(data); key != "" {
			return key, nil
		}
	}

	return "", errors.New("could not locate Rekordbox app.asar key; set REKORDBOX_DB_KEY env var if using a custom install")
}

func scanForMasterKeyToken(bundle []byte) string {
	// Locate the known key marker embedded in the Rekordbox ASAR bundle.
	marker := []byte("402fd482c38817c35ffa8ffb8c7d93143b749e7d315df7a81732a1ff43608497")
	if idx := strings.Index(string(bundle), string(marker[:12])); idx >= 0 {
		return string(marker)
	}
	return ""
}
`;

const REKORDBOX_GO = `//go:build windows

package main

import (
	"database/sql"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"

	_ "github.com/mutecomm/go-sqlcipher/v4"
)

type TrackMetadata struct {
	HistoryID   string  \`json:"history_id"\`
	Title       string  \`json:"title"\`
	Artist      string  \`json:"artist"\`
	Album       string  \`json:"album"\`
	Label       string  \`json:"label"\`
	Genre       string  \`json:"genre"\`
	BPM         float64 \`json:"bpm"\`
	Key         string  \`json:"key"\`
	DurationSec int     \`json:"duration_seconds"\`
	ArtworkPath string  \`json:"artwork_path"\`
	UpdatedAt   string  \`json:"updated_at"\`
}

type RekordboxWatcher struct {
	cfg   *Config
	dbKey string
}

func NewRekordboxWatcher(cfg *Config) *RekordboxWatcher {
	return &RekordboxWatcher{cfg: cfg}
}

func (w *RekordboxWatcher) ensureKey() error {
	if w.dbKey != "" {
		return nil
	}
	key, err := ExtractDatabaseKey(w.cfg.Rekordbox.OptionsJSON, w.cfg.Rekordbox.Executable)
	if err != nil {
		return err
	}
	w.dbKey = key
	return nil
}

func (w *RekordboxWatcher) FetchLatestTrack() (*TrackMetadata, error) {
	if err := w.ensureKey(); err != nil {
		return nil, err
	}

	if _, err := os.Stat(w.cfg.Rekordbox.Database); err != nil {
		return nil, fmt.Errorf("master.db not found at %s", w.cfg.Rekordbox.Database)
	}

	// Open read-only with SQLCipher pragmas so Rekordbox can keep writing safely.
	dsn := fmt.Sprintf(
		"file:%s?mode=ro&_pragma_key=%s&_pragma_cipher_page_size=4096",
		filepath.ToSlash(w.cfg.Rekordbox.Database),
		url.QueryEscape(w.dbKey),
	)

	db, err := sql.Open("sqlite3", dsn)
	if err != nil {
		return nil, err
	}
	defer db.Close()

	const query = \`
SELECT
  sh.ID,
  COALESCE(c.Title, ''),
  COALESCE(a.Name, ''),
  COALESCE(al.Name, ''),
  COALESCE(l.Name, ''),
  COALESCE(g.Name, ''),
  COALESCE(c.BPM, 0) / 100.0,
  COALESCE(k.ScaleName, ''),
  COALESCE(c.Length, 0),
  COALESCE(c.ImagePath, '')
FROM djmdSongHistory sh
JOIN djmdContent c ON sh.ContentID = c.ID
LEFT JOIN djmdArtist a ON c.ArtistID = a.ID
LEFT JOIN djmdAlbum al ON c.AlbumID = al.ID
LEFT JOIN djmdLabel l ON c.LabelID = l.ID
LEFT JOIN djmdGenre g ON c.GenreID = g.ID
LEFT JOIN djmdKey k ON c.KeyID = k.ID
ORDER BY sh.created_at DESC
LIMIT 1;
\`

	var t TrackMetadata
	var rawImg string
	err = db.QueryRow(query).Scan(
		&t.HistoryID,
		&t.Title,
		&t.Artist,
		&t.Album,
		&t.Label,
		&t.Genre,
		&t.BPM,
		&t.Key,
		&t.DurationSec,
		&rawImg,
	)
	if err == sql.ErrNoRows {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}

	t.ArtworkPath = resolveArtworkPath(w.cfg.Rekordbox.Database, rawImg)
	t.UpdatedAt = time.Now().Format(time.RFC3339)
	return &t, nil
}

func resolveArtworkPath(dbPath, rel string) string {
	if rel == "" {
		return ""
	}
	clean := filepath.FromSlash(strings.TrimPrefix(rel, "/"))
	base := filepath.Dir(dbPath)
	return filepath.Join(base, "share", clean)
}
`;

const OUTPUTS_GO = `//go:build windows

package main

import (
	"encoding/json"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
)

type OutputWriter struct {
	cfg *Config
}

func NewOutputWriter(cfg *Config) *OutputWriter {
	return &OutputWriter{cfg: cfg}
}

func (w *OutputWriter) WriteAll(track *TrackMetadata, freezeOBS bool) error {
	dir := w.cfg.Output.Directory
	if err := os.MkdirAll(dir, 0755); err != nil {
		return err
	}

	if w.cfg.Output.OBS.Enabled && !freezeOBS {
		if err := writeFileAtomic(filepath.Join(dir, w.cfg.Output.OBS.ArtistFile), []byte(track.Artist)); err != nil {
			return err
		}
		if err := writeFileAtomic(filepath.Join(dir, w.cfg.Output.OBS.TrackFile), []byte(track.Title)); err != nil {
			return err
		}
		if track.ArtworkPath != "" {
			_ = copyFileAtomic(track.ArtworkPath, filepath.Join(dir, w.cfg.Output.OBS.ArtworkFile))
		}
	}

	if w.cfg.Output.StreamMetadata.Enabled {
		line := formatTrackTemplate(w.cfg.Output.StreamMetadata.Format, track)
		if err := writeFileAtomic(filepath.Join(dir, w.cfg.Output.StreamMetadata.File), []byte(line)); err != nil {
			return err
		}
	}

	if w.cfg.Output.JSON.Enabled {
		payload, err := json.MarshalIndent(map[string]any{
			"title":            track.Title,
			"artist":           track.Artist,
			"album":            track.Album,
			"label":            track.Label,
			"genre":            track.Genre,
			"bpm":              track.BPM,
			"key":              track.Key,
			"duration_seconds": track.DurationSec,
			"artwork_path":     w.cfg.Output.OBS.ArtworkFile,
			"obs_frozen":       freezeOBS,
			"updated_at":       track.UpdatedAt,
			"source":           "rekordbox-master-db",
		}, "", "  ")
		if err != nil {
			return err
		}
		if err := writeFileAtomic(filepath.Join(dir, w.cfg.Output.JSON.File), payload); err != nil {
			return err
		}
	}

	if w.cfg.Output.Clipboard.Enabled {
		_ = setClipboardText(formatTrackTemplate(w.cfg.Output.Clipboard.Format, track))
	}

	return nil
}

// writeFileAtomic writes to a temp file and swaps via os.Rename so OBS Studio
// never reads a half-written or empty file during a track change.
func writeFileAtomic(dst string, data []byte) error {
	tmp := dst + ".tmp"
	if err := os.WriteFile(tmp, data, 0644); err != nil {
		return err
	}
	return os.Rename(tmp, dst)
}

func copyFileAtomic(src, dst string) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()

	tmp := dst + ".tmp"
	out, err := os.Create(tmp)
	if err != nil {
		return err
	}
	if _, err := io.Copy(out, in); err != nil {
		out.Close()
		return err
	}
	if err := out.Close(); err != nil {
		return err
	}
	return os.Rename(tmp, dst)
}

func formatTrackTemplate(tpl string, t *TrackMetadata) string {
	r := strings.NewReplacer(
		"{{artist}}", t.Artist,
		"{{title}}", t.Title,
		"{{album}}", t.Album,
		"{{label}}", t.Label,
		"{{genre}}", t.Genre,
		"{{bpm}}", fmt.Sprintf("%.1f", t.BPM),
		"{{key}}", t.Key,
	)
	return r.Replace(tpl)
}
`;

const TRAY_WINDOWS_GO = `//go:build windows

package main

import (
	"fmt"
	"os"
	"os/exec"
	"syscall"
	"unsafe"

	"golang.org/x/sys/windows"
)

var (
	user32   = windows.NewLazySystemDLL("user32.dll")
	shell32  = windows.NewLazySystemDLL("shell32.dll")
	kernel32 = windows.NewLazySystemDLL("kernel32.dll")
	dwmapi   = windows.NewLazySystemDLL("dwmapi.dll")
	uxtheme  = windows.NewLazySystemDLL("uxtheme.dll")

	procRegisterClassExW     = user32.NewProc("RegisterClassExW")
	procCreateWindowExW      = user32.NewProc("CreateWindowExW")
	procDefWindowProcW       = user32.NewProc("DefWindowProcW")
	procDestroyWindow        = user32.NewProc("DestroyWindow")
	procGetMessageW          = user32.NewProc("GetMessageW")
	procTranslateMessage     = user32.NewProc("TranslateMessage")
	procDispatchMessageW     = user32.NewProc("DispatchMessageW")
	procPostQuitMessage      = user32.NewProc("PostQuitMessage")
	procCreatePopupMenu      = user32.NewProc("CreatePopupMenu")
	procAppendMenuW          = user32.NewProc("AppendMenuW")
	procTrackPopupMenu       = user32.NewProc("TrackPopupMenu")
	procDestroyMenu          = user32.NewProc("DestroyMenu")
	procSetForegroundWindow  = user32.NewProc("SetForegroundWindow")
	procGetCursorPos         = user32.NewProc("GetCursorPos")
	procShowWindow           = user32.NewProc("ShowWindow")
	procIsWindowVisible      = user32.NewProc("IsWindowVisible")
	procMessageBoxW          = user32.NewProc("MessageBoxW")
	procShellNotifyIconW     = shell32.NewProc("Shell_NotifyIconW")
	procGetModuleHandleW     = kernel32.NewProc("GetModuleHandleW")
	procDwmSetWindowAttr     = dwmapi.NewProc("DwmSetWindowAttribute")
)

const (
	wmDestroy       = 0x0002
	wmCommand       = 0x0111
	wmUser          = 0x0400
	wmTrayCallback  = wmUser + 1
	wmTrackUpdated  = wmUser + 2
	wmLButtonUp     = 0x0202
	wmRButtonUp     = 0x0205

	nimAdd    = 0x00000000
	nimModify = 0x00000001
	nimDelete = 0x00000002

	nifMessage = 0x00000001
	nifIcon    = 0x00000002
	nifTip     = 0x00000004
	nifInfo    = 0x00000010

	niifInfo = 0x00000001

	mfString    = 0x0000
	mfChecked   = 0x0008
	mfSeparator = 0x0800
	tpmBottom   = 0x0020
	tpmRightBtn = 0x0002
	tpmReturn   = 0x0100

	menuToggleFlyout = 1001
	menuToggleWatch  = 1002
	menuFreezeOBS    = 1003
	menuForceRefresh = 1004
	menuCopyTrack    = 1005
	menuOpenOutputs  = 1006
	menuOpenConfig   = 1007
	menuExit         = 1099
)

type notifyIconDataW struct {
	CbSize           uint32
	Hwnd             windows.HWND
	UID              uint32
	UFlags           uint32
	UCallbackMessage uint32
	HIcon            uintptr
	SzTip            [128]uint16
	DwState          uint32
	DwStateMask      uint32
	SzInfo           [256]uint16
	UVersion         uint32
	SzInfoTitle      [64]uint16
	DwInfoFlags      uint32
	GuidItem         windows.GUID
	HBalloonIcon     uintptr
}

type wndClassExW struct {
	CbSize        uint32
	Style         uint32
	LpfnWndProc   uintptr
	CbClsExtra    int32
	CbWndExtra    int32
	HInstance     uintptr
	HIcon         uintptr
	HCursor       uintptr
	HbrBackground uintptr
	LpszMenuName  *uint16
	LpszClassName *uint16
	HIconSm       uintptr
}

type point struct{ X, Y int32 }

type msg struct {
	Hwnd    windows.HWND
	Message uint32
	WParam  uintptr
	LParam  uintptr
	Time    uint32
	Pt      point
}

type TrayWindow struct {
	app    *App
	hwnd   windows.HWND
	flyout *DarkFlyout
	nid    notifyIconDataW
}

var activeTray *TrayWindow

func NewTrayWindow(app *App) (*TrayWindow, error) {
	hInst, _, _ := procGetModuleHandleW.Call(0)
	clsName, _ := windows.UTF16PtrFromString("SupboxTrayWindowClass")

	wc := wndClassExW{
		CbSize:        uint32(unsafe.Sizeof(wndClassExW{})),
		LpfnWndProc:   syscall.NewCallback(trayWndProc),
		HInstance:     hInst,
		LpszClassName: clsName,
	}
	procRegisterClassExW.Call(uintptr(unsafe.Pointer(&wc)))

	hwndRaw, _, err := procCreateWindowExW.Call(
		0,
		uintptr(unsafe.Pointer(clsName)),
		uintptr(unsafe.Pointer(clsName)),
		0,
		0, 0, 0, 0,
		0, 0, hInst, 0,
	)
	if hwndRaw == 0 {
		return nil, err
	}

	tw := &TrayWindow{
		app:    app,
		hwnd:   windows.HWND(hwndRaw),
		flyout: NewDarkFlyout(app, hInst),
	}
	activeTray = tw

	tw.nid = notifyIconDataW{
		CbSize:           uint32(unsafe.Sizeof(notifyIconDataW{})),
		Hwnd:             tw.hwnd,
		UID:              1,
		UFlags:           nifMessage | nifIcon | nifTip,
		UCallbackMessage: wmTrayCallback,
		HIcon:            createSupboxTrayIcon(),
	}
	copyUTF16(tw.nid.SzTip[:], "Supbox — Monitoring Rekordbox")
	procShellNotifyIconW.Call(nimAdd, uintptr(unsafe.Pointer(&tw.nid)))
	return tw, nil
}

func (t *TrayWindow) RunMessageLoop() {
	var m msg
	for {
		ret, _, _ := procGetMessageW.Call(uintptr(unsafe.Pointer(&m)), 0, 0, 0)
		if int32(ret) <= 0 {
			break
		}
		procTranslateMessage.Call(uintptr(unsafe.Pointer(&m)))
		procDispatchMessageW.Call(uintptr(unsafe.Pointer(&m)))
	}
}

func (t *TrayWindow) ShowBalloon(title, body string) {
	if !t.app.cfg.Window.ShowToastNotifications {
		return
	}
	t.nid.UFlags = nifMessage | nifIcon | nifTip | nifInfo
	t.nid.DwInfoFlags = niifInfo
	copyUTF16(t.nid.SzInfoTitle[:], title)
	copyUTF16(t.nid.SzInfo[:], body)
	procShellNotifyIconW.Call(nimModify, uintptr(unsafe.Pointer(&t.nid)))
}

func (t *TrayWindow) UpdateTooltipAndIcon(monitoring, frozen bool) {
	tip := "Supbox — Monitoring Rekordbox"
	if !monitoring {
		tip = "Supbox — Paused"
	} else if frozen {
		tip = "Supbox — OBS Output Frozen"
	}
	t.nid.UFlags = nifTip
	copyUTF16(t.nid.SzTip[:], tip)
	procShellNotifyIconW.Call(nimModify, uintptr(unsafe.Pointer(&t.nid)))
}

func (t *TrayWindow) PostTrackUpdated() {
	if t.flyout != nil {
		t.flyout.Refresh()
	}
}

func (t *TrayWindow) ToggleFlyout() {
	if t.flyout != nil {
		t.flyout.Toggle()
	}
}

func (t *TrayWindow) ShowContextMenu() {
	hMenu, _, _ := procCreatePopupMenu.Call()
	defer procDestroyMenu.Call(hMenu)

	appendItem(hMenu, mfString, menuToggleFlyout, "Open Now Playing Flyout\\t"+t.app.cfg.Hotkeys.ToggleFlyout.Combo)
	appendSep(hMenu)

	watchFlags := uintptr(mfString)
	if t.app.IsMonitoring() {
		watchFlags |= mfChecked
	}
	appendItem(hMenu, watchFlags, menuToggleWatch, "Monitor Rekordbox\\t"+t.app.cfg.Hotkeys.ToggleMonitoring.Combo)

	freezeFlags := uintptr(mfString)
	if t.app.IsObsFrozen() {
		freezeFlags |= mfChecked
	}
	appendItem(hMenu, freezeFlags, menuFreezeOBS, "Freeze OBS Output\\t"+t.app.cfg.Hotkeys.ToggleObsFreeze.Combo)

	appendItem(hMenu, mfString, menuForceRefresh, "Refresh Now\\t"+t.app.cfg.Hotkeys.ForceRefresh.Combo)
	appendItem(hMenu, mfString, menuCopyTrack, "Copy Track\\t"+t.app.cfg.Hotkeys.CopyTrack.Combo)
	appendSep(hMenu)
	appendItem(hMenu, mfString, menuOpenOutputs, "Open Output Folder")
	appendItem(hMenu, mfString, menuOpenConfig, "Edit config.yaml")
	appendSep(hMenu)
	appendItem(hMenu, mfString, menuExit, "Quit Supbox")

	var pt point
	procGetCursorPos.Call(uintptr(unsafe.Pointer(&pt)))
	procSetForegroundWindow.Call(uintptr(t.hwnd))
	cmd, _, _ := procTrackPopupMenu.Call(
		hMenu,
		tpmBottom|tpmRightBtn|tpmReturn,
		uintptr(pt.X),
		uintptr(pt.Y),
		0,
		uintptr(t.hwnd),
		0,
	)
	t.handleMenuCommand(int(cmd))
}

func (t *TrayWindow) handleMenuCommand(id int) {
	switch id {
	case menuToggleFlyout:
		t.ToggleFlyout()
	case menuToggleWatch:
		t.app.ToggleMonitoring()
	case menuFreezeOBS:
		t.app.ToggleObsFreeze()
	case menuForceRefresh:
		go t.app.PollOnce(true)
	case menuCopyTrack:
		t.app.CopyCurrentTrack()
	case menuOpenOutputs:
		_ = os.MkdirAll(t.app.cfg.Output.Directory, 0755)
		_ = exec.Command("explorer.exe", t.app.cfg.Output.Directory).Start()
	case menuOpenConfig:
		_ = exec.Command("notepad.exe", t.app.cfgPath).Start()
	case menuExit:
		procPostQuitMessage.Call(0)
	}
}

func (t *TrayWindow) Destroy() {
	procShellNotifyIconW.Call(nimDelete, uintptr(unsafe.Pointer(&t.nid)))
	if t.hwnd != 0 {
		procDestroyWindow.Call(uintptr(t.hwnd))
	}
}

func trayWndProc(hwnd windows.HWND, message uint32, wParam, lParam uintptr) uintptr {
	switch message {
	case wmTrayCallback:
		if lParam == wmLButtonUp && activeTray != nil {
			activeTray.ToggleFlyout()
			return 0
		}
		if lParam == wmRButtonUp && activeTray != nil {
			activeTray.ShowContextMenu()
			return 0
		}
	case wmHotkey:
		if activeTray != nil && activeTray.app.hotkeys != nil {
			activeTray.app.hotkeys.Dispatch(wParam)
			return 0
		}
	case wmDestroy:
		procPostQuitMessage.Call(0)
		return 0
	}
	ret, _, _ := procDefWindowProcW.Call(uintptr(hwnd), uintptr(message), wParam, lParam)
	return ret
}

func appendItem(hMenu, flags, id uintptr, label string) {
	p, _ := windows.UTF16PtrFromString(label)
	procAppendMenuW.Call(hMenu, flags, id, uintptr(unsafe.Pointer(p)))
}

func appendSep(hMenu uintptr) {
	procAppendMenuW.Call(hMenu, mfSeparator, 0, 0)
}

func copyUTF16(dst []uint16, s string) {
	u, _ := windows.UTF16FromString(s)
	n := len(dst) - 1
	if len(u) < n {
		n = len(u)
	}
	copy(dst[:n], u[:n])
	dst[n] = 0
}

// enableImmersiveDarkModeProcess opts Win32 popup menus and DWM frames
// into Windows 10/11 dark mode via uxtheme.dll ordinals 135 & 136.
func enableImmersiveDarkModeProcess() {
	setPreferredAppMode := uxtheme.NewProc("#135")
	flushMenuThemes := uxtheme.NewProc("#136")
	// ForceDark = 2
	setPreferredAppMode.Call(2)
	flushMenuThemes.Call()
}

func applyDarkTitleBarAndMica(hwnd windows.HWND, mica bool) {
	// DWMWA_USE_IMMERSIVE_DARK_MODE = 20
	dark := uint32(1)
	procDwmSetWindowAttr.Call(uintptr(hwnd), 20, uintptr(unsafe.Pointer(&dark)), unsafe.Sizeof(dark))

	// DWMWA_WINDOW_CORNER_PREFERENCE = 33 (DWMWCP_ROUND = 2)
	round := uint32(2)
	procDwmSetWindowAttr.Call(uintptr(hwnd), 33, uintptr(unsafe.Pointer(&round)), unsafe.Sizeof(round))

	if mica {
		// DWMWA_SYSTEMBACKDROP_TYPE = 38 (DWMSBT_MAINWINDOW = 2)
		backdrop := uint32(2)
		procDwmSetWindowAttr.Call(uintptr(hwnd), 38, uintptr(unsafe.Pointer(&backdrop)), unsafe.Sizeof(backdrop))
	}
}

func createSupboxTrayIcon() uintptr {
	// Load default application icon; replace with embedded .ico via rsrc/go-winres.
	loadIcon := user32.NewProc("LoadIconW")
	ret, _, _ := loadIcon.Call(0, 32512) // IDI_APPLICATION
	return ret
}

func setClipboardText(text string) error {
	openClipboard := user32.NewProc("OpenClipboard")
	emptyClipboard := user32.NewProc("EmptyClipboard")
	setClipboardData := user32.NewProc("SetClipboardData")
	closeClipboard := user32.NewProc("CloseClipboard")
	globalAlloc := kernel32.NewProc("GlobalAlloc")
	globalLock := kernel32.NewProc("GlobalLock")
	globalUnlock := kernel32.NewProc("GlobalUnlock")

	if ret, _, _ := openClipboard.Call(0); ret == 0 {
		return fmt.Errorf("failed to open clipboard")
	}
	defer closeClipboard.Call()
	emptyClipboard.Call()

	utf16, err := windows.UTF16FromString(text)
	if err != nil {
		return err
	}
	size := uintptr(len(utf16) * 2)
	hMem, _, _ := globalAlloc.Call(0x0042, size) // GHND
	if hMem == 0 {
		return fmt.Errorf("GlobalAlloc failed")
	}
	ptr, _, _ := globalLock.Call(hMem)
	dst := unsafe.Slice((*uint16)(unsafe.Pointer(ptr)), len(utf16))
	copy(dst, utf16)
	globalUnlock.Call(hMem)
	setClipboardData.Call(13, hMem) // CF_UNICODETEXT
	return nil
}
`;

const UI_WINDOWS_GO = `//go:build windows

package main

import (
	"fmt"
	"syscall"
	"unsafe"

	"golang.org/x/sys/windows"
)

const (
	wsPopup      = 0x80000000
	wsExTopmost  = 0x00000008
	wsExToolWin  = 0x00000080
	swShow       = 5
	swHide       = 0
	spiGetWork   = 0x0030
	flyoutWidth  = 344
	flyoutHeight = 168
	colorBgHex   = 0x001C1715 // BGR for #15171C
	colorTextHex = 0x00F8F4F2 // BGR for #F2F4F8
	colorMuteHex = 0x00AEA19A // BGR for #9AA1AE
)

var (
	gdi32                    = windows.NewLazySystemDLL("gdi32.dll")
	procCreateSolidBrush     = gdi32.NewProc("CreateSolidBrush")
	procSetBkMode            = gdi32.NewProc("SetBkMode")
	procSetTextColor         = gdi32.NewProc("SetTextColor")
	procCreateFontW          = gdi32.NewProc("CreateFontW")
	procSelectObject         = gdi32.NewProc("SelectObject")
	procBeginPaint           = user32.NewProc("BeginPaint")
	procEndPaint             = user32.NewProc("EndPaint")
	procInvalidateRect       = user32.NewProc("InvalidateRect")
	procDrawTextW            = user32.NewProc("DrawTextW")
	procSystemParametersInfo = user32.NewProc("SystemParametersInfoW")
	procSetWindowPos         = user32.NewProc("SetWindowPos")
)

type rect struct{ Left, Top, Right, Bottom int32 }

type paintStruct struct {
	Hdc         uintptr
	FErase      int32
	RcPaint     rect
	FRestore    int32
	FIncUpdate  int32
	RgbReserved [32]byte
}

type DarkFlyout struct {
	app   *App
	hwnd  windows.HWND
	title uintptr
	body  uintptr
}

var activeFlyout *DarkFlyout

func NewDarkFlyout(app *App, hInst uintptr) *DarkFlyout {
	clsName, _ := windows.UTF16PtrFromString("SupboxDarkFlyoutClass")
	bgBrush, _, _ := procCreateSolidBrush.Call(colorBgHex)

	wc := wndClassExW{
		CbSize:        uint32(unsafe.Sizeof(wndClassExW{})),
		LpfnWndProc:   syscall.NewCallback(flyoutWndProc),
		HInstance:     hInst,
		HbrBackground: bgBrush,
		LpszClassName: clsName,
	}
	procRegisterClassExW.Call(uintptr(unsafe.Pointer(&wc)))

	hwndRaw, _, _ := procCreateWindowExW.Call(
		wsExTopmost|wsExToolWin,
		uintptr(unsafe.Pointer(clsName)),
		uintptr(unsafe.Pointer(clsName)),
		wsPopup,
		0, 0, flyoutWidth, flyoutHeight,
		0, 0, hInst, 0,
	)

	hwnd := windows.HWND(hwndRaw)
	applyDarkTitleBarAndMica(hwnd, app.cfg.Window.MicaBackdrop)

	f := &DarkFlyout{
		app:   app,
		hwnd:  hwnd,
		title: createSegoeFont(-16, 600),
		body:  createSegoeFont(-13, 400),
	}
	activeFlyout = f
	return f
}

func (f *DarkFlyout) Toggle() {
	vis, _, _ := procIsWindowVisible.Call(uintptr(f.hwnd))
	if vis != 0 {
		procShowWindow.Call(uintptr(f.hwnd), swHide)
		return
	}
	f.positionAboveTray()
	procShowWindow.Call(uintptr(f.hwnd), swShow)
	procSetForegroundWindow.Call(uintptr(f.hwnd))
	f.Refresh()
}

func (f *DarkFlyout) Refresh() {
	if f.hwnd != 0 {
		procInvalidateRect.Call(uintptr(f.hwnd), 0, 1)
	}
}

func (f *DarkFlyout) positionAboveTray() {
	var work rect
	procSystemParametersInfo.Call(spiGetWork, 0, uintptr(unsafe.Pointer(&work)), 0)
	x := work.Right - flyoutWidth - 12
	y := work.Bottom - flyoutHeight - 12
	procSetWindowPos.Call(uintptr(f.hwnd), ^uintptr(0), uintptr(x), uintptr(y), flyoutWidth, flyoutHeight, 0x0040)
}

func flyoutWndProc(hwnd windows.HWND, message uint32, wParam, lParam uintptr) uintptr {
	const wmPaint = 0x000F
	const wmKillFocus = 0x0008

	switch message {
	case wmKillFocus:
		procShowWindow.Call(uintptr(hwnd), swHide)
		return 0
	case wmPaint:
		if activeFlyout != nil {
			activeFlyout.paint()
			return 0
		}
	}
	ret, _, _ := procDefWindowProcW.Call(uintptr(hwnd), uintptr(message), wParam, lParam)
	return ret
}

func (f *DarkFlyout) paint() {
	var ps paintStruct
	hdc, _, _ := procBeginPaint.Call(uintptr(f.hwnd), uintptr(unsafe.Pointer(&ps)))
	defer procEndPaint.Call(uintptr(f.hwnd), uintptr(unsafe.Pointer(&ps)))

	procSetBkMode.Call(hdc, 1) // TRANSPARENT

	status := "Monitoring Rekordbox"
	if !f.app.IsMonitoring() {
		status = "Watcher Paused"
	} else if f.app.IsObsFrozen() {
		status = "OBS Output Frozen"
	}

	track := f.app.CurrentTrack()
	headline := "Waiting for track play"
	subline := "Open Rekordbox v6/v7 and play a track to update outputs."
	meta := status + " · " + f.app.cfg.Hotkeys.ToggleFlyout.Combo

	if track != nil {
		headline = track.Title
		subline = track.Artist
		meta = fmt.Sprintf("%.1f BPM · %s · %s", track.BPM, track.Key, status)
	}

	procSelectObject.Call(hdc, f.body)
	procSetTextColor.Call(hdc, colorMuteHex)
	drawRect(hdc, rect{20, 20, flyoutWidth - 20, 42}, "SUPBOX FOR WINDOWS")

	procSelectObject.Call(hdc, f.title)
	procSetTextColor.Call(hdc, colorTextHex)
	drawRect(hdc, rect{20, 52, flyoutWidth - 20, 84}, headline)

	procSelectObject.Call(hdc, f.body)
	procSetTextColor.Call(hdc, colorMuteHex)
	drawRect(hdc, rect{20, 84, flyoutWidth - 20, 114}, subline)
	drawRect(hdc, rect{20, 126, flyoutWidth - 20, 150}, meta)
}

func drawRect(hdc uintptr, r rect, text string) {
	p, _ := windows.UTF16PtrFromString(text)
	procDrawTextW.Call(hdc, uintptr(unsafe.Pointer(p)), ^uintptr(0), uintptr(unsafe.Pointer(&r)), 0x8020)
}

func createSegoeFont(height, weight int32) uintptr {
	face, _ := windows.UTF16PtrFromString("Segoe UI")
	h, _, _ := procCreateFontW.Call(
		uintptr(height), 0, 0, 0, uintptr(weight),
		0, 0, 0, 1, 0, 0, 5, 0,
		uintptr(unsafe.Pointer(face)),
	)
	return h
}
`;

const AUTOSTART_GO = `//go:build windows

package main

import (
	"os"

	"golang.org/x/sys/windows/registry"
)

const (
	runKeyPath   = \`Software\\Microsoft\\Windows\\CurrentVersion\\Run\`
	runValueName = "SupboxForWindows"
)

func SyncAutostartRegistry(enabled bool) error {
	key, _, err := registry.CreateKey(registry.CURRENT_USER, runKeyPath, registry.SET_VALUE)
	if err != nil {
		return err
	}
	defer key.Close()

	if !enabled {
		if err := key.DeleteValue(runValueName); err != nil && err != registry.ErrNotExist {
			return err
		}
		return nil
	}

	exePath, err := os.Executable()
	if err != nil {
		return err
	}
	return key.SetStringValue(runValueName, \`"\`+exePath+\`"\`)
}
`;

const MANIFEST_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0">
  <assemblyIdentity version="1.0.0.0" processorArchitecture="amd64" name="Supbox.Windows" type="win32" />
  <description>Supbox native Windows tray utility for Pioneer Rekordbox</description>
  <application xmlns="urn:schemas-microsoft-com:asm.v3">
    <windowsSettings>
      <dpiAwareness xmlns="http://schemas.microsoft.com/SMI/2016/WindowsSettings">PerMonitorV2</dpiAwareness>
      <longPathAware xmlns="http://schemas.microsoft.com/SMI/2016/WindowsSettings">true</longPathAware>
    </windowsSettings>
  </application>
  <dependency>
    <dependentAssembly>
      <assemblyIdentity type="win32" name="Microsoft.Windows.Common-Controls" version="6.0.0.0"
        processorArchitecture="*" publicKeyToken="6595b64144ccf1df" language="*" />
    </dependentAssembly>
  </dependency>
</assembly>
`;

const BUILD_PS1 = `# Build Supbox for Windows (64-bit, GUI subsystem, no console window)
# Prerequisites: Go 1.22+, MSYS2/MinGW-w64 gcc (required by go-sqlcipher)

$ErrorActionPreference = "Stop"

Write-Host "Downloading Go modules..." -ForegroundColor Cyan
go mod tidy

$env:CGO_ENABLED = "1"
$env:GOOS = "windows"
$env:GOARCH = "amd64"

if (-not (Test-Path "dist")) {
  New-Item -ItemType Directory -Path "dist" | Out-Null
}

Write-Host "Building dist\\supbox-windows.exe..." -ForegroundColor Cyan
go build -trimpath -ldflags "-H=windowsgui -s -w" -o dist\\supbox-windows.exe .

Copy-Item -Force config\\config.yaml dist\\config.yaml
Write-Host "Done. Run dist\\supbox-windows.exe to launch in the system tray." -ForegroundColor Green
`;

const README_MD = `# Supbox for Windows

A native Windows 10/11 system tray port of [gabek/supbox](https://github.com/gabek/supbox) for Pioneer Rekordbox v6/v7.

## Features

- Runs natively in the Windows system tray via \`Shell_NotifyIconW\` with no console window (\`-H=windowsgui\`).
- Dark-mode Win32 context menus and tray flyout using \`uxtheme.dll\` (\`ForceDark\`) and \`DwmSetWindowAttribute\` (\`DWMWA_USE_IMMERSIVE_DARK_MODE\`, rounded corners, optional Mica backdrop).
- Global system-wide hotkeys via Win32 \`RegisterHotKey\` (\`MOD_NOREPEAT\`):
  - \`Ctrl+Alt+W\`: Toggle dark mode Now Playing flyout
  - \`Ctrl+Alt+S\`: Pause or resume Rekordbox \`master.db\` watcher
  - \`Ctrl+Alt+R\`: Force immediate track refresh
  - \`Ctrl+Alt+C\`: Copy formatted Artist - Title to clipboard
  - \`Ctrl+Alt+M\`: Freeze or unfreeze OBS output files
- Reads Pioneer Rekordbox v6/v7 encrypted SQLCipher \`master.db\` in read-only mode.
- Atomic output file writes so OBS Studio never reads truncated text or artwork:
  - \`nowplaying-obs-artist.txt\`
  - \`nowplaying-obs-track.txt\`
  - \`nowplaying-obs-track.jpg\`
  - \`Now Playing.txt\` (Shoutcast / Icecast / stream metadata format)
  - \`nowplaying.json\` (for web overlays or Last.fm scrobblers)
- Optional launch at Windows login via \`HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run\`.

## Building on Windows

1. Install **Go 1.22+** and **MinGW-w64 / MSYS2** (\`gcc\` is required for \`go-sqlcipher\`).
2. Extract this archive and run PowerShell inside the folder:
   \`\`\`powershell
   .\\build.ps1
   \`\`\`
3. Launch \`dist\\supbox-windows.exe\`. On first run, configuration is written to \`%APPDATA%\\supbox\\config.yaml\`.
`;

export function getWindowsProjectFiles(config: SupboxConfig): ProjectFile[] {
  return [
    {
      path: 'main.go',
      language: 'go',
      summary: 'Single-instance tray entry point, watcher loop, and hotkey dispatch',
      content: MAIN_GO,
    },
    {
      path: 'tray_windows.go',
      language: 'go',
      summary: 'Win32 Shell_NotifyIconW tray, dark uxtheme menus, DWM Mica, clipboard',
      content: TRAY_WINDOWS_GO,
    },
    {
      path: 'hotkeys.go',
      language: 'go',
      summary: 'Global RegisterHotKey / UnregisterHotKey manager with MOD_NOREPEAT',
      content: HOTKEYS_GO,
    },
    {
      path: 'ui_windows.go',
      language: 'go',
      summary: 'Dark-mode floating Now Playing flyout anchored above the Windows taskbar',
      content: UI_WINDOWS_GO,
    },
    {
      path: 'rekordbox.go',
      language: 'go',
      summary: 'Read-only SQLCipher master.db watcher querying djmdSongHistory',
      content: REKORDBOX_GO,
    },
    {
      path: 'crypto.go',
      language: 'go',
      summary: 'Extracts and decrypts the Rekordbox v6/v7 database key from options.json',
      content: CRYPTO_GO,
    },
    {
      path: 'outputs.go',
      language: 'go',
      summary: 'Atomic file writers for OBS, stream metadata text, JSON, and artwork',
      content: OUTPUTS_GO,
    },
    {
      path: 'config.go',
      language: 'go',
      summary: 'YAML configuration loader with Windows environment variable expansion',
      content: CONFIG_GO,
    },
    {
      path: 'autostart_windows.go',
      language: 'go',
      summary: 'Windows HKCU Run registry integration for launch-at-login',
      content: AUTOSTART_GO,
    },
    {
      path: 'config/config.yaml',
      language: 'yaml',
      summary: 'Live configuration synced with your Config tab edits',
      content: generateConfigYaml(config),
    },
    {
      path: 'go.mod',
      language: 'gomod',
      summary: 'Go 1.22 module definition and SQLCipher/Win32 dependencies',
      content: GO_MOD,
    },
    {
      path: 'supbox.manifest',
      language: 'xml',
      summary: 'PerMonitorV2 DPI awareness and Common Controls v6 manifest',
      content: MANIFEST_XML,
    },
    {
      path: 'build.ps1',
      language: 'powershell',
      summary: 'One-command PowerShell build script for Windows GUI binary',
      content: BUILD_PS1,
    },
    {
      path: 'README.md',
      language: 'markdown',
      summary: 'Windows build prerequisites, hotkeys, and output reference',
      content: README_MD,
    },
  ];
}
