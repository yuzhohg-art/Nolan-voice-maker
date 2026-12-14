import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  Check,
  CheckCircle2,
  Loader2,
  Mail,
  RotateCcw,
  ShieldCheck,
  X,
} from "lucide-react";
import type { AdminPlanUpdateOptions, UserProfileDoc } from "../services/userService";
import { SUBSCRIPTION_PLANS } from "../types/voice";
import type { SubscriptionPlanId } from "../types/voice";

export type AdminWizardMode = "unlock" | "revoke";

interface AdminUnlockWizardModalProps {
  isOpen: boolean;
  mode: AdminWizardMode;
  targetUser: UserProfileDoc | null;
  initialPlanId: SubscriptionPlanId;
  isSubmitting: boolean;
  onClose: () => void;
  onConfirm: (
    target: UserProfileDoc,
    planId: SubscriptionPlanId,
    options: AdminPlanUpdateOptions
  ) => Promise<void>;
}

const PAYMENT_METHODS = [
  "EVC Plus",
  "Zaad Service",
  "Sahal",
  "Waafi / eDahab",
  "PayPal / Kaar",
  "Hadiyad Maamul",
] as const;

const DURATION_PRESETS = [
  { days: 7, label: "7 Maalmood" },
  { days: 14, label: "14 Maalmood" },
  { days: 30, label: "30 Maalmood (1 Bil)" },
  { days: 60, label: "60 Maalmood (2 Bil)" },
  { days: 90, label: "90 Maalmood (3 Bil)" },
] as const;

export function AdminUnlockWizardModal({
  isOpen,
  mode,
  targetUser,
  initialPlanId,
  isSubmitting,
  onClose,
  onConfirm,
}: AdminUnlockWizardModalProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [selectedPlanId, setSelectedPlanId] = useState<"starter_100k" | "pro_200k">(
    initialPlanId === "pro_200k" ? "pro_200k" : "starter_100k"
  );
  const [paymentMethod, setPaymentMethod] = useState<string>(PAYMENT_METHODS[0]);
  const [paymentVerified, setPaymentVerified] = useState(false);
  const [durationDays, setDurationDays] = useState<number>(30);
  const [resetUsage, setResetUsage] = useState<boolean>(true);
  const [customNote, setCustomNote] = useState<string>("");
  const [revokeReason, setRevokeReason] = useState<string>("");
  const [revokeConfirmed, setRevokeConfirmed] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setStep(1);
    setSelectedPlanId(initialPlanId === "pro_200k" ? "pro_200k" : "starter_100k");
    setPaymentMethod(PAYMENT_METHODS[0]);
    setPaymentVerified(false);
    setDurationDays(30);
    setResetUsage(true);
    setCustomNote("");
    setRevokeReason("");
    setRevokeConfirmed(false);
  }, [isOpen, initialPlanId, targetUser?.uid, mode]);

  if (!isOpen || !targetUser) return null;

  const chosenPlan =
    SUBSCRIPTION_PLANS.find((p) => p.id === selectedPlanId) || SUBSCRIPTION_PLANS[1];
  const safeDays = Math.max(1, Math.min(365, Math.round(durationDays || 30)));
  const previewExpiryDate = new Date(
    Date.now() + safeDays * 24 * 60 * 60 * 1000
  ).toLocaleDateString("so-SO", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });

  if (mode === "revoke") {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="revoke-modal-title"
        className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 animate-nolan-fade"
      >
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden animate-nolan-in">
          <div className="bg-rose-950 text-white px-6 py-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <RotateCcw className="h-5 w-5 text-rose-300 shrink-0" />
              <div>
                <h2
                  id="revoke-modal-title"
                  className="text-sm font-bold font-display text-white"
                >
                  Ka Soo Celi Qaybta Lacagta
                </h2>
                <p className="text-[11px] text-rose-200 truncate">
                  {targetUser.displayName} · {targetUser.email}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Xir"
              className="h-8 w-8 rounded-lg text-rose-200 hover:text-white hover:bg-rose-900 inline-flex items-center justify-center cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="p-6 space-y-4">
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3 text-xs text-amber-950">
              <AlertTriangle className="h-4 w-4 text-amber-700 mt-0.5 shrink-0" />
              <p className="leading-relaxed">
                Tani waxay ka soo celinaysaa qorshaha lacagta akoonka{" "}
                <strong className="font-semibold">{targetUser.displayName}</strong>, waxayna ku celinaysaa xadka bilaashka ah (10,000 xaraf/bishii) iyadoo baqshad ogeysiis ah toos loogu dirayo.
              </p>
            </div>

            <div>
              <label
                htmlFor="revoke-reason-input"
                className="block text-xs font-semibold text-slate-800 mb-1.5"
              >
                1. Sababta aad uga soo celinayso qorshaha (ikhtiyaari):
              </label>
              <textarea
                id="revoke-reason-input"
                rows={2}
                value={revokeReason}
                onChange={(e) => setRevokeReason(e.target.value)}
                placeholder="Tusaale: Mudada ayaa dhammaatay ama lacagtu ma dhammaystirmin..."
                className="w-full px-3 py-2 text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-rose-600 resize-none"
              />
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer text-xs text-slate-800">
              <input
                type="checkbox"
                checked={revokeConfirmed}
                onChange={(e) => setRevokeConfirmed(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-rose-700 shrink-0"
              />
              <span>
                Waxaan xaqiijinayaa inaan rabo inaan ka soo celiyo qaybta lacagta ee qofkan kuna celiyo 10,000 xaraf.
              </span>
            </label>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
              >
                Ka Noqo
              </button>
              <button
                type="button"
                disabled={!revokeConfirmed || isSubmitting}
                onClick={() =>
                  void onConfirm(targetUser, "free", {
                    revokeReason,
                    resetUsage: false,
                  })
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg cursor-pointer"
              >
                {isSubmitting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RotateCcw className="h-3.5 w-3.5" />
                )}
                <span>Haa, Ka Soo Celi Qorshaha</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="unlock-wizard-title"
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 animate-nolan-fade"
    >
      <div className="w-full max-w-xl bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden animate-nolan-in">
        {/* Top Dark Wizard Header */}
        <div className="bg-slate-950 text-white px-6 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <ShieldCheck className="h-5 w-5 text-teal-400 shrink-0" />
            <div className="min-w-0">
              <h2
                id="unlock-wizard-title"
                className="text-sm font-bold font-display text-white truncate"
              >
                Habka Furitaanka Qaybta Lacagta
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                {targetUser.displayName} ({targetUser.email})
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Xir"
            className="h-8 w-8 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 inline-flex items-center justify-center cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 3-Step Indicator */}
        <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 text-xs">
          {[
            { num: 1, title: "1. Xaqiijinta Lacagta" },
            { num: 2, title: "2. Mudada & Xadka" },
            { num: 3, title: "3. Baqshadda & Fasax" },
          ].map((item) => {
            const active = step === item.num;
            const passed = step > item.num;
            return (
              <div
                key={item.num}
                className={`flex items-center gap-1.5 font-medium whitespace-nowrap ${
                  active
                    ? "text-teal-800 font-semibold"
                    : passed
                    ? "text-emerald-700"
                    : "text-slate-400"
                }`}
              >
                {passed && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
                <span>{item.title}</span>
              </div>
            );
          })}
        </div>

        {/* Wizard Step Content */}
        <div className="p-6 space-y-5">
          {step === 1 && (
            <div className="space-y-4">
              <div>
                <p className="text-xs font-semibold text-slate-900 mb-2">
                  Su’aasha 1: Qorshee ayaad u furaysaa isticmaalahan?
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {SUBSCRIPTION_PLANS.filter((p) => p.id !== "free").map((plan) => {
                    const active = selectedPlanId === plan.id;
                    return (
                      <button
                        key={plan.id}
                        type="button"
                        onClick={() =>
                          setSelectedPlanId(plan.id as "starter_100k" | "pro_200k")
                        }
                        className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                          active
                            ? "bg-teal-50 border-teal-700 text-teal-950"
                            : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold">{plan.name}</span>
                          <span className="font-mono tabular-nums text-xs font-bold text-teal-700">
                            {plan.priceLabel}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
                          {plan.charLimitLabel}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold text-slate-900 mb-2">
                  Su’aasha 2: Qaabkee ayuu qofku lacagta kuugu soo diray?
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {PAYMENT_METHODS.map((method) => {
                    const active = paymentMethod === method;
                    return (
                      <button
                        key={method}
                        type="button"
                        onClick={() => setPaymentMethod(method)}
                        className={`px-3 py-2 rounded-lg border text-xs font-medium text-left transition-colors whitespace-nowrap truncate cursor-pointer ${
                          active
                            ? "bg-slate-900 border-slate-900 text-white"
                            : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        {method}
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="flex items-start gap-2.5 p-3.5 rounded-xl border border-teal-200 bg-teal-50/70 cursor-pointer text-xs text-slate-800">
                <input
                  type="checkbox"
                  checked={paymentVerified}
                  onChange={(e) => setPaymentVerified(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-teal-700 shrink-0"
                />
                <span>
                  <strong>Su’aasha 3 (Xaqiijin):</strong> Haa, waxaan hubiyay in lacagta ({chosenPlan.priceLabel} · {paymentMethod}) ay si rasmi ah iigu soo dhacday ama aan anigu u fasaxayo.
                </span>
              </label>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <p className="text-xs font-semibold text-slate-900">
                    Su’aasha 4: Intee maalmood ayuu qorshuhu u furnaanayaa qofkan?
                  </p>
                  <span className="text-[11px] font-mono tabular-nums text-teal-700 font-semibold">
                    Ilaa {previewExpiryDate}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {DURATION_PRESETS.map((preset) => {
                    const active = durationDays === preset.days;
                    return (
                      <button
                        key={preset.days}
                        type="button"
                        onClick={() => setDurationDays(preset.days)}
                        className={`px-3 py-2 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          active
                            ? "bg-teal-50 border-teal-700 text-teal-900"
                            : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                  <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50">
                    <CalendarClock className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                    <input
                      type="number"
                      min={1}
                      max={365}
                      value={durationDays}
                      onChange={(e) => setDurationDays(Number(e.target.value) || 1)}
                      aria-label="Tirada maalmaha"
                      className="w-full text-xs font-mono tabular-nums bg-transparent text-slate-900 focus:outline-none"
                    />
                    <span className="text-[11px] text-slate-500 shrink-0">maalin</span>
                  </div>
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold text-slate-900 mb-2">
                  Su’aasha 5: Xisaabta xarfaha bishan ma la ebereeyaa (Reset 0)?
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setResetUsage(true)}
                    className={`p-3 rounded-xl border text-left text-xs transition-colors cursor-pointer ${
                      resetUsage
                        ? "bg-teal-50 border-teal-700 text-teal-950 font-semibold"
                        : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    Haa, ka bilow 0 xaraf (Kugula talinayaa)
                  </button>
                  <button
                    type="button"
                    onClick={() => setResetUsage(false)}
                    className={`p-3 rounded-xl border text-left text-xs transition-colors cursor-pointer ${
                      !resetUsage
                        ? "bg-teal-50 border-teal-700 text-teal-950 font-semibold"
                        : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    Maya, ha sii wado ({(targetUser.monthlyCharsUsed || 0).toLocaleString()} hore)
                  </button>
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div>
                <label
                  htmlFor="admin-custom-note"
                  className="block text-xs font-semibold text-slate-900 mb-1.5"
                >
                  Su’aasha 6: Fariin gaar ah oo baqshadda loogu daro (Ikhtiyaari):
                </label>
                <textarea
                  id="admin-custom-note"
                  rows={2}
                  maxLength={200}
                  value={customNote}
                  onChange={(e) => setCustomNote(e.target.value)}
                  placeholder="Tusaale: Waad ku mahadsan tahay adeegsiga Nolan, soo dhawow mar walba..."
                  className="w-full px-3 py-2 text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-teal-700 resize-none"
                />
              </div>

              <div className="bg-slate-950 text-white rounded-xl p-4 space-y-2 text-xs">
                <p className="font-semibold text-teal-300 flex items-center gap-1.5">
                  <Mail className="h-3.5 w-3.5" />
                  <span>Soo-koobidda Furitaanka & Baqshadda</span>
                </p>
                <div className="grid grid-cols-2 gap-y-1.5 gap-x-4 text-slate-300 pt-1">
                  <span>Isticmaalaha:</span>
                  <span className="font-semibold text-white truncate">
                    {targetUser.displayName}
                  </span>
                  <span>Qorshaha:</span>
                  <span className="font-semibold text-white">
                    {chosenPlan.name} ({chosenPlan.priceLabel})
                  </span>
                  <span>Xadka Xarfaha:</span>
                  <span className="font-mono tabular-nums text-white">
                    {chosenPlan.charLimitLabel}
                  </span>
                  <span>Qaabka Lacagta:</span>
                  <span className="text-white">{paymentMethod}</span>
                  <span>Mudada Furitaanka:</span>
                  <span className="font-mono tabular-nums text-teal-300">
                    {safeDays} maalmood (ilaa {previewExpiryDate})
                  </span>
                  <span>Xarfihii Hore:</span>
                  <span className="text-white">
                    {resetUsage ? "0 ayaa laga bilaabayaa" : "Waa la sii wadayaa"}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Footer Navigation */}
          <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100">
            {step > 1 ? (
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Dib u Noqo</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Ka Noqo
              </button>
            )}

            {step < 3 ? (
              <button
                type="button"
                disabled={step === 1 && !paymentVerified}
                onClick={() => setStep((s) => (s === 1 ? 2 : 3))}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-45 disabled:cursor-not-allowed rounded-lg cursor-pointer"
              >
                <span>Sii Wad</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() =>
                  void onConfirm(targetUser, selectedPlanId, {
                    durationDays: safeDays,
                    paymentMethod,
                    resetUsage,
                    customNote,
                  })
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg cursor-pointer"
              >
                {isSubmitting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Check className="h-3.5 w-3.5" />
                )}
                <span>Xaqiiji, Fur & Dir Baqshadda</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
