import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Mail,
  MailOpen,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import type { SubscriptionPlanId } from "../types/voice";
import { SUBSCRIPTION_PLANS } from "../types/voice";

interface PlanEnvelopeModalProps {
  isOpen: boolean;
  isUnread: boolean;
  title?: string;
  body?: string;
  planId?: SubscriptionPlanId;
  sentAtLabel?: string;
  onAcknowledgeAndClose: () => Promise<void> | void;
  onCloseOnly: () => void;
}

export function PlanEnvelopeModal({
  isOpen,
  isUnread,
  title,
  body,
  planId,
  sentAtLabel,
  onAcknowledgeAndClose,
  onCloseOnly,
}: PlanEnvelopeModalProps) {
  const [openedEnvelope, setOpenedEnvelope] = useState(!isUnread);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setOpenedEnvelope(!isUnread);
    }
  }, [isOpen, isUnread]);

  if (!isOpen) return null;

  const hasMessage = Boolean(title && body);
  const planMeta =
    SUBSCRIPTION_PLANS.find((p) => p.id === planId) || SUBSCRIPTION_PLANS[0];

  const handleConfirmRead = async () => {
    setClosing(true);
    try {
      await onAcknowledgeAndClose();
    } finally {
      setClosing(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="envelope-modal-title"
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 animate-nolan-fade"
    >
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden animate-nolan-in">
        {/* Top Dark Header */}
        <div className="bg-slate-950 text-white px-6 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {openedEnvelope ? (
              <MailOpen className="h-5 w-5 text-teal-400 shrink-0" />
            ) : (
              <Mail className="h-5 w-5 text-amber-300 shrink-0" />
            )}
            <div>
              <h2
                id="envelope-modal-title"
                className="text-sm font-bold font-display text-white"
              >
                {hasMessage
                  ? "Baqshadda Maamulka Nolan"
                  : "Sanduuqa Farriimaha Nolan"}
              </h2>
              <p className="text-[11px] text-slate-400">
                {sentAtLabel || "Farriin rasmi ah oo akoonkaaga ku socota"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onCloseOnly}
            aria-label="Xir baqshadda"
            className="h-8 w-8 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 inline-flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        {!hasMessage ? (
          <div className="p-7 text-center space-y-4">
            <div className="mx-auto h-14 w-14 rounded-2xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-500">
              <Mail className="h-6 w-6" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-slate-900 font-display">
                Weli farriin cusub ma taallo
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                Marka aad codsato qaybaha lacagta ($0.25 ama $0.50) ee uu maamuluhu kuu furo, baqshadda ogeysiiska halkan ayay toos kuugu soo dhici doontaa.
              </p>
            </div>
            <button
              type="button"
              onClick={onCloseOnly}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
            >
              Xir
            </button>
          </div>
        ) : !openedEnvelope ? (
          <div className="p-7 text-center space-y-5 bg-gradient-to-b from-slate-50 to-white">
            {/* Custom SVG Envelope Graphic */}
            <div className="mx-auto w-36 h-24 relative flex items-center justify-center">
              <svg
                viewBox="0 0 160 108"
                className="w-full h-full drop-shadow-sm"
                aria-hidden="true"
              >
                <rect
                  x="6"
                  y="10"
                  width="148"
                  height="92"
                  rx="12"
                  fill="#0f172a"
                  stroke="#0f766e"
                  strokeWidth="2.5"
                />
                <path
                  d="M10 16 L80 62 L150 16"
                  fill="none"
                  stroke="#14b8a6"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M10 96 L58 56 M150 96 L102 56"
                  stroke="#334155"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                <circle cx="80" cy="60" r="14" fill="#0d9488" />
                <path
                  d="M74 60 L78.5 64.5 L87 55.5"
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-teal-700">
                Baqshad Rasmi ah · {planMeta.name} ({planMeta.priceLabel})
              </p>
              <h3 className="text-lg font-bold text-slate-900 font-display">
                Baqshad cusub ayaa kuu soo dhacday!
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed max-w-sm mx-auto">
                Maamulka Nolan ayaa kuu soo diray warqad rasmi ah oo ku saabsan xaaladda qorshahaaga iyo talooyinka isticmaalka.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setOpenedEnvelope(true)}
              className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold shadow-sm transition-all cursor-pointer"
            >
              <MailOpen className="h-4 w-4" />
              <span>Fur Baqshadda & Akhri Farriinta</span>
            </button>
          </div>
        ) : (
          <div className="p-6 space-y-5">
            <div
              className={`border rounded-xl p-4 space-y-2 ${
                planMeta.id === "free"
                  ? "bg-rose-50 border-rose-200"
                  : "bg-teal-50 border-teal-200"
              }`}
            >
              <div
                className={`flex items-center gap-2 text-xs font-semibold ${
                  planMeta.id === "free" ? "text-rose-800" : "text-teal-800"
                }`}
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>
                  {planMeta.name} · {planMeta.priceLabel}/bishii ·{" "}
                  {planMeta.charLimitLabel}
                </span>
              </div>
              <h3 className="text-base font-bold text-slate-900 font-display">
                {title}
              </h3>
              <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                {body}
              </p>
            </div>

            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3">
              <ShieldCheck className="h-5 w-5 text-amber-700 mt-0.5 shrink-0" />
              <div className="text-xs text-amber-950 space-y-1">
                <p className="font-semibold">
                  Talo Muhiim ah (Si Taxaddar leh u Isticmaal):
                </p>
                <p className="leading-relaxed">
                  Xaraf kasta oo aad cod u beddesho wuxuu ka go’ayaa xadkaaga bisha. Kahor intaadan gujin “Samee Codka”, hubi in qoraalkaagu sax yahay kuna tijaabi weedho gaagaaban haddii aad hubinayso shucuurta codka.
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                disabled={closing}
                onClick={() => void handleConfirmRead()}
                className="w-full sm:w-auto min-h-[42px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
              >
                <Sparkles className="h-4 w-4 text-teal-400" />
                <span>Waayahay, Waan Fahmay</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
