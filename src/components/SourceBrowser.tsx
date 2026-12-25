import { Check, Copy, Download, FileCode2, FolderArchive } from 'lucide-react';
import { useState } from 'react';
import { ProjectFile } from '../types';

interface SourceBrowserProps {
  files: ProjectFile[];
  onDownloadZip: () => void;
  downloadingZip: boolean;
}

export function SourceBrowser({
  files,
  onDownloadZip,
  downloadingZip,
}: SourceBrowserProps) {
  const [selectedPath, setSelectedPath] = useState(files[0]?.path ?? 'main.go');
  const [copied, setCopied] = useState(false);

  const activeFile = files.find((f) => f.path === selectedPath) ?? files[0];
  const lines = activeFile.content.split('\n');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  const handleDownloadSingle = () => {
    const blob = new Blob([activeFile.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeFile.path.split('/').pop() ?? activeFile.path;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-2 max-w-2xl">
          <h1 className="text-3xl font-semibold tracking-tight text-[#F2F4F8]">
            Native Windows Go source project
          </h1>
          <p className="text-[15px] leading-relaxed text-[#9AA1AE]">
            Complete buildable Go 1.22 repository using Win32 <span className="font-mono text-[#E2E6EE]">Shell_NotifyIconW</span>,
            <span className="font-mono text-[#E2E6EE]"> RegisterHotKey</span>, dark <span className="font-mono text-[#E2E6EE]">uxtheme.dll</span> menus,
            and <span className="font-mono text-[#E2E6EE]">go-sqlcipher</span>. Run <span className="font-mono text-[#E2E6EE]">.\build.ps1</span> on Windows to compile.
          </p>
        </div>

        <button
          onClick={onDownloadZip}
          disabled={downloadingZip}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#0E0F12] bg-[#4CC2FF] hover:bg-[#6ECEFF] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <FolderArchive className="w-4 h-4" />
          {downloadingZip ? 'Packaging…' : 'Download project ZIP'}
        </button>
      </div>

      {/* File tree + Code viewer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 rounded-xl border border-white/10 bg-[#121419] overflow-hidden min-h-[600px]">
        {/* File List */}
        <aside className="lg:col-span-4 xl:col-span-3 border-b lg:border-b-0 lg:border-r border-white/8 bg-[#101216] p-3">
          <div className="px-2.5 pb-2.5 pt-1 text-xs font-medium text-[#9AA1AE] border-b border-white/8 mb-2">
            supbox-windows · {files.length} files
          </div>
          <nav className="space-y-0.5 max-h-[300px] lg:max-h-[640px] overflow-y-auto" aria-label="Windows source files">
            {files.map((file) => {
              const active = file.path === activeFile.path;
              return (
                <button
                  key={file.path}
                  onClick={() => {
                    setSelectedPath(file.path);
                    setCopied(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-md text-left transition-colors ${
                    active
                      ? 'bg-[#1D222C] text-[#F2F4F8]'
                      : 'text-[#9AA1AE] hover:bg-white/4 hover:text-[#E5E9F0]'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <FileCode2 className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-[#4CC2FF]' : 'opacity-60'}`} />
                    <span className="font-mono text-xs truncate">{file.path}</span>
                  </span>
                  <span className="font-mono tabular-nums text-[10px] opacity-60 shrink-0">
                    {file.content.split('\n').length}
                  </span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Code Pane */}
        <div className="lg:col-span-8 xl:col-span-9 flex flex-col min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/8 px-5 py-3.5 bg-[#14171D]">
            <div className="min-w-0">
              <p className="font-mono text-sm text-[#F2F4F8] truncate">{activeFile.path}</p>
              <p className="text-xs text-[#9AA1AE] truncate">{activeFile.summary}</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-white/10 bg-[#1A1D24] hover:bg-[#232730] text-[#E5E9F0] whitespace-nowrap"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-[#4ADE80]" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy file'}
              </button>
              <button
                onClick={handleDownloadSingle}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-white/10 bg-[#1A1D24] hover:bg-[#232730] text-[#E5E9F0] whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Save
              </button>
            </div>
          </div>

          <div className="overflow-auto max-h-[640px] flex-1 bg-[#0E1014]">
            <table className="w-full border-collapse font-mono text-[12.5px] leading-6">
              <tbody>
                {lines.map((line, idx) => (
                  <tr key={idx} className="hover:bg-white/[0.025]">
                    <td className="select-none text-right pr-4 pl-4 text-[#555D6D] tabular-nums w-12 align-top">
                      {idx + 1}
                    </td>
                    <td className={`pr-6 whitespace-pre ${lineColorClass(line, activeFile.language)}`}>
                      {line || ' '}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Build steps */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 border-t border-white/8 pt-6 text-sm">
        <div className="space-y-1.5">
          <p className="font-semibold text-[#F2F4F8]">1. Install prerequisites</p>
          <p className="text-xs leading-relaxed text-[#9AA1AE]">
            Install Go 1.22+ and MinGW-w64 (MSYS2 gcc) so CGO can compile go-sqlcipher against the encrypted Rekordbox database.
          </p>
        </div>
        <div className="space-y-1.5">
          <p className="font-semibold text-[#F2F4F8]">2. Compile the tray binary</p>
          <p className="text-xs leading-relaxed text-[#9AA1AE]">
            Extract the ZIP and run <span className="font-mono text-[#E2E6EE]">.\build.ps1</span> in PowerShell. The output uses <span className="font-mono text-[#E2E6EE]">-H=windowsgui</span> so no terminal window pops up.
          </p>
        </div>
        <div className="space-y-1.5">
          <p className="font-semibold text-[#F2F4F8]">3. Launch and point OBS</p>
          <p className="text-xs leading-relaxed text-[#9AA1AE]">
            Run <span className="font-mono text-[#E2E6EE]">dist\supbox-windows.exe</span> and map OBS text/image sources to the output directory defined in config.yaml.
          </p>
        </div>
      </div>
    </div>
  );
}

function lineColorClass(line: string, lang: ProjectFile['language']): string {
  const trimmed = line.trim();
  if (
    trimmed.startsWith('//') ||
    (lang !== 'go' && lang !== 'xml' && trimmed.startsWith('#'))
  ) {
    return 'text-[#6A7689]';
  }
  if (lang === 'go' && /^(package|import|type|func|const|var|return|if|else|switch|case|for|select|defer|go)\b/.test(trimmed)) {
    return 'text-[#DCE7F7]';
  }
  if (lang === 'yaml' && /^[a-z0-9_]+:/.test(trimmed)) {
    return 'text-[#9ED8FF]';
  }
  if (lang === 'powershell' && trimmed.startsWith('Write-Host')) {
    return 'text-[#9ED8FF]';
  }
  return 'text-[#C8D0DC]';
}
