import { useMemo, useState } from "react";
import { Download, Eraser, Film, Loader2, Play, RotateCcw, Search, Trash2, Volume2 } from "lucide-react";
import type { GeneratedClip } from "../types/voice";
import { downloadBlankVideoFromWavUrl, triggerWavDownload } from "../utils/audio";

interface SavedClipsViewProps {
  clips: GeneratedClip[];
  activeClipId: string | null;
  isGenerating: boolean;
  onSelectAndPlay: (clip: GeneratedClip) => void;
  onDeleteClip: (id: string) => void;
  onClearAllClips: () => void;
  onStartWriting: () => void;
}

export function SavedClipsView({
  clips,
  activeClipId,
  isGenerating,
  onSelectAndPlay,
  onDeleteClip,
  onClearAllClips,
  onStartWriting,
}: SavedClipsViewProps) {
  const [query, setQuery] = useState("");
  const [exportingClipId, setExportingClipId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return clips;
    return clips.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.fullText.toLowerCase().includes(q) ||
        c.styleLabel.toLowerCase().includes(q)
    );
  }, [clips, query]);

  if (clips.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl px-6 py-14 text-center">
        <div className="mx-auto h-12 w-12 rounded-xl bg-slate-100 flex items-center justify-center text-slate-400 mb-4">
          <Volume2 className="h-5 w-5" />
        </div>
        <h2 className="text-base font-semibold text-slate-900">
          Kaydka codadka weli waa madhan yahay
        </h2>
        <p className="text-sm text-slate-500 max-w-md mx-auto mt-1.5">
          Marka aad qoraal Soomaali ah u beddesho cod, dhammaan codadka aad samayso waxay ku keydsanaan doonaan halkan si aad mar kale u dhageysato ama u degsato.
        </p>
        <button
          type="button"
          onClick={onStartWriting}
          className="mt-5 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors cursor-pointer"
        >
          <span>Bilow Qorista Qoraalka</span>
        </button>
      </div>
    );
  }

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Kaydka & Taariikhda Codadka
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {clips.length} cod oo la keydiyay · Guji &ldquo;Dhageyso&rdquo; ama &ldquo;Dib u Samee&rdquo; si aad u hesho WAV.
          </p>
        </div>

        <div className="flex items-center gap-2.5 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Raadi qoraal ama cod..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-teal-700"
            />
          </div>
          <button
            type="button"
            onClick={onClearAllClips}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Eraser className="h-3.5 w-3.5" />
            <span>Clear Data</span>
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="px-6 py-10 text-center text-sm text-slate-500">
          Wax cod ah lagama helin raadintaada &ldquo;{query}&rdquo;.
        </div>
      ) : (
        <div className="divide-y divide-slate-200">
          {filtered.map((clip) => {
            const isSelected = clip.id === activeClipId;
            const dateLabel = new Date(clip.createdAt).toLocaleString("so-SO", {
              month: "short",
              day: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            });

            return (
              <div
                key={clip.id}
                className={`px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4 transition-colors ${
                  isSelected ? "bg-teal-50/40" : "hover:bg-slate-50/70"
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span className="font-medium text-slate-700">
                      {clip.mode === "dialogue" ? "Wada-hadal Laba Cod" : clip.styleLabel}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{dateLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>{clip.audioUrl ? "WAV Diyaar ah" : "Qoraal Kaydsan"}</span>
                  </div>
                  <p className="text-sm font-medium text-slate-900 mt-1 line-clamp-2">
                    {clip.textPreview}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isGenerating}
                    onClick={() => onSelectAndPlay(clip)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {clip.audioUrl ? (
                      <>
                        <Play className="h-3.5 w-3.5" />
                        <span>Dhageyso</span>
                      </>
                    ) : (
                      <>
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Dib u Samee</span>
                      </>
                    )}
                  </button>

                  {clip.audioUrl && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          triggerWavDownload(clip.audioUrl!, `nolan-${clip.id}.wav`)
                        }
                        aria-label="Soo degso WAV"
                        title="Soo degso WAV"
                        className="p-2 text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors shrink-0 cursor-pointer"
                      >
                        <Download className="h-4 w-4" />
                      </button>

                      <button
                        type="button"
                        disabled={exportingClipId === clip.id}
                        onClick={async () => {
                          if (!clip.audioUrl) return;
                          setExportingClipId(clip.id);
                          try {
                            await downloadBlankVideoFromWavUrl(
                              clip.audioUrl,
                              `nolan-${clip.id}.mp4`
                            );
                          } finally {
                            setExportingClipId(null);
                          }
                        }}
                        aria-label="Soo degso Video (MP4)"
                        title="Soo degso Video (MP4)"
                        className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors shrink-0 cursor-pointer"
                      >
                        {exportingClipId === clip.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Film className="h-3.5 w-3.5" />
                        )}
                        <span>MP4</span>
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => onDeleteClip(clip.id)}
                    aria-label="Tirtir codkan"
                    className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors shrink-0 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
