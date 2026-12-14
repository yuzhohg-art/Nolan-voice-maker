import { useState } from "react";
import {
  AlertCircle,
  Check,
  Film,
  Loader2,
  LogIn,
  MessageCircle,
  Share2,
  ShieldCheck,
  Sparkles,
  Volume2,
} from "lucide-react";
import { EMOTION_PRESETS, SUBSCRIPTION_PLANS, VOICE_PERSONAS } from "../types/voice";
import { ShareModal } from "./ShareModal";

const WHATSAPP_SUPPORT_URL = "https://wa.me/252905149657?s=t";

const PREVIEW_LINES: Record<string, string> = {
  neutral:
    "Subax wanaagsan dhageystayaal. Wararka saaka waxaa ugu muhiimsan horumarinta tiknoolajiyadda afka Soomaaliga.",
  joyful:
    "Hambalyo! Maanta waa maalin cusub oo rajo iyo guul weyn u leh dhallinyarada hal-abuurka leh.",
  empathetic:
    "Waan garanayaa dareenkaaga, waxaana kula garab taaganahay naxariis iyo kalgacal dhab ah.",
  dramatic:
    "Xilligii isbeddelku hadda ayuu bilowday — cod kasta wuxuu yeelan doonaa awood iyo saameyn aan la ilaawi karin!",
  calm:
    "Neef qoto dheer qaado, degganaansho iyo nabad ayaad ku dhageysan kartaa sheekada caawa.",
  urgent:
    "Ogaysiis muhiim ah: Fadlan hubi qoraalkaaga ka hor intaadan soo saarin warbixinta degdegga ah.",
};

interface LoginScreenProps {
  onSignIn: () => Promise<void>;
  isSigningIn: boolean;
  errorMessage: string | null;
}

export function LoginScreen({
  onSignIn,
  isSigningIn,
  errorMessage,
}: LoginScreenProps) {
  const [previewEmotionId, setPreviewEmotionId] = useState<string>("joyful");
  const [previewVoiceIdx, setPreviewVoiceIdx] = useState<number>(0);
  const [shareOpen, setShareOpen] = useState(false);

  const activeEmotion =
    EMOTION_PRESETS.find((e) => e.id === previewEmotionId) || EMOTION_PRESETS[0];
  const activeVoice = VOICE_PERSONAS[previewVoiceIdx] || VOICE_PERSONAS[0];
  const samplePhrase =
    PREVIEW_LINES[activeEmotion.id] || PREVIEW_LINES.neutral;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-xs border-b border-slate-200">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-full flex items-center justify-between gap-8">
          <a
            href="#top"
            className="flex items-center gap-2.5 text-xl font-bold tracking-tight text-slate-900 font-display whitespace-nowrap shrink-0"
          >
            <img
              src="/assets/aistudio/file_0000000000e081fa98348f89d71d7119_52682713.png"
              alt="Nolan logo"
              referrerPolicy="no-referrer"
              className="h-9 w-9 rounded-full object-cover border border-slate-200 shrink-0"
            />
            <span>Nolan</span>
          </a>

          <nav
            aria-label="Bogga hore"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600"
          >
            <a
              href="#codadka"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Codadka & Shucuurta
            </a>
            <a
              href="#qorshayaasha"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Qorshayaasha ($0.25 – $0.50)
            </a>
            <button
              type="button"
              onClick={() => setShareOpen(true)}
              className="inline-flex items-center gap-1.5 text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Share2 className="h-3.5 w-3.5 text-teal-700" />
              <span>La Wadaag</span>
            </button>
            <a
              href={WHATSAPP_SUPPORT_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-emerald-700 hover:text-emerald-800 transition-colors whitespace-nowrap shrink-0"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              <span>Caawimaad WhatsApp</span>
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              disabled={isSigningIn}
              onClick={onSignIn}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isSigningIn ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <LogIn className="h-3.5 w-3.5" />
              )}
              <span>{isSigningIn ? "Galaya..." : "Ku Gal Google"}</span>
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Section */}
        <section className="max-w-[1200px] mx-auto px-4 sm:px-6 pt-10 pb-14 lg:pt-16 lg:pb-20 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch animate-nolan-in">
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <div className="flex items-center gap-2 text-xs font-medium text-teal-800">
              <span>Istuudiyaha Codka Soomaaliga</span>
              <span aria-hidden="true">·</span>
              <span>Lahjado & 9 Shucuur Cod</span>
            </div>

            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-slate-900 font-display leading-[1.12]">
              U beddel qoraalkaaga cod Soomaali ah oo dareen dhab ah leh
            </h1>

            <p className="text-base text-slate-600 leading-relaxed max-w-xl">
              Qor Af-Soomaali toos ah ama soo turjun qoraal kale, dooro codka, lahjadda Muqdisho ama Hargeysa, iyo shucuurta (farxad, murugo, xamaasad, digniin), kadibna u soo degso WAV ama Video MP4 ah.
            </p>

            {errorMessage && (
              <div
                role="alert"
                className="bg-rose-50 border border-rose-200 text-rose-900 rounded-xl px-4 py-3 flex items-start gap-2.5 text-xs"
              >
                <AlertCircle className="h-4 w-4 text-rose-700 shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                disabled={isSigningIn}
                onClick={onSignIn}
                className="min-h-[48px] inline-flex items-center justify-center gap-2.5 px-6 py-3 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 disabled:cursor-not-allowed rounded-xl transition-all active:scale-[0.99] whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
              >
                {isSigningIn ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Waa la galayaa...</span>
                  </>
                ) : (
                  <>
                    <LogIn className="h-4 w-4" />
                    <span>Ku Gal Google · Bilaash (10k Xaraf)</span>
                  </>
                )}
              </button>

              <a
                href="#qorshayaasha"
                className="min-h-[48px] inline-flex items-center justify-center px-5 py-3 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-xl transition-colors whitespace-nowrap"
              >
                Eeg Qorshayaasha
              </a>

              <button
                type="button"
                onClick={() => setShareOpen(true)}
                className="md:hidden min-h-[48px] inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-medium text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
              >
                <Share2 className="h-4 w-4" />
                <span>La Wadaag</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <Volume2 className="h-3.5 w-3.5 text-teal-700" />
                <span>24 kHz WAV Tayo Sare</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Film className="h-3.5 w-3.5 text-teal-700" />
                <span>Soo Degso Video MP4</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-teal-700" />
                <span>Hagaha & WhatsApp Toos ah</span>
              </span>
            </div>
          </div>

          {/* Interactive Dark Studio Showcase Card */}
          <div
            id="codadka"
            className="lg:col-span-6 bg-slate-950 text-white rounded-2xl p-6 sm:p-7 flex flex-col justify-between gap-6 border border-slate-800 shadow-lg"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src="/assets/aistudio/file_0000000000e081fa98348f89d71d7119_52682713.png"
                  alt="Nolan Studio"
                  referrerPolicy="no-referrer"
                  className="h-9 w-9 rounded-full object-cover border border-white/15 shrink-0"
                />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white truncate">
                    {activeVoice.somaliName} · {activeVoice.roleTitle}
                  </p>
                  <p className="text-xs text-slate-400 truncate">
                    Shucuurta: {activeEmotion.label}
                  </p>
                </div>
              </div>
              <span className="text-xs font-mono tabular-nums text-teal-400 whitespace-nowrap">
                24 kHz
              </span>
            </div>

            {/* Animated Acoustic Bars */}
            <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-4 space-y-4">
              <div className="h-14 flex items-end gap-1" aria-hidden="true">
                {Array.from({ length: 32 }).map((_, i) => {
                  const basePct = 28 + ((i * 23 + previewVoiceIdx * 11) % 68);
                  return (
                    <div
                      key={i}
                      className="flex-1 rounded-xs bg-teal-500/85 animate-nolan-wave"
                      style={{
                        height: `${basePct}%`,
                        animationDelay: `${(i % 8) * 110}ms`,
                      }}
                    />
                  );
                })}
              </div>
              <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                &ldquo;{samplePhrase}&rdquo;
              </p>
            </div>

            {/* Interactive Voice & Emotion Switcher */}
            <div className="space-y-3">
              <div>
                <p className="text-xs text-slate-400 mb-2">
                  Tijaabi 5-ta Cod ee Soomaaliga:
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {VOICE_PERSONAS.map((v, idx) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setPreviewVoiceIdx(idx)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                        previewVoiceIdx === idx
                          ? "bg-teal-600 text-white"
                          : "bg-slate-900 text-slate-300 border border-slate-800 hover:border-slate-700"
                      }`}
                    >
                      {v.somaliName}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-xs text-slate-400 mb-2">
                  Xulo Shucuurta Codka (9 Shucuur):
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {EMOTION_PRESETS.slice(0, 6).map((emo) => (
                    <button
                      key={emo.id}
                      type="button"
                      onClick={() => setPreviewEmotionId(emo.id)}
                      className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                        previewEmotionId === emo.id
                          ? "bg-white text-slate-950"
                          : "bg-slate-900 text-slate-300 border border-slate-800 hover:border-slate-700"
                      }`}
                    >
                      {emo.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3-Column Monthly Pricing Plans Strip */}
        <section
          id="qorshayaasha"
          className="border-t border-slate-200 bg-white py-14"
        >
          <div className="max-w-[1200px] mx-auto px-4 sm:px-6 space-y-8">
            <div className="max-w-2xl space-y-2">
              <p className="text-xs font-semibold text-teal-700">
                Qorshayaasha Xadka Xarfaha Bisha
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 font-display">
                Ku bilow 10,000 xaraf oo bilaash ah, kordhi markaad dhaafto
              </h2>
              <p className="text-sm text-slate-600">
                Marka aad dhaafto xadka 10,000 xaraf bishii, dooro qorshe jaban oo ku siinaya 100k ama 200k xaraf bishii.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-stretch">
              {SUBSCRIPTION_PLANS.map((plan) => (
                <div
                  key={plan.id}
                  className={`rounded-2xl p-6 flex flex-col justify-between bg-slate-50/70 ${
                    plan.recommended
                      ? "border-2 border-teal-700 bg-white shadow-sm"
                      : "border border-slate-200"
                  }`}
                >
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-base font-bold text-slate-900 font-display">
                          {plan.name}
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                          {plan.charLimitLabel}
                        </p>
                      </div>
                      {plan.recommended && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-teal-800">
                          <Sparkles className="h-3.5 w-3.5" />
                          <span>Ugu Caansan</span>
                        </span>
                      )}
                    </div>

                    <div className="flex items-baseline gap-1 font-mono tabular-nums">
                      <span className="text-3xl font-bold text-slate-900">
                        {plan.priceLabel}
                      </span>
                      <span className="text-xs text-slate-500">/ bishii</span>
                    </div>

                    <p className="text-xs text-slate-600 leading-relaxed">
                      {plan.summary}
                    </p>

                    <ul className="space-y-2 pt-3 border-t border-slate-200/80">
                      {plan.features.map((f) => (
                        <li
                          key={f}
                          className="flex items-start gap-2 text-xs text-slate-700"
                        >
                          <Check className="h-3.5 w-3.5 text-teal-700 mt-0.5 shrink-0" />
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="pt-6 mt-5 border-t border-slate-200/80">
                    <button
                      type="button"
                      disabled={isSigningIn}
                      onClick={onSignIn}
                      className={`w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                        plan.recommended
                          ? "text-white bg-teal-700 hover:bg-teal-800"
                          : "text-slate-900 bg-white border border-slate-300 hover:bg-slate-100"
                      }`}
                    >
                      <LogIn className="h-3.5 w-3.5" />
                      <span>Ku Gal Google si aad u Bilowdo</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-slate-50">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>Nolan — Istuudiyaha Qoraalka & Codka Soomaaliga</span>
          <div className="flex flex-wrap items-center gap-3">
            <span>24 kHz WAV · Video MP4</span>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => setShareOpen(true)}
              className="inline-flex items-center gap-1 font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap cursor-pointer"
            >
              <Share2 className="h-3.5 w-3.5" />
              <span>La Wadaag Nolan</span>
            </button>
            <span aria-hidden="true">·</span>
            <a
              href={WHATSAPP_SUPPORT_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:text-emerald-800"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              <span>Caawimaad WhatsApp</span>
            </a>
          </div>
        </div>
      </footer>

      <ShareModal isOpen={shareOpen} onClose={() => setShareOpen(false)} />
    </div>
  );
}
