import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { onAuthStateChanged, signInWithPopup, signOut } from "firebase/auth";
import type { User } from "firebase/auth";
import {
  AlertCircle,
  BookOpen,
  Bookmark,
  Check,
  ChevronDown,
  Clapperboard,
  CreditCard,
  Eraser,
  Languages,
  Loader2,
  LogOut,
  Mail,
  MailOpen,
  MessageCircle,
  MessageSquare,
  RefreshCw,
  Share2,
  Shield,
  Sparkles,
  Volume2,
} from "lucide-react";
import { AdminDashboardView } from "./components/AdminDashboardView";
import { AudioPlayerDeck } from "./components/AudioPlayerDeck";
import { DialogueEditor } from "./components/DialogueEditor";
import { LoginScreen } from "./components/LoginScreen";
import { OnboardingGuideModal } from "./components/OnboardingGuideModal";
import { PageLoader } from "./components/PageLoader";
import { PlanEnvelopeModal } from "./components/PlanEnvelopeModal";
import { PricingPlansView } from "./components/PricingPlansView";
import { SavedClipsView } from "./components/SavedClipsView";
import { ShareModal } from "./components/ShareModal";
import { VideoDubStudio } from "./components/VideoDubStudio";
import { auth, googleProvider } from "./firebase";
import {
  deleteClipFromFirestore,
  getCurrentUsageMonth,
  getEffectiveQuota,
  isUserAdmin,
  loadUserClipsFromFirestore,
  logActivityEvent,
  markInboxRead,
  markOnboardingCompleted,
  requestPlanUpgrade,
  saveClipToFirestore,
  subscribeToUserProfile,
  syncUserOnSignIn,
} from "./services/userService";
import type { UserProfileDoc } from "./services/userService";
import type {
  ActiveTab,
  DialogueLine,
  DialogueSpeaker,
  GeneratedClip,
  PrebuiltVoiceName,
  SynthesisQuality,
} from "./types/voice";
import {
  EMOTION_PRESETS,
  SOMALI_SAMPLES,
  STYLE_PRESETS,
  SUBSCRIPTION_PLANS,
  VOICE_PERSONAS,
} from "./types/voice";
import {
  base64WavToObjectUrl,
  estimateReadingSeconds,
  formatDuration,
} from "./utils/audio";

const STORAGE_KEY = "codka_saved_clips_v1";
const WHATSAPP_SUPPORT_URL = "https://wa.me/252905149657?s=t";

function loadSavedClips(): GeneratedClip[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, 30);
  } catch {
    return [];
  }
}

function persistClips(clips: GeneratedClip[]) {
  try {
    const serializable = clips.slice(0, 30).map(({ audioUrl: _omit, ...rest }) => rest);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(serializable));
  } catch {
    // Ignore storage quota errors
  }
}

export default function App() {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);
  const queueTailRef = useRef<Promise<void>>(Promise.resolve());

  // Auth, Page Loading & Profile state
  const [authReady, setAuthReady] = useState(false);
  const [splashDone, setSplashDone] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfileDoc | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [showEnvelopeModal, setShowEnvelopeModal] = useState(false);
  const [shareModalState, setShareModalState] = useState<{
    isOpen: boolean;
    clipTitle?: string;
    clipPreview?: string;
  }>({ isOpen: false });
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);

  const [activeTab, setActiveTab] = useState<ActiveTab>("studio");

  // Sequential task queue & loading progress state
  const [activeTaskLabel, setActiveTaskLabel] = useState<string | null>(null);
  const [queuedCount, setQueuedCount] = useState(0);
  const [taskProgress, setTaskProgress] = useState(0);

  // Single-speaker studio state
  const [text, setText] = useState<string>(SOMALI_SAMPLES[0].text);
  const [selectedVoice, setSelectedVoice] = useState<PrebuiltVoiceName>("Kore");
  const [selectedStyleId, setSelectedStyleId] = useState<string>("interpreter");
  const [selectedEmotionId, setSelectedEmotionId] = useState<string>("neutral");
  const [customStylePrompt, setCustomStylePrompt] = useState<string>(
    STYLE_PRESETS[0].promptStyle
  );
  const [quality, setQuality] = useState<SynthesisQuality>("expressive");

  // Multi-speaker dialogue state (2 to 5 speakers)
  const [dialogueSpeakers, setDialogueSpeakers] = useState<DialogueSpeaker[]>([
    { id: "spk-a", name: "Xaliimo", voiceName: "Kore", emotionId: "joyful" },
    { id: "spk-b", name: "Cabdi", voiceName: "Charon", emotionId: "neutral" },
  ]);
  const [dialogueLines, setDialogueLines] = useState<DialogueLine[]>([
    {
      id: "init-1",
      speaker: "Xaliimo",
      text: "Soo dhawaada dhageystayaal, maanta waxaan eegaynaa sida qoraalka Soomaaliga loogu beddelo cod turjumaan tayo sare leh.",
    },
    {
      id: "init-2",
      speaker: "Cabdi",
      text: "Waad ku mahadsan tahay Xaliimo. Tani waxay si weyn u caawinaysaa warbaahinta, waxbarashada, iyo dadka jecel inay afka Soomaaliga ku dhageystaan qoraallada.",
    },
  ]);

  // Generation, text preparation, and history state
  const [batchNumber, setBatchNumber] = useState(1);
  const [clips, setClips] = useState<GeneratedClip[]>(() => loadSavedClips());
  const [activeClipId, setActiveClipId] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isPreparingText, setIsPreparingText] = useState(false);
  const [preparingAction, setPreparingAction] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [quotaBlocked, setQuotaBlocked] = useState(false);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);

  const isAdmin = useMemo(
    () => isUserAdmin(user, userProfile),
    [user, userProfile]
  );

  const quota = useMemo(() => getEffectiveQuota(userProfile), [userProfile]);

  useEffect(() => {
    const timer = window.setTimeout(() => setSplashDone(true), 420);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!activeTaskLabel) {
      setTaskProgress(0);
      return;
    }
    setTaskProgress(16);
    const interval = window.setInterval(() => {
      setTaskProgress((prev) => {
        if (prev >= 88) return prev;
        return Math.min(88, prev + (prev < 50 ? 9 : 4));
      });
    }, 450);
    return () => window.clearInterval(interval);
  }, [activeTaskLabel]);

  const runQueuedTask = useCallback(
    async <T,>(label: string, fn: () => Promise<T>): Promise<T> => {
      setQueuedCount((c) => c + 1);
      const prevTail = queueTailRef.current;

      let resolveResult!: (value: T) => void;
      let rejectResult!: (reason?: unknown) => void;
      const resultPromise = new Promise<T>((res, rej) => {
        resolveResult = res;
        rejectResult = rej;
      });

      queueTailRef.current = prevTail
        .catch(() => undefined)
        .then(async () => {
          setQueuedCount((c) => Math.max(0, c - 1));
          setActiveTaskLabel(label);
          try {
            const value = await fn();
            setTaskProgress(100);
            resolveResult(value);
          } catch (err) {
            rejectResult(err);
          } finally {
            // Brief pacing pause so consecutive jobs never flood the server
            await new Promise((r) => setTimeout(r, 450));
            setActiveTaskLabel(null);
          }
        });

      return resultPromise;
    },
    []
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);

      if (!firebaseUser) {
        setUserProfile(null);
        setShowOnboarding(false);
        setShowEnvelopeModal(false);
        setActiveTab("studio");
        return;
      }

      void (async () => {
        try {
          const { profile, shouldShowOnboarding } =
            await syncUserOnSignIn(firebaseUser);
          setUserProfile(profile);
          if (shouldShowOnboarding) {
            setShowOnboarding(true);
          }
          const remoteClips = await loadUserClipsFromFirestore(firebaseUser.uid);
          if (remoteClips.length > 0) {
            setClips((prev) => {
              const sessionAudioById = new Map(
                prev.filter((p) => p.audioUrl).map((p) => [p.id, p.audioUrl])
              );
              const merged = remoteClips.map((rc) => ({
                ...rc,
                audioUrl: sessionAudioById.get(rc.id),
              }));
              const remoteIds = new Set(merged.map((m) => m.id));
              const localOnly = prev.filter((p) => !remoteIds.has(p.id));
              return [...localOnly, ...merged].slice(0, 50);
            });
          }
        } catch (err) {
          setAuthError(
            err instanceof Error ? err.message : "Xogta akoonka lama helin."
          );
        }
      })();
    });

    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!user?.uid) return;
    const unsubscribe = subscribeToUserProfile(user.uid, (liveProfile) => {
      setUserProfile(liveProfile);
    });
    return unsubscribe;
  }, [user?.uid]);

  useEffect(() => {
    persistClips(clips);
  }, [clips]);

  useEffect(() => {
    if (!accountMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        accountMenuRef.current &&
        !accountMenuRef.current.contains(e.target as Node)
      ) {
        setAccountMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setAccountMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [accountMenuOpen]);

  const activeClip = useMemo(
    () => clips.find((c) => c.id === activeClipId) || null,
    [clips, activeClipId]
  );

  const selectedPersona = useMemo(
    () => VOICE_PERSONAS.find((v) => v.id === selectedVoice) || VOICE_PERSONAS[0],
    [selectedVoice]
  );

  const selectedStylePreset = useMemo(
    () => STYLE_PRESETS.find((s) => s.id === selectedStyleId) || STYLE_PRESETS[0],
    [selectedStyleId]
  );

  const selectedEmotionPreset = useMemo(
    () =>
      EMOTION_PRESETS.find((e) => e.id === selectedEmotionId) ||
      EMOTION_PRESETS[0],
    [selectedEmotionId]
  );

  const wordCount = useMemo(
    () => text.trim().split(/\s+/).filter(Boolean).length,
    [text]
  );
  const estimatedSecs = useMemo(() => estimateReadingSeconds(text), [text]);

  const handleSelectStylePreset = (presetId: string) => {
    setSelectedStyleId(presetId);
    const found = STYLE_PRESETS.find((s) => s.id === presetId);
    if (found) {
      setCustomStylePrompt(found.promptStyle);
    }
  };

  const handleApplySample = (sampleId: string) => {
    const sample = SOMALI_SAMPLES.find((s) => s.id === sampleId);
    if (!sample) return;
    setText(sample.text);
    setSelectedVoice(sample.recommendedVoice);
    handleSelectStylePreset(sample.recommendedStyleId);
    if (sample.recommendedEmotionId) {
      setSelectedEmotionId(sample.recommendedEmotionId);
    }
    setErrorMessage(null);
    setQuotaBlocked(false);
    setNoticeMessage(null);
  };

  const handlePrepareText = async (
    action: "translate_to_somali" | "polish_somali"
  ) => {
    const sourceText = text.trim();
    if (!sourceText) {
      setErrorMessage("Fadlan marka hore qor ama geli qoraal.");
      return;
    }

    setErrorMessage(null);
    setQuotaBlocked(false);
    setNoticeMessage(null);
    setIsPreparingText(true);
    setPreparingAction(action);

    const taskLabel =
      action === "translate_to_somali"
        ? "Qoraalka waa la turjumayaa (1 shaqo markiiba)..."
        : "Qoraalka waa la hagaajinayaa (1 shaqo markiiba)...";

    try {
      const data = await runQueuedTask(taskLabel, async () => {
        const response = await fetch("/api/prepare-text", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: sourceText, action }),
        });

        const parsed = (await response.json()) as { text?: string; error?: string };
        if (!response.ok || !parsed.text) {
          throw new Error(parsed.error || "Lama diyaarin karin qoraalka.");
        }
        return parsed;
      });

      setText(data.text!);
      setNoticeMessage(
        action === "translate_to_somali"
          ? "Qoraalka waxaa loo turjumay Af-Soomaali faseex ah."
          : "Qoraalka waa la hagaajiyay oo loo diyaariyay akhriska codka."
      );
      if (user) {
        void logActivityEvent({
          user,
          actionType: action === "translate_to_somali" ? "translate" : "polish",
          charCount: sourceText.length,
          voiceName: "",
          modelUsed: "gemini-4-hydrogen",
          status: "success",
          currentProfileUsageMonth: userProfile?.usageMonth,
        }).catch(() => undefined);
      }
    } catch (err) {
      if (user) {
        void logActivityEvent({
          user,
          actionType: action === "translate_to_somali" ? "translate" : "polish",
          charCount: sourceText.length,
          voiceName: "",
          modelUsed: "gemini-4-hydrogen",
          status: "error",
          currentProfileUsageMonth: userProfile?.usageMonth,
        }).catch(() => undefined);
      }
      setErrorMessage(
        err instanceof Error ? err.message : "Khalad ayaa ka dhacay diyaarinta qoraalka."
      );
    } finally {
      setIsPreparingText(false);
      setPreparingAction(null);
    }
  };

  const handleGenerateSingle = async (overrideClip?: GeneratedClip) => {
    const targetText = (overrideClip ? overrideClip.fullText : text).trim();
    const targetVoice = overrideClip ? overrideClip.voiceName : selectedVoice;
    const baseStyle = overrideClip
      ? overrideClip.stylePrompt
      : `${customStylePrompt.trim() || selectedStylePreset.promptStyle} ${selectedEmotionPreset.promptTone}`;
    const targetStylePrompt = baseStyle.trim();
    const targetQuality = overrideClip ? overrideClip.quality : quality;
    const persona =
      VOICE_PERSONAS.find((v) => v.id === targetVoice) || VOICE_PERSONAS[0];
    const targetStyleLabel = overrideClip
      ? overrideClip.styleLabel
      : `${persona.somaliName} · ${selectedStylePreset.label} · ${selectedEmotionPreset.label}`;

    if (!targetText) {
      setErrorMessage("Fadlan qor qoraal Soomaali ah si cod loogu beddelo.");
      textareaRef.current?.focus();
      return;
    }

    if (!isAdmin && quota.monthlyCharsUsed + targetText.length > quota.monthlyCharLimit) {
      setQuotaBlocked(true);
      setErrorMessage(
        `Waxaad gaartay xadkaaga bishan (${quota.monthlyCharsUsed.toLocaleString()} / ${quota.monthlyCharLimit.toLocaleString()} xaraf). Fadlan dooro qorshaha $0.25 (100k xaraf) ama $0.50 (200k xaraf) si aad u sii wado.`
      );
      return;
    }

    setErrorMessage(null);
    setQuotaBlocked(false);
    setNoticeMessage(null);
    setIsGenerating(true);

    try {
      const data = await runQueuedTask(
        `Abuurista codka ${persona.somaliName} (${selectedEmotionPreset.label})...`,
        async () => {
          const response = await fetch("/api/tts", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              mode: "single",
              text: targetText,
              voiceName: targetVoice,
              style: targetStylePrompt,
              quality: targetQuality,
            }),
          });

          const parsed = (await response.json()) as {
            audioBase64?: string;
            modelUsed?: string;
            error?: string;
          };

          if (!response.ok || !parsed.audioBase64) {
            throw new Error(parsed.error || "Cod lama soo saarin.");
          }
          return parsed;
        }
      );

      const { url } = base64WavToObjectUrl(data.audioBase64!);

      if (overrideClip) {
        setClips((prev) =>
          prev.map((c) => (c.id === overrideClip.id ? { ...c, audioUrl: url } : c))
        );
        setActiveClipId(overrideClip.id);
      } else {
        const cleanPreview =
          targetText.length > 110 ? `${targetText.slice(0, 110)}...` : targetText;
        const firstLine = targetText.split(/[.!?]/)[0]?.trim() || "Cod Soomaali ah";
        const clipTitle =
          firstLine.length > 48 ? `${firstLine.slice(0, 48)}...` : firstLine;

        const newClip: GeneratedClip = {
          id: `clip-${Date.now()}`,
          mode: "single",
          title: clipTitle,
          textPreview: cleanPreview,
          fullText: targetText,
          voiceName: targetVoice,
          styleLabel: targetStyleLabel,
          stylePrompt: targetStylePrompt,
          quality: targetQuality,
          modelUsed: data.modelUsed || "gemini-3.8-flash-tts",
          createdAt: new Date().toISOString(),
          audioUrl: url,
        };

        setClips((prev) => [newClip, ...prev]);
        setActiveClipId(newClip.id);
        if (user) {
          void saveClipToFirestore(user.uid, newClip).catch(() => undefined);
        }
      }

      if (user) {
        const currentMonth = getCurrentUsageMonth();
        setUserProfile((prev) =>
          prev
            ? {
                ...prev,
                usageMonth: currentMonth,
                monthlyCharsUsed:
                  prev.usageMonth === currentMonth
                    ? (prev.monthlyCharsUsed || 0) + targetText.length
                    : targetText.length,
                totalGenerations: (prev.totalGenerations || 0) + 1,
                totalCharacters: (prev.totalCharacters || 0) + targetText.length,
              }
            : prev
        );
        void logActivityEvent({
          user,
          actionType: "tts_single",
          charCount: targetText.length,
          voiceName: targetVoice,
          modelUsed: data.modelUsed || "gemini-3.8-flash-tts",
          status: "success",
          currentProfileUsageMonth: userProfile?.usageMonth,
        }).catch(() => undefined);
      }
    } catch (err) {
      if (user) {
        void logActivityEvent({
          user,
          actionType: "tts_single",
          charCount: targetText.length,
          voiceName: targetVoice,
          modelUsed: targetQuality === "fast" ? "gemini-3.8-flash-lite-tts" : "gemini-3.8-flash-tts",
          status: "error",
          currentProfileUsageMonth: userProfile?.usageMonth,
        }).catch(() => undefined);
      }
      setErrorMessage(
        err instanceof Error ? err.message : "Khalad ayaa ka dhacay abuurista codka."
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleGenerateDialogue = async (overrideClip?: GeneratedClip) => {
    const lines = overrideClip?.dialogueLines || dialogueLines;
    const resolvedSpeakers =
      overrideClip?.speakers && overrideClip.speakers.length >= 2
        ? overrideClip.speakers
        : overrideClip?.speakerA && overrideClip?.speakerB
        ? [overrideClip.speakerA, overrideClip.speakerB]
        : dialogueSpeakers.map((sp) => {
            const emo =
              EMOTION_PRESETS.find((e) => e.id === sp.emotionId) ||
              EMOTION_PRESETS[0];
            return {
              name: sp.name.trim() || "Xaliimo",
              voiceName: sp.voiceName,
              style: `Native Somali conversational speaker with authentic cadence. ${emo.promptTone}`,
            };
          });

    const spA = resolvedSpeakers[0];
    const spB = resolvedSpeakers[1] || resolvedSpeakers[0];
    const speakersTitle = resolvedSpeakers.map((s) => s.name).join(", ");

    const validLines = lines.filter((l) => l.text.trim().length > 0);
    if (validLines.length === 0) {
      setErrorMessage("Fadlan geli ugu yaraan hal sadar oo wada-hadal ah.");
      return;
    }

    const totalDialogueChars = validLines.reduce((sum, l) => sum + l.text.trim().length, 0);
    if (!isAdmin && quota.monthlyCharsUsed + totalDialogueChars > quota.monthlyCharLimit) {
      setQuotaBlocked(true);
      setErrorMessage(
        `Waxaad gaartay xadkaaga bishan (${quota.monthlyCharsUsed.toLocaleString()} / ${quota.monthlyCharLimit.toLocaleString()} xaraf). Fadlan dooro qorshaha $0.25 (100k xaraf) ama $0.50 (200k xaraf) si aad u sii wado.`
      );
      return;
    }

    setErrorMessage(null);
    setQuotaBlocked(false);
    setNoticeMessage(null);
    setIsGenerating(true);

    try {
      const data = await runQueuedTask(
        `Abuurista wada-hadalka ${speakersTitle}...`,
        async () => {
          const response = await fetch("/api/tts", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              mode: "dialogue",
              speakers: resolvedSpeakers,
              speakerA: spA,
              speakerB: spB,
              dialogueLines: validLines.map((l) => ({
                speaker: l.speaker,
                text: l.text.trim(),
              })),
            }),
          });

          const parsed = (await response.json()) as {
            audioBase64?: string;
            modelUsed?: string;
            error?: string;
          };

          if (!response.ok || !parsed.audioBase64) {
            throw new Error(parsed.error || "Codka wada-hadalka lama soo saarin.");
          }
          return parsed;
        }
      );

      const { url } = base64WavToObjectUrl(data.audioBase64!);

      if (overrideClip) {
        setClips((prev) =>
          prev.map((c) => (c.id === overrideClip.id ? { ...c, audioUrl: url } : c))
        );
        setActiveClipId(overrideClip.id);
      } else {
        const fullText = validLines
          .map((l) => `${l.speaker}: ${l.text.trim()}`)
          .join("\n");
        const preview =
          fullText.length > 110 ? `${fullText.slice(0, 110)}...` : fullText;

        const newClip: GeneratedClip = {
          id: `dlg-${Date.now()}`,
          mode: "dialogue",
          title: `Wada-hadal: ${speakersTitle}`,
          textPreview: preview,
          fullText,
          voiceName: spA.voiceName,
          styleLabel: speakersTitle,
          stylePrompt: "Multi-speaker Somali dialogue",
          quality: "expressive",
          modelUsed: data.modelUsed || "gemini-3.8-flash-tts",
          createdAt: new Date().toISOString(),
          audioUrl: url,
          dialogueLines: validLines,
          speakers: resolvedSpeakers,
          speakerA: spA,
          speakerB: spB,
        };

        setClips((prev) => [newClip, ...prev]);
        setActiveClipId(newClip.id);
        if (user) {
          void saveClipToFirestore(user.uid, newClip).catch(() => undefined);
        }
      }

      if (user) {
        const currentMonth = getCurrentUsageMonth();
        setUserProfile((prev) =>
          prev
            ? {
                ...prev,
                usageMonth: currentMonth,
                monthlyCharsUsed:
                  prev.usageMonth === currentMonth
                    ? (prev.monthlyCharsUsed || 0) + totalDialogueChars
                    : totalDialogueChars,
                totalGenerations: (prev.totalGenerations || 0) + 1,
                totalCharacters: (prev.totalCharacters || 0) + totalDialogueChars,
              }
            : prev
        );
        void logActivityEvent({
          user,
          actionType: "tts_dialogue",
          charCount: totalDialogueChars,
          voiceName: resolvedSpeakers.map((s) => s.voiceName).join("+"),
          modelUsed: data.modelUsed || "gemini-3.8-flash-tts",
          status: "success",
          currentProfileUsageMonth: userProfile?.usageMonth,
        }).catch(() => undefined);
      }
    } catch (err) {
      if (user) {
        void logActivityEvent({
          user,
          actionType: "tts_dialogue",
          charCount: totalDialogueChars,
          voiceName: resolvedSpeakers.map((s) => s.voiceName).join("+"),
          modelUsed: "gemini-3.8-flash-tts",
          status: "error",
          currentProfileUsageMonth: userProfile?.usageMonth,
        }).catch(() => undefined);
      }
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Khalad ayaa ka dhacay abuurista codka wada-hadalka."
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleFormatDialogueFromTopic = async (topic: string) => {
    setErrorMessage(null);
    setQuotaBlocked(false);
    setIsPreparingText(true);
    setPreparingAction("format_dialogue");
    const speakerNames = dialogueSpeakers.map((s) => s.name.trim()).filter(Boolean);

    try {
      const data = await runQueuedTask(
        "Diyaarinta wada-hadalka Soomaaliga...",
        async () => {
          const response = await fetch("/api/prepare-text", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              text: topic,
              action: "format_dialogue",
              speakerNames,
            }),
          });

          const parsed = (await response.json()) as { text?: string; error?: string };
          if (!response.ok || !parsed.text) {
            throw new Error(parsed.error || "Lama diyaarin karin wada-hadalka.");
          }
          return parsed;
        }
      );

      const parsedLines: DialogueLine[] = data.text!
        .split("\n")
        .map((raw) => raw.trim())
        .filter(Boolean)
        .map((raw, idx) => {
          const colonIdx = raw.indexOf(":");
          if (colonIdx > 0 && colonIdx < 28) {
            const rawName = raw.slice(0, colonIdx).trim();
            const content = raw.slice(colonIdx + 1).trim();
            const matched = dialogueSpeakers.find(
              (s) =>
                s.name.toLowerCase() === rawName.toLowerCase() ||
                rawName.toLowerCase().includes(s.name.toLowerCase())
            );
            return {
              id: `gen-${Date.now()}-${idx}`,
              speaker:
                matched?.name ||
                dialogueSpeakers[idx % dialogueSpeakers.length]?.name ||
                "Xaliimo",
              text: content,
            };
          }
          return {
            id: `gen-${Date.now()}-${idx}`,
            speaker:
              dialogueSpeakers[idx % dialogueSpeakers.length]?.name || "Xaliimo",
            text: raw,
          };
        });

      if (parsedLines.length > 0) {
        setDialogueLines(parsedLines);
        setNoticeMessage(
          `Wada-hadal Soomaali ah ayaa loo diyaariyay ${dialogueSpeakers.length} Speakers.`
        );
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Khalad ayaa dhacay diyaarinta wada-hadalka."
      );
    } finally {
      setIsPreparingText(false);
      setPreparingAction(null);
    }
  };

  const handleSelectHistoryClip = (clip: GeneratedClip) => {
    if (clip.audioUrl) {
      setActiveClipId(clip.id);
      if (clip.mode === "single") {
        setText(clip.fullText);
        setSelectedVoice(clip.voiceName);
        setActiveTab("studio");
      } else {
        setActiveTab("dialogue");
      }
      return;
    }

    if (clip.mode === "dialogue") {
      setActiveTab("dialogue");
      void handleGenerateDialogue(clip);
    } else {
      setText(clip.fullText);
      setSelectedVoice(clip.voiceName);
      setActiveTab("studio");
      void handleGenerateSingle(clip);
    }
  };

  const handleDeleteClip = (id: string) => {
    setClips((prev) => {
      const target = prev.find((c) => c.id === id);
      if (target?.audioUrl) {
        URL.revokeObjectURL(target.audioUrl);
      }
      return prev.filter((c) => c.id !== id);
    });
    if (activeClipId === id) {
      setActiveClipId(null);
    }
    if (user) {
      void deleteClipFromFirestore(id).catch(() => undefined);
    }
  };

  const handleClearStudioBatch = () => {
    setText("");
    if (activeClip?.mode === "single") {
      setActiveClipId(null);
    }
    const nextBatch = batchNumber + 1;
    setBatchNumber(nextBatch);
    setErrorMessage(null);
    setNoticeMessage(
      `Xogtii hore waa la nadiifiyay — hadda waxaad bilaabi kartaa 10,000 xaraf oo cusub (Qaybta #${nextBatch}).`
    );
    textareaRef.current?.focus();
  };

  const handleClearDialogueBatch = () => {
    setDialogueLines([
      {
        id: `line-${Date.now()}`,
        speaker: dialogueSpeakers[0]?.name || "Xaliimo",
        text: "",
      },
    ]);
    if (activeClip?.mode === "dialogue") {
      setActiveClipId(null);
    }
    setErrorMessage(null);
    setNoticeMessage(
      "Wada-hadalkii hore waa la nadiifiyay — hadda waxaad bilaabi kartaa 10,000 xaraf oo cusub."
    );
  };

  const handleClearAllClips = () => {
    const idsToDelete = clips.map((c) => c.id);
    clips.forEach((c) => {
      if (c.audioUrl) {
        URL.revokeObjectURL(c.audioUrl);
      }
    });
    setClips([]);
    setActiveClipId(null);
    localStorage.removeItem(STORAGE_KEY);
    if (user) {
      idsToDelete.forEach((id) => {
        void deleteClipFromFirestore(id).catch(() => undefined);
      });
    }
    setNoticeMessage("Dhammaan kaydkii codadka waa la tirtiray.");
  };

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setIsSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("popup-closed-by-user")) {
        setAuthError("Daaqadda Google login waa la xiray ka hor intaadan gelin.");
      } else {
        setAuthError(`Gelitaanka Google ma suuroobin: ${msg}`);
      }
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    setAccountMenuOpen(false);
    try {
      await signOut(auth);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Ka bixitaanka akoonka ma suuroobin."
      );
    }
  };

  const handleCompleteOnboarding = async () => {
    setShowOnboarding(false);
    if (user) {
      setUserProfile((prev) =>
        prev ? { ...prev, onboardingCompleted: true } : prev
      );
      try {
        await markOnboardingCompleted(user.uid);
      } catch {
        // Non-blocking UI dismissal
      }
    }
  };

  const handleVideoExportTelemetry = (clip?: GeneratedClip | null) => {
    if (!user) return;
    void logActivityEvent({
      user,
      actionType: "export_video",
      charCount: clip?.fullText.length || 0,
      voiceName: clip?.voiceName || "",
      modelUsed: "ffmpeg-mp4",
      status: "success",
    }).catch(() => undefined);
  };

  const handleRequestUpgrade = async (planId: "starter_100k" | "pro_200k") => {
    if (!user) return;
    try {
      await requestPlanUpgrade(user.uid, planId);
      setUserProfile((prev) =>
        prev ? { ...prev, requestedPlanId: planId } : prev
      );
      const chosen = SUBSCRIPTION_PLANS.find((p) => p.id === planId);
      setNoticeMessage(
        `Codsiga ${chosen?.name || planId} waa la diiwaan geliyay — guji batoonka WhatsApp si laguu furo.`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Codsiga cusboonaysiinta lama kaydin karin. Fadlan mar kale tijaabi."
      );
    }
  };

  const handleAcknowledgeEnvelope = async () => {
    setShowEnvelopeModal(false);
    if (user && userProfile?.inboxUnread) {
      setUserProfile((prev) => (prev ? { ...prev, inboxUnread: false } : prev));
      try {
        await markInboxRead(user.uid);
      } catch {
        // Non-blocking UI dismissal
      }
    }
  };

  if (!authReady || !splashDone) {
    return <PageLoader />;
  }

  if (!user) {
    return (
      <LoginScreen
        onSignIn={handleGoogleSignIn}
        isSigningIn={isSigningIn}
        errorMessage={authError}
      />
    );
  }

  const activePlanMeta =
    SUBSCRIPTION_PLANS.find((p) => p.id === quota.planId) || SUBSCRIPTION_PLANS[0];
  const quotaUsedPercent = Math.min(
    100,
    Math.round((quota.monthlyCharsUsed / Math.max(1, quota.monthlyCharLimit)) * 100)
  );
  const quotaRemaining = Math.max(
    0,
    quota.monthlyCharLimit - quota.monthlyCharsUsed
  );
  const hasUnreadEnvelope = Boolean(
    userProfile?.inboxUnread && userProfile?.inboxTitle && userProfile?.inboxBody
  );
  const inboxSentAtLabel = userProfile?.inboxSentAt?.toDate
    ? userProfile.inboxSentAt.toDate().toLocaleString("so-SO", {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : undefined;

  return (
    <div className="min-h-screen bg-slate-100/70 text-slate-900 flex flex-col pb-16 md:pb-0">
      <OnboardingGuideModal
        userName={
          userProfile?.displayName || user.displayName || user.email || "Saaxiib"
        }
        isOpen={showOnboarding}
        onComplete={() => void handleCompleteOnboarding()}
      />

      <PlanEnvelopeModal
        isOpen={showEnvelopeModal}
        isUnread={hasUnreadEnvelope}
        title={userProfile?.inboxTitle}
        body={userProfile?.inboxBody}
        planId={userProfile?.inboxPlanId || quota.planId}
        sentAtLabel={inboxSentAtLabel}
        onAcknowledgeAndClose={handleAcknowledgeEnvelope}
        onCloseOnly={() => setShowEnvelopeModal(false)}
      />

      <ShareModal
        isOpen={shareModalState.isOpen}
        clipTitle={shareModalState.clipTitle}
        clipPreview={shareModalState.clipPreview}
        onClose={() => setShareModalState({ isOpen: false })}
      />

      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 h-14 md:h-16 bg-white/95 backdrop-blur-xs border-b border-slate-200">
        <div className="max-w-[1320px] mx-auto px-4 sm:px-6 h-full flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab("studio");
            }}
            className="flex items-center gap-2.5 text-xl font-bold tracking-tight text-slate-900 font-display whitespace-nowrap shrink-0"
          >
            <img
              src="/assets/aistudio/file_0000000000e081fa98348f89d71d7119_52682713.png"
              alt="Nolan logo"
              referrerPolicy="no-referrer"
              className="h-8 w-8 md:h-9 md:w-9 rounded-full object-cover border border-slate-200 shrink-0"
            />
            <span>Nolan</span>
          </a>

          <nav
            aria-label="Qaybaha barnaamijka"
            className="hidden md:flex items-center gap-5 lg:gap-6 text-sm font-medium h-full"
          >
            <button
              type="button"
              onClick={() => setActiveTab("studio")}
              className={`h-full border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5 ${
                activeTab === "studio"
                  ? "border-teal-700 text-slate-900"
                  : "border-transparent text-slate-600 hover:text-slate-900"
              }`}
            >
              <Volume2 className={`h-3.5 w-3.5 ${activeTab === "studio" ? "text-teal-700" : "text-slate-400"}`} />
              <span>Istuudiyaha</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("dialogue")}
              className={`h-full border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5 ${
                activeTab === "dialogue"
                  ? "border-teal-700 text-slate-900"
                  : "border-transparent text-slate-600 hover:text-slate-900"
              }`}
            >
              <MessageSquare className={`h-3.5 w-3.5 ${activeTab === "dialogue" ? "text-teal-700" : "text-slate-400"}`} />
              <span>Wada-hadal</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("video_dub")}
              className={`h-full border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5 ${
                activeTab === "video_dub"
                  ? "border-teal-700 text-slate-900"
                  : "border-transparent text-slate-600 hover:text-slate-900"
              }`}
            >
              <Clapperboard className={`h-3.5 w-3.5 ${activeTab === "video_dub" ? "text-teal-700" : "text-slate-400"}`} />
              <span>Dubbing Video</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("history")}
              className={`h-full border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5 ${
                activeTab === "history"
                  ? "border-teal-700 text-slate-900"
                  : "border-transparent text-slate-600 hover:text-slate-900"
              }`}
            >
              <Bookmark className={`h-3.5 w-3.5 ${activeTab === "history" ? "text-teal-700" : "text-slate-400"}`} />
              <span>Kaydka ({clips.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("plans")}
              className={`h-full border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5 ${
                activeTab === "plans"
                  ? "border-teal-700 text-slate-900"
                  : "border-transparent text-slate-600 hover:text-slate-900"
              }`}
            >
              <CreditCard className={`h-3.5 w-3.5 ${activeTab === "plans" ? "text-teal-700" : "text-slate-400"}`} />
              <span>Qorshayaasha</span>
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setActiveTab("admin")}
                className={`h-full border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5 ${
                  activeTab === "admin"
                    ? "border-teal-700 text-slate-900"
                    : "border-transparent text-slate-600 hover:text-slate-900"
                }`}
              >
                <Shield className={`h-3.5 w-3.5 ${activeTab === "admin" ? "text-teal-700" : "text-slate-400"}`} />
                <span>Maamulka</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowOnboarding(true)}
              className="h-full border-b-2 border-transparent text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5"
            >
              <BookOpen className="h-3.5 w-3.5 text-slate-400" />
              <span>Sharaxaad</span>
            </button>
            <a
              href={WHATSAPP_SUPPORT_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="h-full border-b-2 border-transparent text-emerald-700 hover:text-emerald-800 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              <span>WhatsApp</span>
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowEnvelopeModal(true)}
              aria-label="Baqshadda Farriimaha"
              title="Baqshadda Farriimaha Maamulka"
              className={`relative inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                hasUnreadEnvelope
                  ? "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                  : "border-slate-200 bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-50"
              }`}
            >
              {hasUnreadEnvelope ? (
                <MailOpen className="h-3.5 w-3.5 text-amber-700 shrink-0" />
              ) : (
                <Mail className="h-3.5 w-3.5 text-slate-500 shrink-0" />
              )}
              <span className="hidden sm:inline">Baqshad</span>
              {hasUnreadEnvelope && (
                <span className="inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full bg-amber-600 text-white text-[10px] font-bold tabular-nums">
                  1
                </span>
              )}
            </button>

            <div ref={accountMenuRef} className="relative shrink-0">
              <button
                type="button"
                aria-expanded={accountMenuOpen}
                aria-haspopup="menu"
                onClick={() => setAccountMenuOpen((o) => !o)}
                className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={userProfile?.displayName || "Profile"}
                    referrerPolicy="no-referrer"
                    className="h-6 w-6 rounded-full object-cover shrink-0"
                  />
                ) : (
                  <span className="h-6 w-6 rounded-full bg-teal-700 text-white text-xs font-semibold flex items-center justify-center shrink-0">
                    {(userProfile?.displayName || user.email || "U").slice(0, 1).toUpperCase()}
                  </span>
                )}
                <span className="hidden sm:inline text-xs font-medium text-slate-800 max-w-[120px] truncate">
                  {userProfile?.displayName || user.displayName || "Akoonka"}
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              </button>

              {accountMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-60 bg-white border border-slate-200 rounded-xl shadow-lg py-1.5 z-40"
                >
                  <div className="px-4 py-2.5 border-b border-slate-100">
                    <p className="text-xs font-semibold text-slate-900 truncate">
                      {userProfile?.displayName || user.displayName}
                    </p>
                    <p className="text-xs text-slate-500 truncate">
                      {user.email}
                    </p>
                    {isAdmin && (
                      <p className="text-[11px] font-medium text-teal-700 mt-1">
                        Maamulaha Guud (Admin)
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      setShowEnvelopeModal(true);
                    }}
                    className="w-full px-4 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Mail className="h-3.5 w-3.5 text-teal-700" />
                      <span>Baqshadda Farriimaha</span>
                    </span>
                    {hasUnreadEnvelope && (
                      <span className="font-mono tabular-nums text-[10px] font-bold text-amber-700">
                        1 cusub
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      setShareModalState({ isOpen: true });
                    }}
                    className="w-full px-4 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                  >
                    <Share2 className="h-3.5 w-3.5 text-teal-700" />
                    <span>La Wadaag App-ka (Share)</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      setActiveTab("plans");
                    }}
                    className="w-full px-4 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                  >
                    <CreditCard className="h-3.5 w-3.5 text-teal-700" />
                    <span>Qorshayaasha ($0.25 / $0.50)</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      setShowOnboarding(true);
                    }}
                    className="w-full px-4 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                  >
                    <BookOpen className="h-3.5 w-3.5 text-teal-700" />
                    <span>Hagaha Isticmaalka</span>
                  </button>

                  <a
                    href={WHATSAPP_SUPPORT_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    role="menuitem"
                    onClick={() => setAccountMenuOpen(false)}
                    className="w-full px-4 py-2 text-left text-xs font-medium text-emerald-700 hover:bg-emerald-50 flex items-center gap-2"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>Caawimaad (WhatsApp)</span>
                  </a>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void handleSignOut()}
                    className="w-full px-4 py-2 text-left text-xs font-medium text-rose-700 hover:bg-rose-50 flex items-center gap-2 cursor-pointer"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Ka Bax Akoonka</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1320px] w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {/* Unread Admin Unlock Envelope Card */}
        {hasUnreadEnvelope && (
          <div className="bg-slate-900 border border-teal-700/60 text-white rounded-2xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm animate-nolan-in">
            <div className="flex items-start sm:items-center gap-3.5">
              <div className="h-11 w-11 rounded-xl bg-teal-950 border border-teal-700/60 flex items-center justify-center shrink-0">
                <Mail className="h-5 w-5 text-teal-300" />
              </div>
              <div>
                <p className="text-xs font-semibold text-teal-300">
                  Baqshad Cusub oo ka Timid Maamulka Nolan
                </p>
                <p className="text-sm font-bold text-white font-display mt-0.5">
                  {userProfile?.inboxTitle}
                </p>
                <p className="text-xs text-slate-300 mt-0.5">
                  Guji si aad u furto baqshadda una akhrido farriinta isticmaalka taxaddarka leh.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowEnvelopeModal(true)}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <MailOpen className="h-4 w-4" />
              <span>Fur Baqshadda</span>
            </button>
          </div>
        )}

        {/* Sleek Dark Studio Command Banner */}
        <section className="relative bg-slate-950 text-white rounded-2xl p-6 sm:p-7 overflow-hidden border border-slate-800 shadow-sm">
          <div
            aria-hidden="true"
            className="absolute -right-24 -top-24 w-72 h-72 rounded-full bg-teal-500/15 blur-3xl pointer-events-none"
          />
          <div
            aria-hidden="true"
            className="absolute -left-20 -bottom-24 w-64 h-64 rounded-full bg-emerald-500/10 blur-3xl pointer-events-none"
          />

          <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="max-w-2xl space-y-2.5">
              <div className="flex flex-wrap items-center gap-2 text-xs text-teal-300 font-medium">
                <span>Nolan Somali Voice Studio</span>
                <span aria-hidden="true" className="text-slate-600">·</span>
                <span className="text-slate-300">{activePlanMeta.name}</span>
                <span aria-hidden="true" className="text-slate-600">·</span>
                <span className="font-mono tabular-nums text-slate-300">24 kHz WAV & MP4</span>
              </div>

              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white font-display">
                Qoraal Soomaali ah u beddel cod turjumaan tayo sare leh
              </h1>

              <p className="text-sm text-slate-300 leading-relaxed max-w-xl">
                Dooro codka iyo shucuurta (farxad, murugo, xamaasad, degganaan), ku turjun Af-Soomaali faseex ah, kadibna dhageyso ama degso WAV iyo Video.
              </p>

              <div className="flex flex-wrap items-center gap-4 pt-1 text-xs">
                <button
                  type="button"
                  onClick={() => setShowOnboarding(true)}
                  className="inline-flex items-center gap-1.5 font-medium text-teal-300 hover:text-teal-200 transition-colors cursor-pointer"
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  <span>Sharaxaadda Barnaamijka</span>
                </button>
                <span aria-hidden="true" className="text-slate-700">·</span>
                <button
                  type="button"
                  onClick={() => setShareModalState({ isOpen: true })}
                  className="inline-flex items-center gap-1.5 font-medium text-sky-300 hover:text-sky-200 transition-colors cursor-pointer"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  <span>La Wadaag (Share)</span>
                </button>
                <span aria-hidden="true" className="text-slate-700">·</span>
                <a
                  href={WHATSAPP_SUPPORT_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 font-medium text-emerald-300 hover:text-emerald-200 transition-colors"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  <span>Caawimaad WhatsApp</span>
                </a>
              </div>
            </div>

            {/* Live Monthly Quota & Acoustic Deck */}
            <div className="lg:w-[330px] bg-slate-900/90 border border-slate-800 rounded-xl p-4 space-y-3 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-400">
                  {quota.planId !== "free" && quota.daysRemaining !== null
                    ? `Furan: ${quota.daysRemaining} maalmood hadhay`
                    : "Xadka Xarfaha Bishan"}
                </span>
                <div className="flex items-end gap-0.5 h-3.5" aria-hidden="true">
                  {[0, 1, 2, 3].map((bar) => (
                    <span
                      key={bar}
                      className={`w-1 rounded-full bg-teal-400 ${
                        isGenerating ? "animate-nolan-wave h-full" : "h-2 opacity-60"
                      }`}
                      style={
                        isGenerating
                          ? { animationDelay: `${bar * 140}ms` }
                          : undefined
                      }
                    />
                  ))}
                </div>
              </div>

              <div className="flex items-baseline justify-between gap-2">
                <span className="text-lg font-bold font-mono tabular-nums text-white">
                  {quota.monthlyCharsUsed.toLocaleString()}
                </span>
                <span className="text-xs font-mono tabular-nums text-slate-400">
                  / {quota.monthlyCharLimit.toLocaleString()} xaraf
                </span>
              </div>

              <div className="h-2 w-full bg-slate-800 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    quotaUsedPercent >= 90
                      ? "bg-amber-400"
                      : "bg-gradient-to-r from-teal-400 to-emerald-400"
                  }`}
                  style={{ width: `${quotaUsedPercent}%` }}
                />
              </div>

              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-mono tabular-nums text-slate-400">
                  {quotaRemaining.toLocaleString()} hadhay
                </span>
                <button
                  type="button"
                  onClick={() => setActiveTab("plans")}
                  className="font-semibold text-teal-300 hover:text-teal-200 underline underline-offset-2 whitespace-nowrap cursor-pointer"
                >
                  Kordhi ($0.25 / $0.50)
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Sequential Task Queue & Live Loading Progress Banner */}
        {(activeTaskLabel || queuedCount > 0) && (
          <div
            role="status"
            aria-live="polite"
            className="bg-slate-900 text-white rounded-xl px-4 py-3.5 shadow-sm space-y-2 animate-nolan-fade"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2.5 min-w-0">
                <Loader2 className="h-4 w-4 animate-spin text-teal-400 shrink-0" />
                <span className="font-medium text-slate-100 truncate">
                  {activeTaskLabel || "Diyaarinta safka shaqada..."}
                </span>
              </div>
              <div className="flex items-center gap-3 shrink-0 font-mono tabular-nums text-[11px] text-slate-300">
                {queuedCount > 0 && (
                  <span className="text-amber-300">
                    Sugaya safka: {queuedCount}
                  </span>
                )}
                <span className="text-teal-300 font-semibold">{taskProgress}%</span>
              </div>
            </div>
            <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-teal-400 rounded-full transition-all duration-300"
                style={{ width: `${taskProgress}%` }}
              />
            </div>
          </div>
        )}

        {/* Status / Error Feedback */}
        {errorMessage && (
          <div
            role="alert"
            className="bg-rose-50 border border-rose-200 text-rose-900 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-nolan-fade"
          >
            <div className="flex items-start gap-2.5 text-sm">
              <AlertCircle className="h-4 w-4 text-rose-700 mt-0.5 shrink-0" />
              <span>{errorMessage}</span>
            </div>
            <div className="flex items-center gap-3 shrink-0 self-end sm:self-center">
              {!quotaBlocked && (activeTab === "studio" || activeTab === "dialogue") && (
                <button
                  type="button"
                  disabled={isGenerating}
                  onClick={() => {
                    setErrorMessage(null);
                    if (activeTab === "dialogue") {
                      void handleGenerateDialogue();
                    } else {
                      void handleGenerateSingle();
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Dib u Tijaabi</span>
                </button>
              )}
              {quotaBlocked && (
                <button
                  type="button"
                  onClick={() => {
                    setErrorMessage(null);
                    setQuotaBlocked(false);
                    setActiveTab("plans");
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                >
                  <CreditCard className="h-3.5 w-3.5" />
                  <span>Kordhi Xadka ($0.25 / $0.50)</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setErrorMessage(null);
                  setQuotaBlocked(false);
                }}
                className="text-xs font-medium text-rose-700 hover:text-rose-900 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Xir
              </button>
            </div>
          </div>
        )}

        {noticeMessage && !errorMessage && (
          <div
            role="status"
            className="bg-teal-50 border border-teal-200 text-teal-900 rounded-xl px-4 py-3 flex items-center justify-between gap-3 animate-nolan-fade"
          >
            <div className="flex items-center gap-2 text-sm">
              <Check className="h-4 w-4 text-teal-700 shrink-0" />
              <span>{noticeMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setNoticeMessage(null)}
              className="text-xs font-medium text-teal-800 hover:text-teal-950 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Xir
            </button>
          </div>
        )}

        {/* Active Workspace View */}
        {activeTab === "studio" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start animate-nolan-in">
            {/* Left Column: Composer & Audio Player Deck */}
            <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-xs font-medium text-slate-500 mr-1">
                    Tusaalooyin:
                  </span>
                  {SOMALI_SAMPLES.map((sample) => (
                    <button
                      key={sample.id}
                      type="button"
                      onClick={() => handleApplySample(sample.id)}
                      className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200/80 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {sample.label}
                    </button>
                  ))}
                </div>

                <div
                  className={`text-xs font-mono tabular-nums whitespace-nowrap ${
                    text.length >= 10000
                      ? "text-amber-800 font-semibold"
                      : "text-slate-500"
                  }`}
                >
                  Qaybta #{batchNumber} · {wordCount} eray ·{" "}
                  {text.length.toLocaleString()} / 10,000 xaraf · ~
                  {formatDuration(estimatedSecs)}
                </div>
              </div>

              <div className="p-6">
                <label htmlFor="somali-script" className="sr-only">
                  Qoraalka Soomaaliga
                </label>
                <textarea
                  id="somali-script"
                  ref={textareaRef}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  rows={8}
                  maxLength={10000}
                  placeholder="Halkan ku qor qoraal Soomaali ah (warbixin, sheeko, khudbad, ama cashar)..."
                  className="w-full min-h-[220px] text-base leading-relaxed text-slate-900 placeholder:text-slate-400 bg-transparent focus:outline-none resize-y"
                />

                {text.length >= 10000 && (
                  <div className="mt-4 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-2 text-xs text-amber-950">
                      <AlertCircle className="h-4 w-4 text-amber-700 mt-0.5 shrink-0" />
                      <span>
                        Xadka 10,000 xaraf waa buuxsamay (Qaybta #{batchNumber}). Samee codka haddii aadan weli samayn, kadibna guji Clear Data si aad u bilowdo 10,000 xaraf oo cusub.
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleClearStudioBatch}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Eraser className="h-3.5 w-3.5" />
                      <span>Clear Data · Bilow 10k Cusub</span>
                    </button>
                  </div>
                )}

                <div className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isPreparingText || !text.trim()}
                      onClick={() => handlePrepareText("translate_to_somali")}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {isPreparingText && preparingAction === "translate_to_somali" ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-700" />
                      ) : (
                        <Languages className="h-3.5 w-3.5 text-teal-700" />
                      )}
                      <span>U Turjun Soomaali</span>
                    </button>

                    <button
                      type="button"
                      disabled={isPreparingText || !text.trim()}
                      onClick={() => handlePrepareText("polish_somali")}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {isPreparingText && preparingAction === "polish_somali" ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-700" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5 text-teal-700" />
                      )}
                      <span>Hagaaji Qoraalka</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={!text}
                    onClick={handleClearStudioBatch}
                    title="Nadiifi qoraalka oo bilow 10,000 xaraf oo cusub"
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Eraser className="h-3.5 w-3.5" />
                    <span>Clear Data</span>
                  </button>
                </div>
              </div>

              <AudioPlayerDeck
                clip={activeClip?.mode === "single" ? activeClip : null}
                isGenerating={isGenerating}
                onRegenerate={() => handleGenerateSingle()}
                onShare={(c) =>
                  setShareModalState({
                    isOpen: true,
                    clipTitle: c.title,
                    clipPreview: c.textPreview,
                  })
                }
                onVideoExported={() => handleVideoExportTelemetry(activeClip)}
                runQueuedTask={runQueuedTask}
              />
            </section>

            {/* Right Column: Interpreter Voice & Style Configuration */}
            <aside className="lg:col-span-5 bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
              {/* Voice Persona List */}
              <div className="p-5">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-sm font-semibold text-slate-900">
                    Codka Turjumaanka
                  </h2>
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
                        onClick={() => setSelectedVoice(persona.id)}
                        className={`w-full text-left px-4 py-3 transition-colors flex items-start justify-between gap-3 cursor-pointer ${
                          isSelected
                            ? "bg-teal-50/70"
                            : "bg-white hover:bg-slate-50"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-sm">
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
                            <span className="text-xs text-slate-500">
                              {persona.genderLabel}
                            </span>
                            <span aria-hidden="true" className="text-slate-300">
                              ·
                            </span>
                            <span className="text-xs text-slate-600 truncate">
                              {persona.roleTitle}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">
                            {persona.description}
                          </p>
                        </div>

                        <span
                          className={`mt-1 h-4 w-4 rounded-full border flex items-center justify-center shrink-0 ${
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

              {/* Voice Emotion Presets (Shucuurta Codka) */}
              <div className="p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-slate-900">
                    Shucuurta Codka
                  </h2>
                  <span className="text-xs font-medium text-teal-700 truncate">
                    {selectedEmotionPreset.label}
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  {selectedEmotionPreset.shortHint}
                </p>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-1.5">
                  {EMOTION_PRESETS.map((emo) => {
                    const active = emo.id === selectedEmotionId;
                    return (
                      <button
                        key={emo.id}
                        type="button"
                        onClick={() => setSelectedEmotionId(emo.id)}
                        className={`px-2.5 py-2 text-xs font-medium rounded-lg border text-left transition-colors whitespace-nowrap truncate cursor-pointer ${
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

              {/* Interpreter Style Direction */}
              <div className="p-5 space-y-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Qaabka Hadalka & Laxanka
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {selectedStylePreset.shortHint}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {STYLE_PRESETS.map((preset) => {
                    const active = preset.id === selectedStyleId;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleSelectStylePreset(preset.id)}
                        className={`px-3 py-2 text-xs font-medium rounded-lg border text-left transition-colors whitespace-nowrap truncate cursor-pointer ${
                          active
                            ? "bg-teal-50 border-teal-700 text-teal-900"
                            : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>

                <div>
                  <label
                    htmlFor="custom-style-prompt"
                    className="block text-xs font-medium text-slate-600 mb-1.5"
                  >
                    Tilmaamaha codka (waad beddeli kartaa)
                  </label>
                  <textarea
                    id="custom-style-prompt"
                    rows={2}
                    value={customStylePrompt}
                    onChange={(e) => setCustomStylePrompt(e.target.value)}
                    className="w-full px-3 py-2 text-xs leading-relaxed text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-teal-700 resize-none"
                  />
                </div>
              </div>

              {/* Quality & Action */}
              <div className="p-5 space-y-4">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold text-slate-900">
                      Tayada Soo Saarka Codka
                    </span>
                    <span className="text-xs text-slate-500">
                      {quality === "expressive" ? "Cod Turjumaan Buuxa" : "Akhris Degdeg ah"}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                    <button
                      type="button"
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
                  disabled={isGenerating || !text.trim()}
                  onClick={() => handleGenerateSingle()}
                  className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-gradient-to-r from-slate-900 via-teal-900 to-teal-700 hover:from-slate-800 hover:to-teal-800 disabled:opacity-50 disabled:cursor-not-allowed rounded-xl shadow-sm transition-all whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
                >
                  {isGenerating ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Codka waa la abuurayaa...</span>
                    </>
                  ) : (
                    <>
                      <Volume2 className="h-4 w-4" />
                      <span>Samee Codka Turjumaanka</span>
                    </>
                  )}
                </button>
              </div>
            </aside>
          </div>
        )}

        {activeTab === "dialogue" && (
          <div className="space-y-6 animate-nolan-in">
            <DialogueEditor
              speakers={dialogueSpeakers}
              lines={dialogueLines}
              isGenerating={isGenerating}
              isFormatting={isPreparingText && preparingAction === "format_dialogue"}
              onChangeSpeakers={setDialogueSpeakers}
              onRenameSpeaker={(speakerId, newName) => {
                const target = dialogueSpeakers.find((s) => s.id === speakerId);
                const oldName = target?.name;
                setDialogueSpeakers((prev) =>
                  prev.map((s) =>
                    s.id === speakerId ? { ...s, name: newName } : s
                  )
                );
                if (oldName && oldName !== newName) {
                  setDialogueLines((prev) =>
                    prev.map((l) =>
                      l.speaker === oldName ? { ...l, speaker: newName } : l
                    )
                  );
                }
              }}
              onChangeLines={setDialogueLines}
              onGenerateDialogueAudio={() => handleGenerateDialogue()}
              onFormatFromTopic={handleFormatDialogueFromTopic}
              onClearDialogue={handleClearDialogueBatch}
            />

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <AudioPlayerDeck
                clip={activeClip?.mode === "dialogue" ? activeClip : null}
                isGenerating={isGenerating}
                onRegenerate={() => handleGenerateDialogue()}
                onShare={(c) =>
                  setShareModalState({
                    isOpen: true,
                    clipTitle: c.title,
                    clipPreview: c.textPreview,
                  })
                }
                onVideoExported={() => handleVideoExportTelemetry(activeClip)}
                runQueuedTask={runQueuedTask}
              />
            </div>
          </div>
        )}

        {activeTab === "video_dub" && (
          <VideoDubStudio
            isAdmin={isAdmin}
            monthlyCharsUsed={quota.monthlyCharsUsed}
            monthlyCharLimit={quota.monthlyCharLimit}
            runQueuedTask={runQueuedTask}
            onQuotaExceeded={(msg) => {
              setQuotaBlocked(true);
              setErrorMessage(msg);
            }}
            onShareDub={(title, preview) =>
              setShareModalState({
                isOpen: true,
                clipTitle: title,
                clipPreview: preview,
              })
            }
            onDubCompleted={({ charCount, voiceName, modelUsed }) => {
              if (!user) return;
              const currentMonth = getCurrentUsageMonth();
              setUserProfile((prev) =>
                prev
                  ? {
                      ...prev,
                      usageMonth: currentMonth,
                      monthlyCharsUsed:
                        prev.usageMonth === currentMonth
                          ? (prev.monthlyCharsUsed || 0) + charCount
                          : charCount,
                      totalGenerations: (prev.totalGenerations || 0) + 1,
                      totalCharacters: (prev.totalCharacters || 0) + charCount,
                    }
                  : prev
              );
              void logActivityEvent({
                user,
                actionType: "video_dub",
                charCount,
                voiceName,
                modelUsed,
                status: "success",
                currentProfileUsageMonth: userProfile?.usageMonth,
              }).catch(() => undefined);
            }}
            onDubError={({ charCount, voiceName, modelUsed }) => {
              if (!user) return;
              void logActivityEvent({
                user,
                actionType: "video_dub",
                charCount,
                voiceName,
                modelUsed,
                status: "error",
                currentProfileUsageMonth: userProfile?.usageMonth,
              }).catch(() => undefined);
            }}
          />
        )}

        {activeTab === "history" && (
          <div className="space-y-6 animate-nolan-in">
            <SavedClipsView
              clips={clips}
              activeClipId={activeClipId}
              isGenerating={isGenerating}
              onSelectAndPlay={handleSelectHistoryClip}
              onDeleteClip={handleDeleteClip}
              onClearAllClips={handleClearAllClips}
              onStartWriting={() => setActiveTab("studio")}
            />
            {activeClip && (
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <AudioPlayerDeck
                  clip={activeClip}
                  isGenerating={isGenerating}
                  onShare={(c) =>
                    setShareModalState({
                      isOpen: true,
                      clipTitle: c.title,
                      clipPreview: c.textPreview,
                    })
                  }
                  onVideoExported={() => handleVideoExportTelemetry(activeClip)}
                  runQueuedTask={runQueuedTask}
                />
              </div>
            )}
          </div>
        )}

        {activeTab === "plans" && (
          <PricingPlansView
            userEmail={user.email || ""}
            currentPlanId={quota.planId}
            monthlyCharLimit={quota.monthlyCharLimit}
            monthlyCharsUsed={quota.monthlyCharsUsed}
            requestedPlanId={quota.requestedPlanId}
            daysRemaining={quota.daysRemaining}
            planExpiresAt={quota.planExpiresAt}
            isExpired={quota.isExpired}
            isAdmin={isAdmin}
            onRequestUpgrade={handleRequestUpgrade}
          />
        )}

        {activeTab === "admin" && isAdmin && (
          <div className="animate-nolan-in">
            <AdminDashboardView
              currentUserEmail={user.email || "yuzhohg@gmail.com"}
            />
          </div>
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white mt-auto">
        <div className="max-w-[1320px] mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>Nolan — Istuudiyaha Qoraalka & Codka Soomaaliga</span>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <span>24 kHz WAV · Video MP4 · Ilaa 10,000 Xaraf</span>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => setShareModalState({ isOpen: true })}
              className="inline-flex items-center gap-1 font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap cursor-pointer"
            >
              <Share2 className="h-3.5 w-3.5" />
              <span>La Wadaag (Share)</span>
            </button>
            <span aria-hidden="true">·</span>
            <a
              href={WHATSAPP_SUPPORT_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:text-emerald-800 whitespace-nowrap"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              <span>Caawimaad WhatsApp</span>
            </a>
          </div>
        </div>
      </footer>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Navigayshanka taleefanka"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 h-14 bg-white/95 backdrop-blur-xs border-t border-slate-200 flex items-stretch justify-around px-1 shadow-xs"
      >
        <button
          type="button"
          onClick={() => setActiveTab("studio")}
          className={`relative flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
            activeTab === "studio" ? "text-teal-700" : "text-slate-600"
          }`}
        >
          {activeTab === "studio" && (
            <span aria-hidden="true" className="absolute top-0 inset-x-4 h-0.5 bg-teal-700 rounded-b-full" />
          )}
          <Volume2 className="h-[18px] w-[18px]" />
          <span>Istuudiyaha</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("dialogue")}
          className={`relative flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
            activeTab === "dialogue" ? "text-teal-700" : "text-slate-600"
          }`}
        >
          {activeTab === "dialogue" && (
            <span aria-hidden="true" className="absolute top-0 inset-x-3 h-0.5 bg-teal-700 rounded-b-full" />
          )}
          <MessageSquare className="h-[18px] w-[18px]" />
          <span>Wada-hadal</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("video_dub")}
          className={`relative flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
            activeTab === "video_dub" ? "text-teal-700" : "text-slate-600"
          }`}
        >
          {activeTab === "video_dub" && (
            <span aria-hidden="true" className="absolute top-0 inset-x-3 h-0.5 bg-teal-700 rounded-b-full" />
          )}
          <Clapperboard className="h-[18px] w-[18px]" />
          <span>Dub Video</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("history")}
          className={`relative flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
            activeTab === "history" ? "text-teal-700" : "text-slate-600"
          }`}
        >
          {activeTab === "history" && (
            <span aria-hidden="true" className="absolute top-0 inset-x-4 h-0.5 bg-teal-700 rounded-b-full" />
          )}
          <Bookmark className="h-[18px] w-[18px]" />
          <span>Kaydka ({clips.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("plans")}
          className={`relative flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
            activeTab === "plans" ? "text-teal-700" : "text-slate-600"
          }`}
        >
          {activeTab === "plans" && (
            <span aria-hidden="true" className="absolute top-0 inset-x-3 h-0.5 bg-teal-700 rounded-b-full" />
          )}
          <CreditCard className="h-[18px] w-[18px]" />
          <span>Qorshe</span>
        </button>

        {isAdmin && (
          <button
            type="button"
            onClick={() => setActiveTab("admin")}
            className={`relative flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
              activeTab === "admin" ? "text-teal-700" : "text-slate-600"
            }`}
          >
            {activeTab === "admin" && (
              <span aria-hidden="true" className="absolute top-0 inset-x-3 h-0.5 bg-teal-700 rounded-b-full" />
            )}
            <Shield className="h-[18px] w-[18px]" />
            <span>Maamul</span>
          </button>
        )}

        <a
          href={WHATSAPP_SUPPORT_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-emerald-700 whitespace-nowrap"
        >
          <MessageCircle className="h-[18px] w-[18px]" />
          <span>WhatsApp</span>
        </a>
      </nav>
    </div>
  );
}
