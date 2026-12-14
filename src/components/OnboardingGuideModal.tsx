import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Check,
  Film,
  Languages,
  MessageCircle,
  MessageSquare,
  Navigation,
  Volume2,
  X,
} from "lucide-react";

const WHATSAPP_SUPPORT_URL = "https://wa.me/252905149657?s=t";

interface OnboardingGuideModalProps {
  userName: string;
  isOpen: boolean;
  onComplete: () => void;
}

interface ButtonGuideItem {
  buttonLabel: string;
  explanation: string;
}

interface GuideStep {
  shortLabel: string;
  title: string;
  summary: string;
  buttons: ButtonGuideItem[];
  tip: string;
  icon: typeof Languages;
}

const GUIDE_STEPS: GuideStep[] = [
  {
    shortLabel: "Qoraalka",
    title: "1. Qorista, Turjumaadda & Xadka 10k",
    summary:
      "Qaybta 'Istuudiyaha Codka' waa meesha aad ku qorayso ama ku diyaarinayso qoraalka ka hor intaadan cod ka samayn.",
    buttons: [
      {
        buttonLabel: "Tusaalooyin (Warbixin / Khudbad / Sheeko / Cashar)",
        explanation:
          "Hal guji ayuu sanduuqa kuugu buuxinayaa qoraal Soomaali diyaarsan si aad markiiba u tijaabiso.",
      },
      {
        buttonLabel: "U Turjun Soomaali",
        explanation:
          "Haddii aad soo geliso qoraal Ingiriisi, Carabi, ama luqad kale ah, wuxuu u beddelaa Af-Soomaali faseex ah.",
      },
      {
        buttonLabel: "Hagaaji Qoraalka",
        explanation:
          "Wuxuu saxaa higgaadda shaqallada Soomaaliga (aa, ee, ii, oo, uu) iyo hakadka si codku u dhawaaqo si dabiici ah.",
      },
      {
        buttonLabel: "Clear Data · Bilow 10k Cusub",
        explanation:
          "Marka qoraalku gaaro 10,000 xaraf oo aad codka samayso, guji batoonkan si aad u nadiifiso oo 10,000 xaraf oo kale u bilowdo.",
      },
    ],
    tip: "Qoraal kasta ilaa 10,000 xaraf ayuu qaadaa halkii mar, kadibna Clear Data ayaad ku sii wadi kartaa qaybaha xiga.",
    icon: Languages,
  },
  {
    shortLabel: "Codadka",
    title: "2. Doorashada Codka, Lahjadda & Tayada",
    summary:
      "Dhinaca midig waxaad ka xulan kartaa cidda hadlaysa, lahjadda Soomaaliga ee ay ku hadlayso, iyo tayada codka.",
    buttons: [
      {
        buttonLabel: "Codka Turjumaanka (Xaliimo, Cabdi, Hodan, Sharmaarke, Guuleed)",
        explanation:
          "Dooro codka dheddig ama lab ee ku habboon mawduucaaga (warar, sheeko, cashar, ama xayaysiin).",
      },
      {
        buttonLabel: "Qaabka Hadalka & Laxanka",
        explanation:
          "Dooro Turjumaan Rasmi ah, Wariye, Lahjadda Muqdisho, Lahjadda Hargeysa, Sheeko, ama Macallin.",
      },
      {
        buttonLabel: "Tayo Sare / Degdeg ah",
        explanation:
          "Tayo Sare waxay bixisaa cod qoto dheer oo dabiici ah; Degdeg ah wuxuu codka ku soo saaraa waqti dhakhso badan.",
      },
      {
        buttonLabel: "Samee Codka Turjumaanka",
        explanation:
          "Wuxuu bilaabaa abuurista codka qoraalkaaga, isla marka uu dhammaado waxaad ka maqlaysaa hoosta.",
      },
    ],
    tip: "Lahjadda Muqdisho iyo Lahjadda Hargeysa waxay si gaar ah u ilaaliyaan dhawaaqa xarfaha c, x, q, iyo dh.",
    icon: Volume2,
  },
  {
    shortLabel: "Wada-hadal",
    title: "3. Wada-hadal Laba Cod",
    summary:
      "Guji 'Wada-hadal Laba Cod' ee Navigation Bar-ka si aad u samayso sheeko ama wareysi dhexmara laba qof.",
    buttons: [
      {
        buttonLabel: "Diyaari Wada-hadal",
        explanation:
          "Qor mawduuc kooban (tusaale: caafimaadka ama ganacsiga), batoonkani wuxuu kuu diyaarinayaa sheeko laba qof ah.",
      },
      {
        buttonLabel: "Xaliimo / Cabdi (Batoonka dhinaca bidix ee sadarka)",
        explanation:
          "Guji si aad u beddesho qofka sadarkaas ku hadlaya. Magacyada lama akhriyo — codka kaliya ayaa hadlaya.",
      },
      {
        buttonLabel: "Ku Dar Sadar Cusub & Tirtir",
        explanation:
          "Ku kordhi sadar cusub wada-hadalka ama ka saar sadar aadan rabin adigoo gujinaya astaanta tirtirka.",
      },
      {
        buttonLabel: "Samee Codka Wada-hadalka",
        explanation:
          "Wuxuu labada cod isugu xiraa hal cod oo dabiici ah oo wareysi ama sheeko u eg.",
      },
    ],
    tip: "Magacyada ku qoran batoonada bidix waa hagaha labada cod kaliya, codka la soo saaro laguma maqlo.",
    icon: MessageSquare,
  },
  {
    shortLabel: "Video & Kayd",
    title: "4. Dhageysiga, Soo Dejinta & Kaydka",
    summary:
      "Marka codku diyaar noqdo, waxaad ka maamuli kartaa mashiinka dhageysiga iyo qaybta Kaydka.",
    buttons: [
      {
        buttonLabel: "Play / Pause & Xawaaraha (0.85x – 1.25x)",
        explanation:
          "Dhageyso codka, dib ama horay u soco adigoo gujinaya jiidka waqtiga, ama beddel xawaaraha hadalka.",
      },
      {
        buttonLabel: "Ku Celi",
        explanation:
          "Haddii aad qoraalka wax ka beddesho ama cod kale tijaabiso, dib ugu samee cod cusub hal guji.",
      },
      {
        buttonLabel: "WAV & Soo Degso Video",
        explanation:
          "WAV wuxuu soo dejiyaa cod saafi ah; Soo Degso Video wuxuu soo saaraa MP4 shaashad madow ah oo codkaaga ku jiro.",
      },
      {
        buttonLabel: "Dubbing Video (Tab-ka Cusub)",
        explanation:
          "Soo geli video luqad kale ah, barnaamijku wuxuu u turjumayaa Af-Soomaali isagoo codka Soomaaliga si toos ah ugu xiraya MP4.",
      },
      {
        buttonLabel: "Kaydka (Dhageyso / Dib u Samee / Tirtir)",
        explanation:
          "Qaybta Kaydka waxaad ka helaysaa dhammaan qoraalladaadii hore si aad mar kale u furto ama u soo dejiso.",
      },
    ],
    tip: "Video-ga MP4 wuxuu diyaar u yahay inaad si toos ah ugu dirto WhatsApp ama ugu soo geliso YouTube iyo TikTok.",
    icon: Film,
  },
  {
    shortLabel: "Nav & Caawimaad",
    title: "5. Navigation Bar & Xiriirka WhatsApp",
    summary:
      "Baro sida loo isticmaalo Navigation Bar-ka barnaamijka iyo meesha aad caawimaad toos ah ka heli karto.",
    buttons: [
      {
        buttonLabel: "Istuudiyaha · Wada-hadal · Dubbing Video · Kaydka",
        explanation:
          "Kala beddel bogagga adigoo ka gujinaya batoonada sare (kumbuyuutarka) ama kuwa hoose (taleefanka).",
      },
      {
        buttonLabel: "Sharaxaad / Hagaha Isticmaalka",
        explanation:
          "Mar kasta oo aad rabto inaad dib u eegto sharaxaaddan, guji 'Sharaxaad' ee Navigation Bar-ka ama liiska akoonka.",
      },
      {
        buttonLabel: "Caawimaad / WhatsApp",
        explanation:
          "Haddii aad wax fahmi weydo ama ku wareerto isticmaalka app-ka, si toos ah ula soo xiriir WhatsApp adigoo gujinaya batoonkan.",
      },
    ],
    tip: "Haddii wax kaa khaldamaan ama aad u baahan tahay caawimaad gaar ah, fariin WhatsApp ah noo soo dir wakhti kasta.",
    icon: Navigation,
  },
];

export function OnboardingGuideModal({
  userName,
  isOpen,
  onComplete,
}: OnboardingGuideModalProps) {
  const [stepIndex, setStepIndex] = useState(0);

  if (!isOpen) return null;

  const current = GUIDE_STEPS[stepIndex];
  const Icon = current.icon;
  const isLast = stepIndex === GUIDE_STEPS.length - 1;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl max-w-2xl w-full max-h-[92vh] flex flex-col overflow-hidden shadow-xl">
        {/* Modal Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0 bg-slate-50/70">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/assets/aistudio/file_0000000000e081fa98348f89d71d7119_52682713.png"
              alt="Nolan logo"
              referrerPolicy="no-referrer"
              className="h-9 w-9 rounded-full object-cover border border-slate-200 shrink-0"
            />
            <div className="min-w-0">
              <p className="text-xs font-medium text-teal-700 truncate">
                Ku soo dhawoow Nolan, {userName}
              </p>
              <h2
                id="onboarding-title"
                className="text-base font-bold text-slate-900 font-display"
              >
                Hagaha & Sharaxaadda Batoonada Nolan
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onComplete}
            aria-label="Xir hagaha"
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-lg transition-colors shrink-0 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Clickable Step Tabs */}
        <div className="px-5 sm:px-6 pt-3 pb-2 border-b border-slate-100 flex items-center gap-1.5 overflow-x-auto shrink-0">
          {GUIDE_STEPS.map((step, idx) => {
            const active = idx === stepIndex;
            const visited = idx < stepIndex;
            return (
              <button
                key={step.title}
                type="button"
                onClick={() => setStepIndex(idx)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? "bg-teal-700 text-white"
                    : visited
                      ? "bg-teal-50 text-teal-800 hover:bg-teal-100"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
                }`}
              >
                {idx + 1}. {step.shortLabel}
              </button>
            );
          })}
        </div>

        {/* Scrollable Step Body */}
        <div className="p-5 sm:p-6 space-y-4 overflow-y-auto">
          <div className="flex items-start gap-3.5">
            <div className="h-10 w-10 rounded-xl bg-teal-50 border border-teal-200 text-teal-700 flex items-center justify-center shrink-0">
              <Icon className="h-5 w-5" />
            </div>
            <div className="space-y-1 min-w-0">
              <h3 className="text-base font-semibold text-slate-900">
                {current.title}
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                {current.summary}
              </p>
            </div>
          </div>

          {/* Button-by-button explanation list */}
          <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 bg-white overflow-hidden">
            {current.buttons.map((item) => (
              <div key={item.buttonLabel} className="px-4 py-3 space-y-1">
                <p className="text-xs font-semibold text-slate-900">
                  {item.buttonLabel}
                </p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {item.explanation}
                </p>
              </div>
            ))}
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-xs text-slate-700 leading-relaxed flex items-start gap-2">
            <Bookmark className="h-3.5 w-3.5 text-teal-700 mt-0.5 shrink-0" />
            <span>
              <strong className="text-slate-900">Talo: </strong>
              {current.tip}
            </span>
          </div>

          {/* Permanent Confusion / Help WhatsApp Support Callout on every step */}
          <div className="bg-emerald-50/80 border border-emerald-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-emerald-950">
                Ma ku wareertay ama wax ma fahmi weyday?
              </p>
              <p className="text-xs text-emerald-900 leading-relaxed">
                Haddii aad ku dhibtooto meel ka mid ah app-ka ama su&apos;aal qabto, si toos ah iigala soo xiriir WhatsApp.
              </p>
            </div>
            <a
              href={WHATSAPP_SUPPORT_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <MessageCircle className="h-4 w-4" />
              <span>La Xiriir WhatsApp</span>
            </a>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 sm:px-6 py-4 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <span className="text-xs font-mono tabular-nums text-slate-500">
            Tallaabada {stepIndex + 1} / {GUIDE_STEPS.length}
          </span>

          <div className="flex items-center gap-2">
            {stepIndex > 0 && (
              <button
                type="button"
                onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Dib u Noqo</span>
              </button>
            )}

            {!isLast ? (
              <button
                type="button"
                onClick={() =>
                  setStepIndex((i) => Math.min(GUIDE_STEPS.length - 1, i + 1))
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <span>Xiga</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onComplete}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Check className="h-3.5 w-3.5" />
                <span>Bilow Isticmaalka</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
