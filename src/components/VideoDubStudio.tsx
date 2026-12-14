import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  Clapperboard,
  Clock,
  Download,
  Film,
  Languages,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  Users,
  Volume2,
} from "lucide-react";
import type {
  PrebuiltVoiceName,
  SynthesisQuality,
  VideoDubAnalysis,
  VideoDubSegment,
  VideoDubSpeaker,
} from "../types/voice";
import {
  EMOTION_PRESETS,
  STYLE_PRESETS,
  VOICE_PERSONAS,
} from "../types/voice";
import { formatDuration } from "../utils/audio";

const MAX_CLIENT_VIDEO_BYTES = 85 * 1024 * 1024;
const MAX_CLIENT_DURATION_SEC = 300;
const MAX_VIDEO_SPEAKERS = 6;

const SOURCE_LANGUAGE_OPTIONS = [
  { id: "auto", label: "Si Toos ah u Aqoonso" },
  { id: "English", label: "Ingiriisi (English)" },
  { id: "Arabic", label: "Carabi (العربية)" },
  { id: "Turkish", label: "Turki (Türkçe)" },
  { id: "Hindi", label: "Hindi / Urdu" },
  { id: "French", label: "Faransiis (Français)" },
  { id: "Spanish", label: "Isbaanish (Español)" },
  { id: "Amharic", label: "Amxaari / Geeska Afrika" },
];

const SPEAKER_ACCENT_BORDERS = [
  "border-l-teal-600",
  "border-l-amber-600",
  "border-l-sky-600",
  "border-l-indigo-600",
  "border-l-rose-600",
  "border-l-emerald-600",
];

const SPEAKER_TEXT_ACCENTS = [
  "text-teal-800",
  "text-amber-800",
  "text-sky-800",
  "text-indigo-800",
  "text-rose-800",
  "text-emerald-800",
];

const PITCH_OPTIONS = [
  { value: -2, label: "-2 Qoto dheer" },
  { value: -1, label: "-1 Culus" },
  { value: 0, label: "0 Caadi" },
  { value: 1, label: "+1 Fudud" },
  { value: 2, label: "+2 Cod sare" },
];

type DubStage = "idle" | "analyzing" | "rendering" | "ready";
type AudioMixMode = "replace" | "duck";
type SyncMode = "lip_sync" | "continuous";
type SpeakerCastMode = "auto_multi" | "single";

interface VideoDubStudioProps {
  isAdmin: boolean;
  monthlyCharsUsed: number;
  monthlyCharLimit: number;
  runQueuedTask: <T>(label: string, fn: () => Promise<T>) => Promise<T>;
  onDubCompleted: (params: {
    charCount: number;
    voiceName: PrebuiltVoiceName;
    modelUsed: string;
    videoTitle: string;
  }) => void;
  onDubError: (params: {
    charCount: number;
    voiceName: PrebuiltVoiceName;
    modelUsed: string;
  }) => void;
  onQuotaExceeded: (message: string) => void;
  onShareDub: (title: string, preview: string) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatSecLabel(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return `${String(mins).padStart(2, "0")}:${rem.toFixed(1).padStart(4, "0")}`;
}

export function VideoDubStudio({
  isAdmin,
  monthlyCharsUsed,
  monthlyCharLimit,
  runQueuedTask,
  onDubCompleted,
  onDubError,
  onQuotaExceeded,
  onShareDub,
}: VideoDubStudioProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const sourceVideoRef = useRef<HTMLVideoElement | null>(null);
  const sampleAudioRef = useRef<HTMLAudioElement | null>(null);
  const sampleCacheRef = useRef<Map<string, string>>(new Map());

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [sourcePreviewUrl, setSourcePreviewUrl] = useState<string | null>(null);
  const [clientDurationSec, setClientDurationSec] = useState<number>(0);
  const [isDragging, setIsDragging] = useState(false);

  const [sourceLang, setSourceLang] = useState<string>("auto");
  const [selectedVoice, setSelectedVoice] = useState<PrebuiltVoiceName>("Kore");
  const [selectedEmotionId, setSelectedEmotionId] = useState<string>("auto");
  const [quality, setQuality] = useState<SynthesisQuality>("expressive");
  const [audioMix, setAudioMix] = useState<AudioMixMode>("replace");
  const [syncMode, setSyncMode] = useState<SyncMode>("lip_sync");
  const [speakerCastMode, setSpeakerCastMode] = useState<SpeakerCastMode>("auto_multi");
  const [lipSyncOffsetMs, setLipSyncOffsetMs] = useState<number>(0);

  const [stage, setStage] = useState<DubStage>("idle");
  const [analysis, setAnalysis] = useState<VideoDubAnalysis | null>(null);
  const [speakers, setSpeakers] = useState<VideoDubSpeaker[]>([]);
  const [segments, setSegments] = useState<VideoDubSegment[]>([]);
  const [somaliScript, setSomaliScript] = useState<string>("");
  const [previewingSpeakerId, setPreviewingSpeakerId] = useState<string | null>(null);

  const [dubbedVideoUrl, setDubbedVideoUrl] = useState<string | null>(null);
  const [dubbedModelUsed, setDubbedModelUsed] = useState<string>("gemini-3.8-flash-tts");
  const [dubbedDurationSec, setDubbedDurationSec] = useState<number>(0);
  const [speakerPreviewError, setSpeakerPreviewError] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [localSuccess, setLocalSuccess] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (sourcePreviewUrl) URL.revokeObjectURL(sourcePreviewUrl);
    };
  }, [sourcePreviewUrl]);

  useEffect(() => {
    return () => {
      if (dubbedVideoUrl) URL.revokeObjectURL(dubbedVideoUrl);
    };
  }, [dubbedVideoUrl]);

  useEffect(() => {
    const cache = sampleCacheRef.current;
    return () => {
      if (sampleAudioRef.current) {
        sampleAudioRef.current.pause();
      }
      for (const url of cache.values()) {
        URL.revokeObjectURL(url);
      }
      cache.clear();
    };
  }, []);

  const selectedPersona = useMemo(
    () => VOICE_PERSONAS.find((v) => v.id === selectedVoice) || VOICE_PERSONAS[0],
    [selectedVoice]
  );

  const effectiveEmotionPreset = useMemo(() => {
    const id =
      selectedEmotionId === "auto"
        ? analysis?.recommendedEmotion || "neutral"
        : selectedEmotionId;
    return EMOTION_PRESETS.find((e) => e.id === id) || EMOTION_PRESETS[0];
  }, [selectedEmotionId, analysis?.recommendedEmotion]);

  const speakerIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    speakers.forEach((sp, idx) => map.set(sp.id, idx));
    return map;
  }, [speakers]);

  const totalDubChars = useMemo(() => {
    if (syncMode === "lip_sync" && segments.length > 0) {
      return segments
        .map((s) => s.somaliText.trim())
        .filter(Boolean)
        .join(" ").length;
    }
    return somaliScript.trim().length;
  }, [syncMode, segments, somaliScript]);

  const handleSelectFile = (file: File | null | undefined) => {
    if (!file) return;
    setLocalError(null);
    setLocalSuccess(null);

    const isVideoMime =
      file.type.startsWith("video/") ||
      /\.(mp4|mov|webm|mkv|m4v|avi)$/i.test(file.name);
    if (!isVideoMime) {
      setLocalError(
        "Faylkan video ma aha. Fadlan dooro fayl MP4, MOV, WebM, ama MKV ah."
      );
      return;
    }

    if (file.size > MAX_CLIENT_VIDEO_BYTES) {
      setLocalError(
        `Cabirka video-gu waa ${formatBytes(
          file.size
        )}. Fadlan soo geli video ka yar 85 MB si uusan u culusaan.`
      );
      return;
    }

    if (sourcePreviewUrl) URL.revokeObjectURL(sourcePreviewUrl);
    if (dubbedVideoUrl) {
      URL.revokeObjectURL(dubbedVideoUrl);
      setDubbedVideoUrl(null);
    }

    const nextUrl = URL.createObjectURL(file);
    setSelectedFile(file);
    setSourcePreviewUrl(nextUrl);
    setClientDurationSec(0);
    setAnalysis(null);
    setSpeakers([]);
    setSegments([]);
    setSomaliScript("");
    setLipSyncOffsetMs(0);
    setStage("idle");
  };

  const handleClearVideo = () => {
    if (stage === "analyzing" || stage === "rendering") return;
    if (sourcePreviewUrl) URL.revokeObjectURL(sourcePreviewUrl);
    if (dubbedVideoUrl) URL.revokeObjectURL(dubbedVideoUrl);
    setSelectedFile(null);
    setSourcePreviewUrl(null);
    setDubbedVideoUrl(null);
    setClientDurationSec(0);
    setAnalysis(null);
    setSpeakers([]);
    setSegments([]);
    setSomaliScript("");
    setLipSyncOffsetMs(0);
    setLocalError(null);
    setLocalSuccess(null);
    setStage("idle");
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleSpeakerUpdate = (
    speakerId: string,
    patch: Partial<VideoDubSpeaker>
  ) => {
    setSpeakers((prev) =>
      prev.map((sp) => (sp.id === speakerId ? { ...sp, ...patch } : sp))
    );
  };

  const handleAddSpeaker = () => {
    if (speakers.length >= MAX_VIDEO_SPEAKERS) return;
    const usedVoices = new Set(speakers.map((s) => s.voiceName));
    const nextVoice =
      VOICE_PERSONAS.find((v) => !usedVoices.has(v.id))?.id ||
      VOICE_PERSONAS[speakers.length % VOICE_PERSONAS.length].id;

    const newSpeaker: VideoDubSpeaker = {
      id: `spk-${Date.now().toString(36)}`,
      label: `Qofka ${speakers.length + 1}aad`,
      gender: "unknown",
      voiceName: nextVoice,
      emotionId:
        selectedEmotionId === "auto"
          ? analysis?.recommendedEmotion || "neutral"
          : selectedEmotionId,
      styleId: "interpreter",
      pitchSemitones: usedVoices.has(nextVoice) ? 1 : 0,
      notes: "Cod cusub oo gacanta lagu daray",
    };
    setSpeakers((prev) => [...prev, newSpeaker]);
  };

  const handleRemoveSpeaker = (speakerId: string) => {
    if (speakers.length <= 1) return;
    const remaining = speakers.filter((s) => s.id !== speakerId);
    const fallbackId = remaining[0].id;
    setSpeakers(remaining);
    setSegments((prev) =>
      prev.map((seg) =>
        seg.speakerId === speakerId ? { ...seg, speakerId: fallbackId } : seg
      )
    );
  };

  const handleSegmentUpdate = (
    segId: string,
    patch: Partial<Pick<VideoDubSegment, "speakerId" | "startSec" | "endSec" | "somaliText">>
  ) => {
    setSegments((prev) => {
      const next = prev.map((s) => (s.id === segId ? { ...s, ...patch } : s));
      setSomaliScript(
        next
          .map((s) => s.somaliText.trim())
          .filter(Boolean)
          .join(" ")
      );
      return next;
    });
  };

  const handleAddSegment = () => {
    if (!analysis || speakers.length === 0) return;
    const lastSeg = segments[segments.length - 1];
    const startSec = Number(
      Math.min(
        Math.max(0, analysis.videoDurationSec - 1),
        lastSeg ? lastSeg.endSec + 0.15 : 0.1
      ).toFixed(2)
    );
    const endSec = Number(
      Math.min(analysis.videoDurationSec, startSec + 2.0).toFixed(2)
    );
    const defaultSpeakerId =
      speakers.length > 1 && lastSeg
        ? speakers.find((sp) => sp.id !== lastSeg.speakerId)?.id || speakers[0].id
        : speakers[0].id;

    const nextSeg: VideoDubSegment = {
      id: `seg-${Date.now().toString(36)}`,
      speakerId: defaultSpeakerId,
      startSec,
      endSec: Math.max(startSec + 0.4, endSec),
      originalText: "",
      somaliText: "Qoraal cusub oo Soomaali ah.",
    };
    setSegments((prev) => {
      const next = [...prev, nextSeg].sort((a, b) => a.startSec - b.startSec);
      setSomaliScript(next.map((s) => s.somaliText.trim()).filter(Boolean).join(" "));
      return next;
    });
  };

  const handleRemoveSegment = (segId: string) => {
    if (segments.length <= 1) return;
    setSegments((prev) => {
      const next = prev.filter((s) => s.id !== segId);
      setSomaliScript(next.map((s) => s.somaliText.trim()).filter(Boolean).join(" "));
      return next;
    });
  };

  const handleSeekSourceTo = (sec: number) => {
    const vid = sourceVideoRef.current;
    if (!vid) return;
    vid.currentTime = Math.max(0, sec);
    void vid.play().catch(() => undefined);
  };

  const buildVoiceStylePrompt = (recommendedEmotionId?: string) => {
    const interpreterStyle =
      STYLE_PRESETS.find((s) => s.id === "interpreter")?.promptStyle ||
      STYLE_PRESETS[0].promptStyle;
    const emoId =
      selectedEmotionId === "auto"
        ? recommendedEmotionId || "neutral"
        : selectedEmotionId;
    const emo =
      EMOTION_PRESETS.find((e) => e.id === emoId) || EMOTION_PRESETS[0];
    return `${interpreterStyle} ${emo.promptTone}`;
  };

  const handlePreviewSpeakerVoice = async (sp: VideoDubSpeaker) => {
    const styleObj =
      STYLE_PRESETS.find((s) => s.id === sp.styleId) || STYLE_PRESETS[0];
    const emoId =
      sp.emotionId === "auto"
        ? analysis?.recommendedEmotion || "neutral"
        : sp.emotionId;
    const emoObj =
      EMOTION_PRESETS.find((e) => e.id === emoId) || EMOTION_PRESETS[0];
    const cacheKey = `${sp.voiceName}|${sp.styleId}|${emoId}`;

    if (sampleAudioRef.current) {
      sampleAudioRef.current.pause();
    }

    const playBlobUrl = (url: string) => {
      const audio = new Audio(url);
      sampleAudioRef.current = audio;
      void audio.play().catch(() => undefined);
    };

    const cached = sampleCacheRef.current.get(cacheKey);
    if (cached) {
      playBlobUrl(cached);
      return;
    }

    setSpeakerPreviewError(null);
    setPreviewingSpeakerId(sp.id);
    try {
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "single",
          text: `Salaan wanaagsan, codkaygu waa ${
            VOICE_PERSONAS.find((v) => v.id === sp.voiceName)?.somaliName || sp.label
          }.`,
          voiceName: sp.voiceName,
          style: `${styleObj.promptStyle} ${emoObj.promptTone}`,
          quality: "fast",
        }),
      });
      const json = (await res.json()) as { audioBase64?: string; error?: string };
      if (!res.ok || !json.audioBase64) {
        throw new Error(json.error || "Tijaabada codka lama soo saari karin.");
      }
      const bin = atob(json.audioBase64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
      const url = URL.createObjectURL(new Blob([bytes], { type: "audio/wav" }));
      sampleCacheRef.current.set(cacheKey, url);
      playBlobUrl(url);
    } catch (err) {
      setSpeakerPreviewError(
        err instanceof Error ? err.message : "Tijaabada codka way fashilantay."
      );
    } finally {
      setPreviewingSpeakerId(null);
    }
  };

  const analyzeCurrentVideo = async (file: File): Promise<VideoDubAnalysis> => {
    return runQueuedTask(
      "Aqoonsiga dadka hadlaya (Speakers) & turjumaadda Soomaaliga...",
      async () => {
        const res = await fetch("/api/video-dub/analyze", {
          method: "POST",
          headers: {
            "Content-Type": "application/octet-stream",
            "x-file-name": encodeURIComponent(file.name),
            "x-source-lang": encodeURIComponent(sourceLang),
          },
          body: file,
        });

        const payload = (await res.json().catch(() => ({}))) as Partial<VideoDubAnalysis> & {
          error?: string;
        };
        if (!res.ok || !payload.sessionId || !payload.somaliScript) {
          throw new Error(
            payload.error || "Video-ga lama falanqayn karin. Fadlan tijaabi mar kale."
          );
        }

        const parsedSpeakers: VideoDubSpeaker[] =
          Array.isArray(payload.speakers) && payload.speakers.length > 0
            ? payload.speakers
            : [
                {
                  id: "spk-1",
                  label: "Qofka 1aad",
                  gender: "unknown",
                  voiceName: selectedVoice,
                  emotionId: payload.recommendedEmotion || "neutral",
                  styleId: "interpreter",
                  pitchSemitones: 0,
                  notes: "",
                },
              ];

        return {
          ...(payload as VideoDubAnalysis),
          speakers: parsedSpeakers,
          segments: Array.isArray(payload.segments) ? payload.segments : [],
        };
      }
    );
  };

  const reattachVideoSession = async (file: File): Promise<string> => {
    const res = await fetch("/api/video-dub/reattach", {
      method: "POST",
      headers: {
        "Content-Type": "application/octet-stream",
        "x-file-name": encodeURIComponent(file.name),
      },
      body: file,
    });
    const payload = (await res.json().catch(() => ({}))) as {
      sessionId?: string;
      error?: string;
    };
    if (!res.ok || !payload.sessionId) {
      throw new Error(
        payload.error || "Dib u xiridda video-ga way fashilantay."
      );
    }
    return payload.sessionId;
  };

  const renderDubbedVideo = async (params: {
    sessionId: string;
    scriptText: string;
    dubSpeakers: VideoDubSpeaker[];
    dubSegments: VideoDubSegment[];
    recommendedEmotion?: string;
    file: File;
  }): Promise<{ blobUrl: string; modelUsed: string; finalDuration: number }> => {
    const fallbackEmoId =
      selectedEmotionId === "auto"
        ? params.recommendedEmotion || "neutral"
        : selectedEmotionId;

    const speakersForRender =
      speakerCastMode === "single"
        ? params.dubSpeakers.map((sp) => ({
            ...sp,
            voiceName: selectedVoice,
            emotionId: selectedEmotionId,
            pitchSemitones: 0,
          }))
        : params.dubSpeakers;

    const activeSpeakerCount =
      speakerCastMode === "auto_multi" ? params.dubSpeakers.length : 1;

    const modeLabel =
      syncMode === "lip_sync" && params.dubSegments.length > 0
        ? activeSpeakerCount > 1
          ? `Waafajinta ${activeSpeakerCount} cod (Speakers) & Lip-Sync MP4...`
          : `Waafajinta afka & codka ${selectedPersona.somaliName} (Lip-Sync MP4)...`
        : `Ku xiridda codka ${selectedPersona.somaliName} ee video-ga (MP4)...`;

    return runQueuedTask(modeLabel, async () => {
      const execRender = async (activeSessionId: string) =>
        fetch("/api/video-dub/render", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId: activeSessionId,
            somaliScript: params.scriptText,
            speakers: syncMode === "lip_sync" ? speakersForRender : undefined,
            segments: syncMode === "lip_sync" ? params.dubSegments : undefined,
            syncMode,
            lipSyncOffsetMs,
            voiceName: selectedVoice,
            style: buildVoiceStylePrompt(params.recommendedEmotion),
            fallbackEmotionId: fallbackEmoId,
            quality,
            audioMix,
          }),
        });

      let res = await execRender(params.sessionId);

      // Automatic self-healing if server session expired or restarted
      if (res.status === 410) {
        const freshSessionId = await reattachVideoSession(params.file);
        setAnalysis((prev) =>
          prev ? { ...prev, sessionId: freshSessionId } : prev
        );
        res = await execRender(freshSessionId);
      }

      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(
          errJson.error || "Isku xirka codadka Soomaaliga iyo video-ga ma suuroobin."
        );
      }

      const mp4Blob = await res.blob();
      if (mp4Blob.size < 1000) {
        throw new Error("Faylka MP4 ee soo baxay ma dhammaystirna.");
      }

      const modelUsed =
        res.headers.get("X-Model-Used") || "gemini-3.8-flash-tts";
      const finalDuration =
        Number(res.headers.get("X-Video-Duration")) ||
        analysis?.videoDurationSec ||
        clientDurationSec ||
        0;

      return {
        blobUrl: URL.createObjectURL(mp4Blob),
        modelUsed,
        finalDuration,
      };
    });
  };

  const handleStartAutoDub = async () => {
    if (!selectedFile) {
      setLocalError("Fadlan marka hore soo geli video.");
      return;
    }

    if (clientDurationSec > MAX_CLIENT_DURATION_SEC) {
      setLocalError(
        "Dhererka video-gu wuu ka badan yahay 5 daqiiqo. Fadlan soo geli video ka yar 5 daqiiqo."
      );
      return;
    }

    setLocalError(null);
    setLocalSuccess(null);

    try {
      let currentAnalysis = analysis;
      let currentSpeakers = speakers;
      let currentSegments = segments;
      let scriptToUse = somaliScript.trim();

      if (!currentAnalysis || !scriptToUse) {
        setStage("analyzing");
        currentAnalysis = await analyzeCurrentVideo(selectedFile);
        setAnalysis(currentAnalysis);
        currentSpeakers = currentAnalysis.speakers || [];
        setSpeakers(currentSpeakers);
        currentSegments = currentAnalysis.segments || [];
        setSegments(currentSegments);
        scriptToUse = currentAnalysis.somaliScript.trim();
        setSomaliScript(scriptToUse);
      }

      const neededChars =
        syncMode === "lip_sync" && currentSegments.length > 0
          ? currentSegments
              .map((s) => s.somaliText.trim())
              .filter(Boolean)
              .join(" ").length
          : scriptToUse.length;

      if (!isAdmin && monthlyCharsUsed + neededChars > monthlyCharLimit) {
        const msg = `Xadkaaga bishan waa ${monthlyCharsUsed.toLocaleString()} / ${monthlyCharLimit.toLocaleString()} xaraf. Dubbing-kan wuxuu u baahan yahay ${neededChars.toLocaleString()} xaraf. Fadlan dooro qorshaha $0.25 ama $0.50.`;
        setLocalError(msg);
        onQuotaExceeded(msg);
        setStage("idle");
        return;
      }

      setStage("rendering");
      const rendered = await renderDubbedVideo({
        sessionId: currentAnalysis.sessionId,
        scriptText: scriptToUse,
        dubSpeakers: currentSpeakers,
        dubSegments: currentSegments,
        recommendedEmotion: currentAnalysis.recommendedEmotion,
        file: selectedFile,
      });

      if (dubbedVideoUrl) {
        URL.revokeObjectURL(dubbedVideoUrl);
      }
      setDubbedVideoUrl(rendered.blobUrl);
      setDubbedModelUsed(rendered.modelUsed);
      setDubbedDurationSec(rendered.finalDuration);
      setStage("ready");
      setLocalSuccess(
        speakerCastMode === "auto_multi" && currentSpeakers.length > 1
          ? `Video-ga waxaa lagu xiray ${currentSpeakers.length} cod oo u gaar ah qof kasta iyo Lip-Sync sax ah!`
          : "Video-gaaga si guul leh ayaa loogu xiray cod Soomaali ah iyo Lip-Sync!"
      );

      onDubCompleted({
        charCount: neededChars,
        voiceName: currentSpeakers[0]?.voiceName || selectedVoice,
        modelUsed: rendered.modelUsed,
        videoTitle: selectedFile.name,
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Khalad ayaa ka dhacay dubbing-ka video-ga.";
      setLocalError(msg);
      setStage(analysis ? "ready" : "idle");
      onDubError({
        charCount: totalDubChars,
        voiceName: selectedVoice,
        modelUsed:
          quality === "fast"
            ? "gemini-3.8-flash-lite-tts"
            : "gemini-3.8-flash-tts",
      });
    }
  };

  const handleRerenderWithEditedScript = async () => {
    if (!selectedFile || !analysis) return;
    const cleanScript =
      syncMode === "lip_sync" && segments.length > 0
        ? segments
            .map((s) => s.somaliText.trim())
            .filter(Boolean)
            .join(" ")
        : somaliScript.trim();

    if (!cleanScript) {
      setLocalError("Fadlan qor qoraalka Soomaaliga si video-ga loogu xiro.");
      return;
    }

    if (!isAdmin && monthlyCharsUsed + cleanScript.length > monthlyCharLimit) {
      const msg = `Waxaad gaartay xadkaaga bishan (${monthlyCharsUsed.toLocaleString()} / ${monthlyCharLimit.toLocaleString()} xaraf). Fadlan kordhi qorshahaaga.`;
      setLocalError(msg);
      onQuotaExceeded(msg);
      return;
    }

    setLocalError(null);
    setLocalSuccess(null);
    setStage("rendering");

    try {
      const rendered = await renderDubbedVideo({
        sessionId: analysis.sessionId,
        scriptText: cleanScript,
        dubSpeakers: speakers,
        dubSegments: segments,
        recommendedEmotion: analysis.recommendedEmotion,
        file: selectedFile,
      });

      if (dubbedVideoUrl) {
        URL.revokeObjectURL(dubbedVideoUrl);
      }
      setDubbedVideoUrl(rendered.blobUrl);
      setDubbedModelUsed(rendered.modelUsed);
      setDubbedDurationSec(rendered.finalDuration);
      setStage("ready");
      setLocalSuccess(
        "Video-ga waxaa lagu cusboonaysiiyay codadkaaga u gaarka ah iyo waqtiga Lip-Sync!"
      );

      onDubCompleted({
        charCount: cleanScript.length,
        voiceName: speakers[0]?.voiceName || selectedVoice,
        modelUsed: rendered.modelUsed,
        videoTitle: selectedFile.name,
      });
    } catch (err) {
      setLocalError(
        err instanceof Error
          ? err.message
          : "Dib u samaynta video-ga way fashilantay."
      );
      setStage("ready");
    }
  };

  const handleDownloadDubbedMp4 = () => {
    if (!dubbedVideoUrl) return;
    const baseName = (selectedFile?.name || "nolan-video")
      .replace(/\.[^.]+$/, "")
      .replace(/[^a-zA-Z0-9_-]+/g, "-")
      .slice(0, 32);
    const a = document.createElement("a");
    a.href = dubbedVideoUrl;
    a.download = `${baseName || "nolan"}-speakers-lipsync.mp4`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const isBusy = stage === "analyzing" || stage === "rendering";

  return (
    <div className="space-y-6 animate-nolan-in">
      {/* Pipeline Status Strip */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-teal-800 font-semibold">
            <Clapperboard className="h-4 w-4 text-teal-700" />
            <span>Dubbing Video · Multi-Speaker & Lip-Sync (MP4, MOV, WebM)</span>
          </div>
          <h2 className="text-lg font-bold text-slate-900 font-display">
            Qof kasta cod u gaar ah & Lip-Sync sax ah
          </h2>
          <p className="text-xs text-slate-600">
            Nidaamku wuxuu aqoonsadaa qof kasta oo video-ga ka hadlaya, mid kasta wuxuu siiyaa cod u gaar ah, shucuurtiisa, iyo waqtiga uu afkiisu furmo.
          </p>
        </div>

        <div className="flex items-center gap-4 text-xs shrink-0">
          <div className="flex items-center gap-1.5">
            <span
              className={`h-6 w-6 rounded-full flex items-center justify-center font-mono tabular-nums font-bold ${
                selectedFile
                  ? "bg-teal-700 text-white"
                  : "bg-slate-100 text-slate-600"
              }`}
            >
              1
            </span>
            <span className="font-medium text-slate-700 whitespace-nowrap">
              Soo Geli
            </span>
          </div>
          <span aria-hidden="true" className="text-slate-300">
            /
          </span>
          <div className="flex items-center gap-1.5">
            <span
              className={`h-6 w-6 rounded-full flex items-center justify-center font-mono tabular-nums font-bold ${
                stage === "analyzing"
                  ? "bg-amber-600 text-white"
                  : analysis
                  ? "bg-teal-700 text-white"
                  : "bg-slate-100 text-slate-600"
              }`}
            >
              2
            </span>
            <span className="font-medium text-slate-700 whitespace-nowrap">
              Speakers & Afka
            </span>
          </div>
          <span aria-hidden="true" className="text-slate-300">
            /
          </span>
          <div className="flex items-center gap-1.5">
            <span
              className={`h-6 w-6 rounded-full flex items-center justify-center font-mono tabular-nums font-bold ${
                stage === "rendering"
                  ? "bg-amber-600 text-white"
                  : dubbedVideoUrl
                  ? "bg-teal-700 text-white"
                  : "bg-slate-100 text-slate-600"
              }`}
            >
              3
            </span>
            <span className="font-medium text-slate-700 whitespace-nowrap">
              Lip-Sync MP4
            </span>
          </div>
        </div>
      </section>

      {localError && (
        <div
          role="alert"
          className="bg-rose-50 border border-rose-200 text-rose-900 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 text-sm">
            <AlertCircle className="h-4 w-4 text-rose-700 mt-0.5 shrink-0" />
            <span>{localError}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
            {selectedFile && !isBusy && (
              <button
                type="button"
                onClick={() => void handleStartAutoDub()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Dib u Tijaabi</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setLocalError(null)}
              className="text-xs font-medium text-rose-700 hover:text-rose-900 cursor-pointer"
            >
              Xir
            </button>
          </div>
        </div>
      )}

      {localSuccess && !localError && (
        <div
          role="status"
          className="bg-teal-50 border border-teal-200 text-teal-900 rounded-xl px-4 py-3 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2 text-sm">
            <Check className="h-4 w-4 text-teal-700 shrink-0" />
            <span>{localSuccess}</span>
          </div>
          <button
            type="button"
            onClick={() => setLocalSuccess(null)}
            className="text-xs font-medium text-teal-800 hover:text-teal-950 cursor-pointer"
          >
            Xir
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 7 Cols: Video Upload, Output, Speakers Cast & Lip-Sync Timeline */}
        <section className="lg:col-span-7 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Film className="h-4 w-4 text-teal-700" />
                <h3 className="text-sm font-semibold text-slate-900">
                  1. Video-ga Asalka ah
                </h3>
              </div>
              {selectedFile && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={handleClearVideo}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-rose-700 disabled:opacity-40 whitespace-nowrap cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Beddel Video</span>
                </button>
              )}
            </div>

            <div className="p-6">
              <input
                ref={fileInputRef}
                type="file"
                accept="video/*,.mp4,.mov,.webm,.mkv,.m4v"
                className="hidden"
                onChange={(e) => handleSelectFile(e.target.files?.[0])}
              />

              {!selectedFile || !sourcePreviewUrl ? (
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => fileInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                    handleSelectFile(e.dataTransfer.files?.[0]);
                  }}
                  className={`border-2 border-dashed rounded-xl p-8 sm:p-10 text-center transition-colors cursor-pointer ${
                    isDragging
                      ? "border-teal-700 bg-teal-50/70"
                      : "border-slate-300 bg-slate-50/60 hover:border-teal-600 hover:bg-slate-50"
                  }`}
                >
                  <div className="mx-auto h-12 w-12 rounded-xl bg-white border border-slate-200 flex items-center justify-center mb-3 shadow-xs">
                    <Upload className="h-5 w-5 text-teal-700" />
                  </div>
                  <p className="text-sm font-semibold text-slate-900">
                    Guji si aad u soo geliso video ama halkan ku soo jiid
                  </p>
                  <p className="text-xs text-slate-500 mt-1.5 font-mono tabular-nums">
                    MP4 · MOV · WebM · MKV · Ilaa 85 MB · Ilaa 5 daqiiqo
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="rounded-xl overflow-hidden bg-slate-950 border border-slate-800">
                    <video
                      ref={sourceVideoRef}
                      src={sourcePreviewUrl}
                      controls
                      preload="metadata"
                      onLoadedMetadata={(e) => {
                        const dur = e.currentTarget.duration;
                        if (Number.isFinite(dur) && dur > 0) {
                          setClientDurationSec(dur);
                        }
                      }}
                      className="w-full max-h-[340px] object-contain mx-auto"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                    <span className="font-medium text-slate-900 truncate max-w-[260px]">
                      {selectedFile.name}
                    </span>
                    <div className="flex items-center gap-2 font-mono tabular-nums text-slate-500">
                      <span>{formatBytes(selectedFile.size)}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {formatDuration(
                          analysis?.videoDurationSec || clientDurationSec
                        )}
                      </span>
                      {analysis && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            {speakers.length} Speakers · {segments.length} Qaybood
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Dubbed Video Result Player */}
          {(dubbedVideoUrl || stage === "rendering") && (
            <div className="bg-slate-950 text-white border border-slate-800 rounded-xl overflow-hidden shadow-sm">
              <div className="px-6 py-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-teal-400">
                    Natiijada Dubbing-ka · Speakers & Lip-Sync
                  </p>
                  <h3 className="text-sm font-bold text-white mt-0.5">
                    Video-ga Diyaarsan (MP4 ·{" "}
                    {speakerCastMode === "auto_multi" && speakers.length > 1
                      ? `${speakers.length} Speakers`
                      : selectedPersona.somaliName}
                    )
                  </h3>
                </div>
                {dubbedVideoUrl && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        onShareDub(
                          `Dubbing Soomaali: ${selectedFile?.name || "Nolan Video"}`,
                          somaliScript.slice(0, 110)
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-teal-200 bg-slate-900 border border-slate-700 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Share2 className="h-3.5 w-3.5" />
                      <span>La Wadaag</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadDubbedMp4}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-950 bg-teal-400 hover:bg-teal-300 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Soo Degso MP4</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="p-6">
                {stage === "rendering" ? (
                  <div className="py-12 flex flex-col items-center justify-center gap-3 text-center">
                    <Loader2 className="h-8 w-8 animate-spin text-teal-400" />
                    <p className="text-sm font-semibold text-white">
                      Qof kasta codkiisa gaarka ah ayaa lagu xirayaa dhaqdhaqaaqa afka...
                    </p>
                    <p className="text-xs text-slate-400 max-w-md">
                      Qayb kasta waxaa loo miisaamayaa mugga codka, aamusnaanta dheeraadka ahna waa laga jarayaa si aanay dadku isdul hadlin.
                    </p>
                  </div>
                ) : (
                  dubbedVideoUrl && (
                    <div className="space-y-3">
                      <video
                        key={dubbedVideoUrl}
                        src={dubbedVideoUrl}
                        controls
                        className="w-full max-h-[380px] rounded-lg bg-black object-contain mx-auto"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 font-mono tabular-nums">
                        <span>
                          Dhererka: {formatDuration(dubbedDurationSec)} · MP4 (H.264 + AAC)
                        </span>
                        <span>
                          {syncMode === "lip_sync" ? "Lip-Sync Sax ah" : "Cod Joogto ah"} ·{" "}
                          {dubbedModelUsed === "gemini-3.8-flash-tts"
                            ? "Tayo Sare"
                            : "Degdeg ah"}
                        </span>
                      </div>
                    </div>
                  )
                )}
              </div>
            </div>
          )}

          {/* Speakers Voice Assignment Panel */}
          {analysis && speakers.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-teal-700" />
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      2. Dadka Hadlaya & Codadkooda (Speakers)
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Qof kasta u dooro cod u gaar ah, shucuurtiisa, iyo lahjadda ku habboon.
                    </p>
                  </div>
                </div>

                {speakers.length < MAX_VIDEO_SPEAKERS && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={handleAddSpeaker}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Ku Dar Qof</span>
                  </button>
                )}
              </div>

              {speakerCastMode === "single" && (
                <div className="px-6 py-2.5 bg-amber-50 border-b border-amber-200 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Waxaad dooratay habka &ldquo;Hal Cod oo Keliya&rdquo;. U beddel &ldquo;Qof Kasta Codkiisa&rdquo; si codadkan gaarka ah loo maqlo.
                  </span>
                  <button
                    type="button"
                    onClick={() => setSpeakerCastMode("auto_multi")}
                    className="font-semibold underline cursor-pointer"
                  >
                    Daar Codadka Gaarka ah
                  </button>
                </div>
              )}

              {speakerPreviewError && (
                <div className="px-6 py-2.5 bg-rose-50 border-b border-rose-200 text-xs text-rose-800 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-600" />
                    <span>{speakerPreviewError}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setSpeakerPreviewError(null)}
                    className="font-semibold underline cursor-pointer shrink-0"
                  >
                    Xir
                  </button>
                </div>
              )}

              <div className="divide-y divide-slate-200">
                {speakers.map((sp, spIdx) => {
                  const borderAccent =
                    SPEAKER_ACCENT_BORDERS[spIdx % SPEAKER_ACCENT_BORDERS.length];
                  const textAccent =
                    SPEAKER_TEXT_ACCENTS[spIdx % SPEAKER_TEXT_ACCENTS.length];
                  const assignedCount = segments.filter(
                    (seg) => seg.speakerId === sp.id
                  ).length;
                  const isPreviewing = previewingSpeakerId === sp.id;

                  return (
                    <div
                      key={sp.id}
                      className={`p-4 sm:p-5 border-l-4 ${borderAccent} bg-white space-y-3`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
                          <span className={`text-xs font-mono tabular-nums font-bold ${textAccent}`}>
                            S{spIdx + 1}
                          </span>
                          <input
                            type="text"
                            value={sp.label}
                            disabled={isBusy}
                            aria-label={`Magaca qofka ${spIdx + 1}`}
                            onChange={(e) =>
                              handleSpeakerUpdate(sp.id, { label: e.target.value })
                            }
                            className="px-2.5 py-1 text-xs font-semibold text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:bg-white focus:border-teal-700 min-w-[150px]"
                          />
                          <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                            {sp.gender === "female"
                              ? "Dheddig"
                              : sp.gender === "male"
                              ? "Lab"
                              : "Guud"}{" "}
                            · {assignedCount} qaybood
                          </span>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={isBusy || isPreviewing}
                            onClick={() => void handlePreviewSpeakerVoice(sp)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                          >
                            {isPreviewing ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Volume2 className="h-3 w-3 text-teal-700" />
                            )}
                            <span>Dhageyso</span>
                          </button>

                          {speakers.length > 1 && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleRemoveSpeaker(sp.id)}
                              aria-label="Ka saar qofkan"
                              className="p-1.5 text-slate-400 hover:text-rose-600 disabled:opacity-40 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {sp.notes && (
                        <p className="text-[11px] text-slate-500">
                          Muuqaalka: {sp.notes}
                        </p>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                        <div>
                          <label className="block text-[11px] text-slate-500 mb-1">
                            Codka U Gaarka ah
                          </label>
                          <select
                            value={sp.voiceName}
                            disabled={isBusy}
                            onChange={(e) =>
                              handleSpeakerUpdate(sp.id, {
                                voiceName: e.target.value as PrebuiltVoiceName,
                              })
                            }
                            className="w-full px-2.5 py-1.5 text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                          >
                            {VOICE_PERSONAS.map((vp) => (
                              <option key={vp.id} value={vp.id}>
                                {vp.somaliName} ({vp.genderLabel})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] text-slate-500 mb-1">
                            Shucuurta
                          </label>
                          <select
                            value={sp.emotionId}
                            disabled={isBusy}
                            onChange={(e) =>
                              handleSpeakerUpdate(sp.id, {
                                emotionId: e.target.value,
                              })
                            }
                            className="w-full px-2.5 py-1.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                          >
                            <option value="auto">Si Toos ah</option>
                            {EMOTION_PRESETS.map((emo) => (
                              <option key={emo.id} value={emo.id}>
                                {emo.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] text-slate-500 mb-1">
                            Lahjadda / Qaabka
                          </label>
                          <select
                            value={sp.styleId}
                            disabled={isBusy}
                            onChange={(e) =>
                              handleSpeakerUpdate(sp.id, {
                                styleId: e.target.value,
                              })
                            }
                            className="w-full px-2.5 py-1.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                          >
                            {STYLE_PRESETS.map((st) => (
                              <option key={st.id} value={st.id}>
                                {st.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] text-slate-500 mb-1">
                            Miisaanka Codka (Pitch)
                          </label>
                          <select
                            value={sp.pitchSemitones}
                            disabled={isBusy}
                            onChange={(e) =>
                              handleSpeakerUpdate(sp.id, {
                                pitchSemitones: Number(e.target.value),
                              })
                            }
                            className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                          >
                            {PITCH_OPTIONS.map((po) => (
                              <option key={po.value} value={po.value}>
                                {po.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Timestamped Lip-Sync Timeline & Script Editor */}
          {analysis && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Languages className="h-4 w-4 text-teal-700" />
                  <h3 className="text-sm font-semibold text-slate-900">
                    3. Jadwalka Afka & Codka (Lip-Sync Timeline)
                  </h3>
                </div>
                <span className="text-xs text-slate-500 font-mono tabular-nums">
                  {analysis.detectedLanguage} · {totalDubChars.toLocaleString()} xaraf
                </span>
              </div>

              <div className="p-6 space-y-5">
                {analysis.summary && (
                  <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5">
                    {analysis.summary}
                  </p>
                )}

                {syncMode === "lip_sync" && segments.length > 0 ? (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                      <span>
                        Dooro qofka leh qayb kasta, sax waqtiga ama qoraalka si afku ula socdo codka:
                      </span>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={handleAddSegment}
                        className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Ku Dar Qayb</span>
                      </button>
                    </div>

                    <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                      {segments.map((seg, idx) => {
                        const windowSec = Math.max(0.3, seg.endSec - seg.startSec);
                        const trimmedTxt = seg.somaliText.trim();
                        const wordCount = trimmedTxt
                          .split(/\s+/)
                          .filter(Boolean).length;
                        const estSec = Math.max(
                          wordCount / 1.75,
                          trimmedTxt.length / 12.0
                        );
                        const ratio = estSec / windowSec;
                        const matchTone =
                          ratio > 1.25 ? "text-amber-700" : "text-teal-700";

                        const spIdx = speakerIndexMap.get(seg.speakerId) ?? 0;
                        const segBorderAccent =
                          SPEAKER_ACCENT_BORDERS[spIdx % SPEAKER_ACCENT_BORDERS.length];
                        const segTextAccent =
                          SPEAKER_TEXT_ACCENTS[spIdx % SPEAKER_TEXT_ACCENTS.length];

                        return (
                          <div
                            key={seg.id}
                            className={`p-4 bg-white border-l-4 ${segBorderAccent} space-y-2.5`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2 text-xs">
                                <span className="font-mono tabular-nums font-bold text-slate-900">
                                  #{idx + 1}
                                </span>
                                <span className="font-mono tabular-nums text-slate-600">
                                  {formatSecLabel(seg.startSec)} –{" "}
                                  {formatSecLabel(seg.endSec)} ({windowSec.toFixed(1)}s)
                                </span>
                                <span aria-hidden="true" className="text-slate-300">
                                  ·
                                </span>
                                <span
                                  className={`font-mono tabular-nums font-medium ${matchTone}`}
                                >
                                  {wordCount} eray (~{estSec.toFixed(1)}s
                                  {ratio > 1.25 ? " · Dheer" : ""})
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                {speakers.length > 0 && (
                                  <select
                                    aria-label={`Qofka hadlaya qaybta ${idx + 1}`}
                                    disabled={isBusy}
                                    value={seg.speakerId}
                                    onChange={(e) =>
                                      handleSegmentUpdate(seg.id, {
                                        speakerId: e.target.value,
                                      })
                                    }
                                    className={`px-2 py-1 text-[11px] font-semibold bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-teal-700 ${segTextAccent}`}
                                  >
                                    {speakers.map((sp, sIndex) => {
                                      const vName =
                                        VOICE_PERSONAS.find(
                                          (v) => v.id === sp.voiceName
                                        )?.somaliName || sp.voiceName;
                                      return (
                                        <option key={sp.id} value={sp.id}>
                                          S{sIndex + 1}: {sp.label} ({vName})
                                        </option>
                                      );
                                    })}
                                  </select>
                                )}

                                <button
                                  type="button"
                                  onClick={() => handleSeekSourceTo(seg.startSec)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                                >
                                  <Play className="h-3 w-3" />
                                  <span>Eeg Afka ({seg.startSec.toFixed(1)}s)</span>
                                </button>

                                {segments.length > 1 && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleRemoveSegment(seg.id)}
                                    aria-label={`Tirtir qaybta ${idx + 1}`}
                                    className="p-1 text-slate-400 hover:text-rose-600 disabled:opacity-40 cursor-pointer"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>

                            {seg.originalText && (
                              <p className="text-xs text-slate-500 italic">
                                Asalka: &ldquo;{seg.originalText}&rdquo;
                              </p>
                            )}

                            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-start">
                              <div className="sm:col-span-8">
                                <label className="sr-only" htmlFor={`seg-txt-${seg.id}`}>
                                  Qoraalka Soomaaliga ee qaybta {idx + 1}
                                </label>
                                <textarea
                                  id={`seg-txt-${seg.id}`}
                                  rows={2}
                                  value={seg.somaliText}
                                  disabled={isBusy}
                                  onChange={(e) =>
                                    handleSegmentUpdate(seg.id, {
                                      somaliText: e.target.value,
                                    })
                                  }
                                  className="w-full px-3 py-2 text-xs leading-relaxed text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-teal-700 resize-y"
                                />
                              </div>

                              <div className="sm:col-span-4 grid grid-cols-2 gap-2">
                                <div>
                                  <label
                                    htmlFor={`seg-start-${seg.id}`}
                                    className="block text-[11px] text-slate-500 mb-1"
                                  >
                                    Bilow (s)
                                  </label>
                                  <input
                                    id={`seg-start-${seg.id}`}
                                    type="number"
                                    step="0.1"
                                    min={0}
                                    max={Math.max(0.1, seg.endSec - 0.3)}
                                    disabled={isBusy}
                                    value={seg.startSec}
                                    onChange={(e) => {
                                      const raw = Number(e.target.value);
                                      const maxStart = Math.max(0, Number((seg.endSec - 0.3).toFixed(2)));
                                      const clamped = Number.isFinite(raw)
                                        ? Math.max(0, Math.min(maxStart, raw))
                                        : 0;
                                      handleSegmentUpdate(seg.id, {
                                        startSec: clamped,
                                      });
                                    }}
                                    className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                                  />
                                </div>
                                <div>
                                  <label
                                    htmlFor={`seg-end-${seg.id}`}
                                    className="block text-[11px] text-slate-500 mb-1"
                                  >
                                    Dhammaad (s)
                                  </label>
                                  <input
                                    id={`seg-end-${seg.id}`}
                                    type="number"
                                    step="0.1"
                                    min={seg.startSec + 0.3}
                                    max={analysis.videoDurationSec}
                                    disabled={isBusy}
                                    value={seg.endSec}
                                    onChange={(e) =>
                                      handleSegmentUpdate(seg.id, {
                                        endSec: Math.max(
                                          seg.startSec + 0.3,
                                          Math.min(
                                            analysis.videoDurationSec,
                                            Number(e.target.value) || seg.endSec
                                          )
                                        ),
                                      })
                                    }
                                    className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                                  />
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div>
                    <label
                      htmlFor="dub-somali-script"
                      className="block text-xs font-medium text-slate-700 mb-1.5"
                    >
                      Qoraalka Af-Soomaaliga ee video-ga ku hadlaya
                    </label>
                    <textarea
                      id="dub-somali-script"
                      rows={5}
                      maxLength={10000}
                      value={somaliScript}
                      onChange={(e) => setSomaliScript(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700 resize-y"
                    />
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <p className="text-xs text-slate-500">
                    Shucuurta Guud:{" "}
                    <span className="font-medium text-slate-800">
                      {effectiveEmotionPreset.label}
                    </span>
                  </p>

                  <button
                    type="button"
                    disabled={isBusy || totalDubChars === 0}
                    onClick={() => void handleRerenderWithEditedScript()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {stage === "rendering" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    <span>Dib u Xir Codadka & Lip-Sync</span>
                  </button>
                </div>

                {analysis.originalTranscript && (
                  <details className="pt-3 border-t border-slate-100">
                    <summary className="text-xs font-medium text-slate-600 cursor-pointer hover:text-slate-900">
                      Eeg qoraalkii asalka ahaa ({analysis.detectedLanguage})
                    </summary>
                    <p className="mt-2 text-xs leading-relaxed text-slate-600 bg-slate-50 rounded-lg p-3 whitespace-pre-wrap">
                      {analysis.originalTranscript}
                    </p>
                  </details>
                )}
              </div>
            </div>
          )}
        </section>

        {/* Right 5 Cols: Multi-Speaker Cast Mode, Lip-Sync Timing, Voice, Emotion & Launch */}
        <aside className="lg:col-span-5 bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
          {/* Speaker Cast Mode & Lip-Sync Calibration */}
          <div className="p-5 space-y-4">
            <div>
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900 mb-2">
                <Users className="h-4 w-4 text-teal-700" />
                <span>Habka Codadka (Speakers)</span>
              </span>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => setSpeakerCastMode("auto_multi")}
                  className={`px-2.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    speakerCastMode === "auto_multi"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Qof Kasta Codkiisa
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => setSpeakerCastMode("single")}
                  className={`px-2.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    speakerCastMode === "single"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Hal Cod oo Keliya
                </button>
              </div>
              <p className="text-[11px] text-slate-500 mt-1.5">
                {speakerCastMode === "auto_multi"
                  ? "Nidaamku wuxuu kala saaraa dadka hadlaya, qof kastana wuxuu siiyaa cod u gaar ah."
                  : "Video-ga oo dhan waxaa lagu dub-gareynayaa hal cod oo aad hoos ka doorato."}
              </p>
            </div>

            <div>
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900 mb-2">
                <Clock className="h-4 w-4 text-teal-700" />
                <span>Habka Lip-Sync (Afka & Codka)</span>
              </span>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => setSyncMode("lip_sync")}
                  className={`px-2.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    syncMode === "lip_sync"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Lip-Sync Sax ah
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => setSyncMode("continuous")}
                  className={`px-2.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    syncMode === "continuous"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Cod Joogto ah
                </button>
              </div>
            </div>

            {syncMode === "lip_sync" && (
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                    <SlidersHorizontal className="h-3.5 w-3.5 text-teal-700" />
                    <span>Hagaajinta Waqtiga Afka (Offset)</span>
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-teal-800">
                    {lipSyncOffsetMs > 0 ? `+${lipSyncOffsetMs}` : lipSyncOffsetMs} ms
                  </span>
                </div>
                <input
                  type="range"
                  min={-500}
                  max={500}
                  step={50}
                  disabled={isBusy}
                  value={lipSyncOffsetMs}
                  onChange={(e) => setLipSyncOffsetMs(Number(e.target.value))}
                  aria-label="Hagaajinta Waqtiga Afka"
                  className="w-full accent-teal-700 cursor-pointer"
                />
                <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono tabular-nums">
                  <span>-500ms (Hor mari)</span>
                  <button
                    type="button"
                    onClick={() => setLipSyncOffsetMs(0)}
                    className="text-teal-700 hover:underline cursor-pointer"
                  >
                    0 ms (Toos)
                  </button>
                  <span>+500ms (Dib u dhig)</span>
                </div>
              </div>
            )}
          </div>

          {/* Source Language Hint */}
          <div className="p-5 space-y-2">
            <label
              htmlFor="video-source-lang"
              className="block text-sm font-semibold text-slate-900"
            >
              Luqadda Video-ga Asalka ah
            </label>
            <select
              id="video-source-lang"
              value={sourceLang}
              disabled={isBusy}
              onChange={(e) => setSourceLang(e.target.value)}
              className="w-full px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
            >
              {SOURCE_LANGUAGE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Fallback / Single Voice Selection */}
          <div className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                {speakerCastMode === "single"
                  ? "Codka Dubbing-ka"
                  : "Codka Aasaasiga ah (Haddii loo baahdo)"}
              </h3>
              <span className="text-xs text-slate-500">
                {selectedPersona.somaliName} ({selectedPersona.genderLabel})
              </span>
            </div>

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
              {VOICE_PERSONAS.map((persona) => {
                const isSelected = persona.id === selectedVoice;
                return (
                  <button
                    key={persona.id}
                    type="button"
                    disabled={isBusy}
                    onClick={() => setSelectedVoice(persona.id)}
                    className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      isSelected
                        ? "bg-teal-50/70"
                        : "bg-white hover:bg-slate-50"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs">
                        <span
                          className={`font-semibold ${
                            isSelected ? "text-teal-900" : "text-slate-900"
                          }`}
                        >
                          {persona.somaliName}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                        <span className="text-slate-500">
                          {persona.genderLabel}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                        <span className="text-slate-600 truncate">
                          {persona.roleTitle}
                        </span>
                      </div>
                    </div>
                    <span
                      className={`h-4 w-4 rounded-full border flex items-center justify-center shrink-0 ${
                        isSelected
                          ? "border-teal-700 bg-teal-700 text-white"
                          : "border-slate-300 bg-white"
                      }`}
                    >
                      {isSelected && <Check className="h-2.5 w-2.5" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Emotion Selection */}
          <div className="p-5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                Shucuurta Guud ee Codka
              </h3>
              <span className="text-xs text-teal-700 font-medium truncate">
                {selectedEmotionId === "auto"
                  ? "Si Toos ah (Video-ga)"
                  : effectiveEmotionPreset.label}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => setSelectedEmotionId("auto")}
                className={`col-span-2 px-3 py-2 text-xs font-medium rounded-lg border text-left flex items-center gap-1.5 transition-colors cursor-pointer ${
                  selectedEmotionId === "auto"
                    ? "bg-teal-50 border-teal-700 text-teal-900"
                    : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                }`}
              >
                <Sparkles className="h-3.5 w-3.5 text-teal-700 shrink-0" />
                <span>Si Toos ah u Waafaji Dareenka Video-ga</span>
              </button>
              {EMOTION_PRESETS.slice(0, 6).map((emo) => {
                const active = emo.id === selectedEmotionId;
                return (
                  <button
                    key={emo.id}
                    type="button"
                    disabled={isBusy}
                    onClick={() => setSelectedEmotionId(emo.id)}
                    className={`px-2.5 py-2 text-xs font-medium rounded-lg border text-left truncate transition-colors cursor-pointer ${
                      active
                        ? "bg-teal-50 border-teal-700 text-teal-900"
                        : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    {emo.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Audio Mixing & Quality */}
          <div className="p-5 space-y-4">
            <div>
              <span className="block text-xs font-semibold text-slate-900 mb-2">
                Codka Asalka ah ee Video-ga
              </span>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => setAudioMix("replace")}
                  className={`px-2.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    audioMix === "replace"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Beddel 100% Soomaali
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => setAudioMix("duck")}
                  className={`px-2.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    audioMix === "duck"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  La Dhex Dar (15% Asal)
                </button>
              </div>
            </div>

            <div>
              <span className="block text-xs font-semibold text-slate-900 mb-2">
                Tayada Codka
              </span>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => setQuality("expressive")}
                  className={`px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    quality === "expressive"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Tayo Sare
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => setQuality("fast")}
                  className={`px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    quality === "fast"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Degdeg ah
                </button>
              </div>
            </div>

            <button
              type="button"
              disabled={!selectedFile || isBusy}
              onClick={() => void handleStartAutoDub()}
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-gradient-to-r from-slate-900 via-teal-900 to-teal-700 hover:from-slate-800 hover:to-teal-800 disabled:opacity-50 disabled:cursor-not-allowed rounded-xl shadow-sm transition-all whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
            >
              {stage === "analyzing" ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Waa la aqoonsanayaa Speakers & Afka...</span>
                </>
              ) : stage === "rendering" ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Waa la xirayaa Codadka & Lip-Sync...</span>
                </>
              ) : (
                <>
                  <Volume2 className="h-4 w-4" />
                  <span>U Beddel Video Soomaali (Speakers & Lip-Sync)</span>
                </>
              )}
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
