import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Film, Loader2, Pause, Play, RotateCcw, Share2, Volume2 } from "lucide-react";
import type { GeneratedClip } from "../types/voice";
import {
  downloadBlankVideoFromWavUrl,
  formatDuration,
  triggerWavDownload,
} from "../utils/audio";

interface AudioPlayerDeckProps {
  clip: GeneratedClip | null;
  isGenerating: boolean;
  onRegenerate?: () => void;
  onShare?: (clip: GeneratedClip) => void;
  onVideoExported?: () => void;
  runQueuedTask?: <T>(label: string, fn: () => Promise<T>) => Promise<T>;
}

const SPEED_OPTIONS = [0.85, 1, 1.15, 1.25];
const BAR_COUNT = 52;

export function AudioPlayerDeck({
  clip,
  isGenerating,
  onRegenerate,
  onShare,
  onVideoExported,
  runQueuedTask,
}: AudioPlayerDeckProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceConnectedRef = useRef(false);
  const rafRef = useRef<number | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isExportingVideo, setIsExportingVideo] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [liveLevels, setLiveLevels] = useState<number[]>(() =>
    new Array(BAR_COUNT).fill(0)
  );

  // Deterministic static waveform silhouette seeded from clip ID
  const baseBars = useMemo(() => {
    const seedStr = clip?.id || "codka-default";
    let hash = 2166136261;
    for (let i = 0; i < seedStr.length; i++) {
      hash ^= seedStr.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return Array.from({ length: BAR_COUNT }, (_, idx) => {
      const x = Math.sin(idx * 0.45 + (hash % 17)) * 0.5 + 0.5;
      const y = Math.cos(idx * 0.23 + ((hash >> 4) % 13)) * 0.5 + 0.5;
      return Math.round(22 + (x * 0.6 + y * 0.4) * 68);
    });
  }, [clip?.id]);

  // Reset player state whenever a new audio URL arrives
  useEffect(() => {
    const audio = audioRef.current;
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setLiveLevels(new Array(BAR_COUNT).fill(0));
    if (audio && clip?.audioUrl) {
      audio.load();
      audio.playbackRate = playbackRate;
    }
  }, [clip?.audioUrl]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  // Real-time Web Audio Analyser loop while playing
  useEffect(() => {
    if (!isPlaying) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    const analyser = analyserRef.current;
    if (!analyser) return;

    const bufferLength = analyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);

    const tick = () => {
      analyser.getByteFrequencyData(dataArray);
      const next: number[] = [];
      const step = Math.max(1, Math.floor(bufferLength / BAR_COUNT));
      for (let i = 0; i < BAR_COUNT; i++) {
        const val = dataArray[Math.min(bufferLength - 1, i * step)] || 0;
        next.push(Math.round((val / 255) * 100));
      }
      setLiveLevels(next);
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [isPlaying]);

  const ensureAnalyser = () => {
    const audio = audioRef.current;
    if (!audio || sourceConnectedRef.current) return;

    try {
      const AudioContextClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioContextClass) return;

      const ctx = new AudioContextClass();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.78;

      const source = ctx.createMediaElementSource(audio);
      source.connect(analyser);
      analyser.connect(ctx.destination);

      audioCtxRef.current = ctx;
      analyserRef.current = analyser;
      sourceConnectedRef.current = true;
    } catch {
      // Fallback to static progress waveform if Web Audio node wiring is unavailable
    }
  };

  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio || !clip?.audioUrl) return;

    ensureAnalyser();
    if (audioCtxRef.current?.state === "suspended") {
      try {
        await audioCtxRef.current.resume();
      } catch {
        // Ignore resume failure
      }
    }

    if (audio.paused) {
      try {
        await audio.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    } else {
      audio.pause();
      setIsPlaying(false);
    }
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    const audio = audioRef.current;
    if (!audio || !duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    audio.currentTime = ratio * duration;
    setCurrentTime(audio.currentTime);
  };

  const getClipSlug = () => {
    if (!clip) return "soomaali";
    return (
      clip.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 32) || "soomaali"
    );
  };

  const handleDownload = () => {
    if (!clip?.audioUrl) return;
    triggerWavDownload(clip.audioUrl, `nolan-${getClipSlug()}.wav`);
  };

  const handleDownloadVideo = async () => {
    if (!clip?.audioUrl || isExportingVideo) return;
    setExportError(null);
    setIsExportingVideo(true);
    try {
      const execExport = () =>
        downloadBlankVideoFromWavUrl(
          clip.audioUrl!,
          `nolan-${getClipSlug()}.mp4`
        );
      if (runQueuedTask) {
        await runQueuedTask("Soo saarista Video MP4 (saf xaddidan)...", execExport);
      } else {
        await execExport();
      }
      onVideoExported?.();
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : "Video-ga lama samayn karin."
      );
    } finally {
      setIsExportingVideo(false);
    }
  };

  if (isGenerating) {
    return (
      <div className="border-t border-slate-200 bg-slate-50/70 px-6 py-5">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-lg bg-slate-200 animate-pulse shrink-0" />
            <div className="space-y-2">
              <div className="h-3.5 w-44 rounded bg-slate-200 animate-pulse" />
              <div className="h-3 w-64 rounded bg-slate-200 animate-pulse" />
            </div>
          </div>
          <span className="text-xs font-medium text-teal-800 whitespace-nowrap">
            Codka waa la diyaarinayaa...
          </span>
        </div>
        <div className="mt-4 flex items-center gap-1 h-10">
          {Array.from({ length: 40 }).map((_, idx) => (
            <div
              key={idx}
              className="flex-1 rounded-sm bg-slate-200 animate-pulse"
              style={{ height: `${25 + ((idx * 19) % 60)}%` }}
            />
          ))}
        </div>
      </div>
    );
  }

  if (!clip?.audioUrl) {
    return (
      <div className="border-t border-slate-200 bg-slate-50/60 px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 text-slate-600">
          <div className="h-10 w-10 rounded-lg border border-slate-200 bg-white flex items-center justify-center shrink-0">
            <Volume2 className="h-4 w-4 text-slate-400" />
          </div>
          <div>
            <p className="text-sm font-medium text-slate-800">
              Dhageysiga codka diyaar ayuu ku yahay halkan
            </p>
            <p className="text-xs text-slate-500">
              Qor qoraal Soomaali ah oo guji &ldquo;Samee Codka&rdquo; si aad u dhageysato ama u degsato WAV.
            </p>
          </div>
        </div>
        <div className="text-xs font-mono tabular-nums text-slate-400 whitespace-nowrap">
          24 kHz · 16-bit WAV · Mono
        </div>
      </div>
    );
  }

  const progress = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div className="border-t border-slate-200 bg-white px-6 py-5">
      <audio
        ref={audioRef}
        src={clip.audioUrl}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const el = e.currentTarget;
          if (Number.isFinite(el.duration)) {
            setDuration(el.duration);
          }
        }}
        onTimeUpdate={(e) => {
          setCurrentTime(e.currentTarget.currentTime);
        }}
        onEnded={() => {
          setIsPlaying(false);
          setLiveLevels(new Array(BAR_COUNT).fill(0));
        }}
        onPause={() => setIsPlaying(false)}
        onPlay={() => setIsPlaying(true)}
      />

      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-slate-900 truncate">
            {clip.title}
          </h3>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-0.5">
            <span>{clip.styleLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">24 kHz WAV</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {clip.modelUsed === "gemini-3.8-flash-tts" ? "Tayo Sare" : "Degdeg ah"}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div
            className="flex items-center bg-slate-100 rounded-lg p-0.5"
            role="group"
            aria-label="Xawaaraha codka"
          >
            {SPEED_OPTIONS.map((rate) => (
              <button
                key={rate}
                type="button"
                onClick={() => setPlaybackRate(rate)}
                className={`px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  playbackRate === rate
                    ? "bg-white text-slate-900 shadow-xs font-semibold"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {rate}x
              </button>
            ))}
          </div>

          {onRegenerate && (
            <button
              type="button"
              onClick={onRegenerate}
              title="Dib u samee codka"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Ku Celi</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>WAV</span>
          </button>

          {onShare && (
            <button
              type="button"
              onClick={() => onShare(clip)}
              title="La wadaag codkan & link-ga Nolan"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Share2 className="h-3.5 w-3.5" />
              <span>La Wadaag</span>
            </button>
          )}

          <button
            type="button"
            disabled={isExportingVideo}
            onClick={handleDownloadVideo}
            title="Soo degso video madhan oo codka kaliya ku jiro (MP4)"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isExportingVideo ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Film className="h-3.5 w-3.5" />
            )}
            <span>{isExportingVideo ? "Diyaarinaya..." : "Soo Degso Video"}</span>
          </button>
        </div>
      </div>

      {exportError && (
        <p role="alert" className="text-xs text-rose-700 mb-3">
          {exportError}
        </p>
      )}

      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={togglePlay}
          aria-label={isPlaying ? "Jooji codka" : "Daar codka"}
          className="h-11 w-11 rounded-lg bg-teal-700 hover:bg-teal-800 text-white flex items-center justify-center transition-colors shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
        >
          {isPlaying ? (
            <Pause className="h-5 w-5" />
          ) : (
            <Play className="h-5 w-5 ml-0.5" />
          )}
        </button>

        <div
          className="flex-1 h-12 flex items-center gap-[3px] cursor-pointer select-none"
          onClick={handleSeek}
          role="slider"
          aria-label="Halkii uu marayo codka"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(currentTime)}
          tabIndex={0}
          onKeyDown={(e) => {
            const audio = audioRef.current;
            if (!audio || !duration) return;
            if (e.key === "ArrowRight") {
              audio.currentTime = Math.min(duration, audio.currentTime + 3);
            } else if (e.key === "ArrowLeft") {
              audio.currentTime = Math.max(0, audio.currentTime - 3);
            }
          }}
        >
          {baseBars.map((baseHeight, index) => {
            const barPercent = ((index + 1) / BAR_COUNT) * 100;
            const isPlayed = barPercent <= progress;
            const liveBoost = isPlaying ? (liveLevels[index] || 0) * 0.45 : 0;
            const finalHeight = Math.min(100, Math.max(16, baseHeight * 0.65 + liveBoost));

            return (
              <div
                key={index}
                className={`flex-1 rounded-xs transition-colors duration-100 ${
                  isPlayed ? "bg-teal-700" : "bg-slate-200 hover:bg-slate-300"
                }`}
                style={{ height: `${finalHeight}%` }}
              />
            );
          })}
        </div>

        <div className="text-xs font-mono tabular-nums text-slate-600 whitespace-nowrap shrink-0">
          <span>{formatDuration(currentTime)}</span>
          <span className="text-slate-400 mx-1">/</span>
          <span className="text-slate-500">{formatDuration(duration)}</span>
        </div>
      </div>
    </div>
  );
}
