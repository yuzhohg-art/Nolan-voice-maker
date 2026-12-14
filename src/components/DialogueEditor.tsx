import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Eraser,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Users,
  Volume2,
} from "lucide-react";
import type {
  DialogueLine,
  DialogueSpeaker,
  PrebuiltVoiceName,
} from "../types/voice";
import { EMOTION_PRESETS, VOICE_PERSONAS } from "../types/voice";

const MAX_DIALOGUE_SPEAKERS = 5;

const SPEAKER_BORDER_ACCENTS = [
  "border-l-teal-600",
  "border-l-slate-700",
  "border-l-amber-600",
  "border-l-sky-600",
  "border-l-indigo-600",
];

const SPEAKER_CHIP_CLASSES = [
  "bg-teal-50 border-teal-200 text-teal-900",
  "bg-slate-100 border-slate-200 text-slate-800",
  "bg-amber-50 border-amber-200 text-amber-900",
  "bg-sky-50 border-sky-200 text-sky-900",
  "bg-indigo-50 border-indigo-200 text-indigo-900",
];

interface DialogueEditorProps {
  speakers: DialogueSpeaker[];
  lines: DialogueLine[];
  isGenerating: boolean;
  isFormatting: boolean;
  onChangeSpeakers: (speakers: DialogueSpeaker[]) => void;
  onRenameSpeaker: (speakerId: string, newName: string) => void;
  onChangeLines: (lines: DialogueLine[]) => void;
  onGenerateDialogueAudio: () => void;
  onFormatFromTopic: (topic: string) => Promise<void>;
  onClearDialogue: () => void;
}

export function DialogueEditor({
  speakers,
  lines,
  isGenerating,
  isFormatting,
  onChangeSpeakers,
  onRenameSpeaker,
  onChangeLines,
  onGenerateDialogueAudio,
  onFormatFromTopic,
  onClearDialogue,
}: DialogueEditorProps) {
  const [topicInput, setTopicInput] = useState("");
  const [previewingSpeakerId, setPreviewingSpeakerId] = useState<string | null>(
    null
  );
  const [previewError, setPreviewError] = useState<string | null>(null);
  const sampleAudioRef = useRef<HTMLAudioElement | null>(null);
  const sampleCacheRef = useRef<Map<string, string>>(new Map());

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

  const addLine = () => {
    const lastSpeaker = lines[lines.length - 1]?.speaker;
    const lastIdx = speakers.findIndex((s) => s.name === lastSpeaker);
    const nextSpeaker =
      speakers[(lastIdx + 1) % speakers.length]?.name || speakers[0]?.name || "Xaliimo";
    onChangeLines([
      ...lines,
      {
        id: `line-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        speaker: nextSpeaker,
        text: "",
      },
    ]);
  };

  const updateLine = (id: string, patch: Partial<DialogueLine>) => {
    onChangeLines(lines.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  };

  const removeLine = (id: string) => {
    if (lines.length <= 1) return;
    onChangeLines(lines.filter((l) => l.id !== id));
  };

  const handleAddSpeaker = () => {
    if (speakers.length >= MAX_DIALOGUE_SPEAKERS) return;
    const usedVoices = new Set(speakers.map((s) => s.voiceName));
    const nextPersona =
      VOICE_PERSONAS.find((v) => !usedVoices.has(v.id)) ||
      VOICE_PERSONAS[speakers.length % VOICE_PERSONAS.length];

    const existingNames = new Set(speakers.map((s) => s.name.toLowerCase()));
    const candidateName = existingNames.has(nextPersona.somaliName.toLowerCase())
      ? `Qofka ${speakers.length + 1}aad`
      : nextPersona.somaliName;

    onChangeSpeakers([
      ...speakers,
      {
        id: `spk-${Date.now().toString(36)}`,
        name: candidateName,
        voiceName: nextPersona.id,
        emotionId: "neutral",
      },
    ]);
  };

  const handleRemoveSpeaker = (sp: DialogueSpeaker) => {
    if (speakers.length <= 2) return;
    const remaining = speakers.filter((s) => s.id !== sp.id);
    const fallbackName = remaining[0].name;
    onChangeSpeakers(remaining);
    onChangeLines(
      lines.map((l) =>
        l.speaker === sp.name ? { ...l, speaker: fallbackName } : l
      )
    );
  };

  const handlePreviewSpeaker = async (sp: DialogueSpeaker) => {
    setPreviewError(null);
    const emo =
      EMOTION_PRESETS.find((e) => e.id === sp.emotionId) || EMOTION_PRESETS[0];
    const cacheKey = `${sp.voiceName}|${sp.emotionId}`;

    if (sampleAudioRef.current) {
      sampleAudioRef.current.pause();
    }

    const playUrl = (url: string) => {
      const audio = new Audio(url);
      sampleAudioRef.current = audio;
      void audio.play().catch(() => undefined);
    };

    const cached = sampleCacheRef.current.get(cacheKey);
    if (cached) {
      playUrl(cached);
      return;
    }

    setPreviewingSpeakerId(sp.id);
    try {
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "single",
          text: `Salaan wanaagsan, magacaygu waa ${sp.name}.`,
          voiceName: sp.voiceName,
          style: `Native Somali conversational voice. ${emo.promptTone}`,
          quality: "fast",
        }),
      });
      const payload = (await res.json()) as { audioBase64?: string; error?: string };
      if (!res.ok || !payload.audioBase64) {
        throw new Error(payload.error || "Codka tijaabada lama soo saarin.");
      }
      const bin = atob(payload.audioBase64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
      const url = URL.createObjectURL(new Blob([bytes], { type: "audio/wav" }));
      sampleCacheRef.current.set(cacheKey, url);
      playUrl(url);
    } catch (err) {
      setPreviewError(
        err instanceof Error ? err.message : "Tijaabada codka way fashilantay."
      );
    } finally {
      setPreviewingSpeakerId(null);
    }
  };

  const handleAutoCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!topicInput.trim()) return;
    await onFormatFromTopic(topicInput.trim());
    setTopicInput("");
  };

  const totalChars = lines.reduce((sum, l) => sum + l.text.trim().length, 0);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Qoraalka Wada-hadalka ({speakers.length} Speakers)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Ku habboon wareysiyada, barnaamijyada idaacadda, ama sheekooyinka codad badan.
            </p>
          </div>
          <span
            className={`text-xs font-mono tabular-nums whitespace-nowrap ${
              totalChars > 10000 ? "text-rose-700 font-semibold" : "text-slate-500"
            }`}
          >
            {lines.length} sadar · {totalChars.toLocaleString()} / 10,000 xaraf
          </span>
        </div>

        <form
          onSubmit={handleAutoCreate}
          className="px-6 py-3.5 bg-slate-50/70 border-b border-slate-200 flex flex-col sm:flex-row gap-2.5"
        >
          <input
            type="text"
            value={topicInput}
            onChange={(e) => setTopicInput(e.target.value)}
            placeholder="Geli mawduuc ama qoraal kooban si loogu beddelo wada-hadal Soomaali ah..."
            className="flex-1 min-w-0 px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-700"
          />
          <button
            type="submit"
            disabled={isFormatting || !topicInput.trim()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5 text-teal-700" />
            <span>{isFormatting ? "Diyaarinaya..." : "Diyaari Wada-hadal"}</span>
          </button>
        </form>

        <div className="divide-y divide-slate-100">
          {lines.map((line, index) => {
            const spIndex = Math.max(
              0,
              speakers.findIndex((s) => s.name === line.speaker)
            );
            const chipClass =
              SPEAKER_CHIP_CLASSES[spIndex % SPEAKER_CHIP_CLASSES.length];

            return (
              <div key={line.id} className="px-6 py-4 flex items-start gap-3">
                <div className="pt-1 shrink-0">
                  <select
                    aria-label={`Qofka hadlaya sadarka ${index + 1}`}
                    value={
                      speakers.some((s) => s.name === line.speaker)
                        ? line.speaker
                        : speakers[0]?.name || ""
                    }
                    onChange={(e) =>
                      updateLine(line.id, { speaker: e.target.value })
                    }
                    className={`min-w-[116px] px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer focus:outline-none focus:border-teal-700 ${chipClass}`}
                  >
                    {speakers.map((sp) => (
                      <option key={sp.id} value={sp.name}>
                        {sp.name}
                      </option>
                    ))}
                  </select>
                </div>

                <textarea
                  rows={2}
                  value={line.text}
                  onChange={(e) => updateLine(line.id, { text: e.target.value })}
                  placeholder={`Sadarka ${index + 1} ee ${line.speaker}...`}
                  className="flex-1 min-w-0 px-3 py-2 text-sm leading-relaxed text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700 resize-y"
                />

                <button
                  type="button"
                  onClick={() => removeLine(line.id)}
                  disabled={lines.length <= 1}
                  aria-label="Tirtir sadarkan"
                  className="p-2 text-slate-400 hover:text-rose-600 disabled:opacity-30 disabled:cursor-not-allowed transition-colors shrink-0 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            );
          })}
        </div>

        {totalChars >= 10000 && (
          <div className="mx-6 mb-4 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2 text-xs text-amber-950">
              <AlertCircle className="h-4 w-4 text-amber-700 mt-0.5 shrink-0" />
              <span>
                Xadka 10,000 xaraf waa la gaaray. Guji Clear Data si aad u bilowdo 10,000 xaraf oo cusub.
              </span>
            </div>
            <button
              type="button"
              onClick={onClearDialogue}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Eraser className="h-3.5 w-3.5" />
              <span>Clear Data · Bilow 10k Cusub</span>
            </button>
          </div>
        )}

        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50/50 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={addLine}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Ku Dar Sadar Cusub</span>
            </button>

            <button
              type="button"
              disabled={totalChars === 0}
              onClick={onClearDialogue}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Eraser className="h-3.5 w-3.5" />
              <span>Clear Data</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onGenerateDialogueAudio}
            disabled={isGenerating || totalChars === 0 || totalChars > 10000}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Volume2 className="h-4 w-4" />
            <span>
              {isGenerating ? "Waa la abuurayaa..." : "Samee Codka Wada-hadalka"}
            </span>
          </button>
        </div>
      </div>

      <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
        <div className="px-5 py-4 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 inline-flex items-center gap-1.5">
              <Users className="h-4 w-4 text-teal-700" />
              <span>Speakers ({speakers.length}/5)</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Qof kasta cod & shucuur u gaar ah sii.
            </p>
          </div>

          {speakers.length < MAX_DIALOGUE_SPEAKERS && (
            <button
              type="button"
              onClick={handleAddSpeaker}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Ku Dar Qof</span>
            </button>
          )}
        </div>

        {previewError && (
          <div className="px-5 py-2.5 bg-rose-50 text-xs text-rose-800">
            {previewError}
          </div>
        )}

        {speakers.map((sp, idx) => {
          const borderAccent =
            SPEAKER_BORDER_ACCENTS[idx % SPEAKER_BORDER_ACCENTS.length];
          const isPreviewing = previewingSpeakerId === sp.id;
          return (
            <div
              key={sp.id}
              className={`p-4 sm:p-5 border-l-4 ${borderAccent} space-y-2.5`}
            >
              <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
                <span className="font-semibold text-slate-800">
                  Qofka {idx + 1}aad
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isPreviewing}
                    onClick={() => void handlePreviewSpeaker(sp)}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                  >
                    {isPreviewing ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Volume2 className="h-3 w-3 text-teal-700" />
                    )}
                    <span>Dhageyso</span>
                  </button>
                  {speakers.length > 2 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveSpeaker(sp)}
                      aria-label={`Ka saar ${sp.name}`}
                      className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <input
                type="text"
                value={sp.name}
                onChange={(e) => onRenameSpeaker(sp.id, e.target.value)}
                placeholder={`Magaca ${idx + 1}aad`}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-teal-700"
              />

              <select
                value={sp.voiceName}
                onChange={(e) =>
                  onChangeSpeakers(
                    speakers.map((item) =>
                      item.id === sp.id
                        ? { ...item, voiceName: e.target.value as PrebuiltVoiceName }
                        : item
                    )
                  )
                }
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-teal-700"
              >
                {VOICE_PERSONAS.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.somaliName} ({v.genderLabel}) — {v.roleTitle}
                  </option>
                ))}
              </select>

              <select
                aria-label={`Shucuurta ${sp.name}`}
                value={sp.emotionId}
                onChange={(e) =>
                  onChangeSpeakers(
                    speakers.map((item) =>
                      item.id === sp.id ? { ...item, emotionId: e.target.value } : item
                    )
                  )
                }
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:bg-white focus:border-teal-700"
              >
                {EMOTION_PRESETS.map((emo) => (
                  <option key={emo.id} value={emo.id}>
                    Shucuur: {emo.label}
                  </option>
                ))}
              </select>
            </div>
          );
        })}
      </aside>
    </div>
  );
}
