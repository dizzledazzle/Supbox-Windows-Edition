import { Check, Copy, SkipForward, Snowflake } from 'lucide-react';
import { useState } from 'react';
import { formatTemplate, generateJsonOutput } from '../data/tracks';
import { SupboxConfig, Track } from '../types';

interface OutputsViewProps {
  currentTrack: Track;
  obsTrack: Track;
  config: SupboxConfig;
  obsFrozen: boolean;
  onNextTrack: () => void;
  onToggleObsFreeze: () => void;
}

export function OutputsView({
  currentTrack,
  obsTrack,
  config,
  obsFrozen,
  onNextTrack,
  onToggleObsFreeze,
}: OutputsViewProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const streamText = formatTemplate(config.streamFormat, currentTrack);
  const clipboardText = formatTemplate(config.clipboardFormat, currentTrack);
  const jsonPayload = generateJsonOutput(currentTrack, obsFrozen);

  const copyValue = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      setCopiedKey(null);
    }
  };

  return (
    <div className="space-y-10">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-2 max-w-2xl">
          <h1 className="text-3xl font-semibold tracking-tight text-[#F2F4F8]">
            Generated output files
          </h1>
          <p className="text-[15px] leading-relaxed text-[#9AA1AE]">
            Atomic writes to <span className="font-mono text-[#E2E6EE]">{config.outputDir}</span> keep
            OBS Studio, Icecast/Shoutcast encoders, and JSON scrobblers synced without flicker.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            onClick={onToggleObsFreeze}
            className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              obsFrozen
                ? 'border-[#4CC2FF]/50 bg-[#4CC2FF]/15 text-[#4CC2FF]'
                : 'border-white/10 bg-[#1C1F26] text-[#F2F4F8] hover:bg-[#252933]'
            }`}
          >
            <Snowflake className="w-4 h-4" />
            {obsFrozen ? 'Unfreeze OBS' : 'Freeze OBS'}
          </button>
          <button
            onClick={onNextTrack}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#0E0F12] bg-[#4CC2FF] hover:bg-[#6ECEFF] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <SkipForward className="w-4 h-4" />
            Switch deck track
          </button>
        </div>
      </div>

      {/* Live OBS Studio Overlay Preview */}
      <section className="rounded-xl border border-white/10 bg-[#121419] p-6 sm:p-8 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <h2 className="text-base font-semibold text-[#F2F4F8]">
              OBS lower-third source preview
            </h2>
            <p className="text-xs text-[#9AA1AE]">
              Reads {config.obsArtistFile}, {config.obsTrackFile}, and {config.obsArtworkFile}
            </p>
          </div>
          <span className={`text-xs font-medium ${obsFrozen ? 'text-[#4CC2FF]' : 'text-[#4ADE80]'}`}>
            {obsFrozen ? `Frozen on ${obsTrack.title}` : 'Live sync active'}
          </span>
        </div>

        <div className="relative flex items-center justify-between rounded-lg border border-white/8 bg-[#0A0C10] p-6 sm:p-8 min-h-[168px] overflow-hidden">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_50%,rgba(76,194,255,0.08),transparent_55%)]" />
          <div className="relative z-10 flex items-center gap-5">
            <img
              src={obsTrack.artworkUrl}
              alt={obsTrack.title}
              referrerPolicy="no-referrer"
              className="h-20 w-20 sm:h-24 sm:w-24 rounded-lg object-cover border border-white/12 shrink-0"
            />
            <div className="space-y-1">
              <p className="text-xs font-medium tracking-wide text-[#9AA1AE]">
                Now playing
              </p>
              <p className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#F2F4F8]">
                {obsTrack.title}
              </p>
              <p className="text-base text-[#C8CFD9]">
                {obsTrack.artist}
              </p>
            </div>
          </div>

          <div className="relative z-10 hidden sm:block text-right font-mono tabular-nums text-xs text-[#9AA1AE] space-y-1">
            <div>{obsTrack.bpm.toFixed(1)} BPM · {obsTrack.key}</div>
            <div>{obsTrack.label}</div>
          </div>
        </div>
      </section>

      {/* Output Files Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div className="space-y-6">
          <FilePreviewRow
            filename={config.obsArtistFile}
            enabled={config.obsEnabled}
            subtitle={obsFrozen ? 'OBS text source (held by Freeze OBS)' : 'OBS text source'}
            value={obsTrack.artist}
            copied={copiedKey === 'artist'}
            onCopy={() => copyValue('artist', obsTrack.artist)}
          />
          <FilePreviewRow
            filename={config.obsTrackFile}
            enabled={config.obsEnabled}
            subtitle={obsFrozen ? 'OBS text source (held by Freeze OBS)' : 'OBS text source'}
            value={obsTrack.title}
            copied={copiedKey === 'track'}
            onCopy={() => copyValue('track', obsTrack.title)}
          />
          <FilePreviewRow
            filename={config.streamFile}
            enabled={config.streamEnabled}
            subtitle="Shoutcast / Icecast / BUTT metadata file"
            value={streamText}
            copied={copiedKey === 'stream'}
            onCopy={() => copyValue('stream', streamText)}
          />
          <FilePreviewRow
            filename="Windows Clipboard"
            enabled={config.clipboardEnabled}
            subtitle="Written on track change (or via copy hotkey)"
            value={clipboardText}
            copied={copiedKey === 'clip'}
            onCopy={() => copyValue('clip', clipboardText)}
          />
        </div>

        {/* JSON Export */}
        <section className="rounded-xl border border-white/10 bg-[#121419] flex flex-col">
          <div className="flex items-center justify-between gap-4 border-b border-white/8 px-5 py-3.5">
            <div className="min-w-0">
              <p className="text-sm font-mono text-[#F2F4F8] truncate">
                {config.jsonFile}
              </p>
              <p className="text-xs text-[#9AA1AE]">
                {config.jsonEnabled ? 'Enabled · Web overlays & scrobblers' : 'Disabled in config.yaml'}
              </p>
            </div>
            <button
              onClick={() => copyValue('json', jsonPayload)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-white/10 bg-[#1A1D24] hover:bg-[#232730] text-[#E5E9F0] whitespace-nowrap shrink-0"
            >
              {copiedKey === 'json' ? <Check className="w-3.5 h-3.5 text-[#4ADE80]" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedKey === 'json' ? 'Copied' : 'Copy'}
            </button>
          </div>
          <pre className="p-5 text-xs leading-relaxed font-mono tabular-nums text-[#C9D4E3] overflow-x-auto flex-1">
            {jsonPayload}
          </pre>
        </section>
      </div>
    </div>
  );
}

function FilePreviewRow({
  filename,
  subtitle,
  value,
  enabled,
  copied,
  onCopy,
}: {
  filename: string;
  subtitle: string;
  value: string;
  enabled: boolean;
  copied: boolean;
  onCopy: () => void;
}) {
  return (
    <div className="border-b border-white/8 pb-5 space-y-2.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-mono text-sm text-[#F2F4F8] truncate">{filename}</span>
            {!enabled && <span className="text-xs text-[#9AA1AE]">Disabled</span>}
          </div>
          <p className="text-xs text-[#9AA1AE]">{subtitle}</p>
        </div>
        <button
          onClick={onCopy}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border border-white/10 bg-[#15171C] hover:bg-[#1E222A] text-[#E5E9F0] whitespace-nowrap shrink-0"
        >
          {copied ? <Check className="w-3 h-3 text-[#4ADE80]" /> : <Copy className="w-3 h-3" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <div className="rounded-lg bg-[#15171C] border border-white/8 px-3.5 py-2.5 font-mono text-[13px] text-[#E8ECF2] truncate">
        {value}
      </div>
    </div>
  );
}
