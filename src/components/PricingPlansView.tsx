import { useState } from "react";
import { Check, Loader2, MessageCircle, Sparkles } from "lucide-react";
import type { SubscriptionPlanId } from "../types/voice";
import { SUBSCRIPTION_PLANS } from "../types/voice";

const WHATSAPP_BASE = "https://wa.me/252905149657";

interface PricingPlansViewProps {
  userEmail: string;
  currentPlanId: SubscriptionPlanId;
  monthlyCharLimit: number;
  monthlyCharsUsed: number;
  requestedPlanId: "none" | "starter_100k" | "pro_200k";
  daysRemaining?: number | null;
  planExpiresAt?: number;
  isExpired?: boolean;
  isAdmin: boolean;
  onRequestUpgrade: (planId: "starter_100k" | "pro_200k") => Promise<void>;
}

export function PricingPlansView({
  userEmail,
  currentPlanId,
  monthlyCharLimit,
  monthlyCharsUsed,
  requestedPlanId,
  daysRemaining,
  planExpiresAt,
  isExpired,
  isAdmin,
  onRequestUpgrade,
}: PricingPlansViewProps) {
  const [submittingPlan, setSubmittingPlan] = useState<"starter_100k" | "pro_200k" | null>(null);
  const [confirmedPlan, setConfirmedPlan] = useState<"starter_100k" | "pro_200k" | null>(null);

  const usedPercent = Math.min(
    100,
    Math.round((monthlyCharsUsed / Math.max(1, monthlyCharLimit)) * 100)
  );
  const remainingChars = Math.max(0, monthlyCharLimit - monthlyCharsUsed);
  const activePlan =
    SUBSCRIPTION_PLANS.find((p) => p.id === currentPlanId) || SUBSCRIPTION_PLANS[0];

  const handleSelectPaidPlan = async (planId: "starter_100k" | "pro_200k") => {
    setSubmittingPlan(planId);
    try {
      await onRequestUpgrade(planId);
      setConfirmedPlan(planId);
    } finally {
      setSubmittingPlan(null);
    }
  };

  const buildWhatsAppLink = (planId: "starter_100k" | "pro_200k") => {
    const plan = SUBSCRIPTION_PLANS.find((p) => p.id === planId);
    const msg = `Salaan Nolan, waxaan rabaa inaan ka faa'iidaysto ${plan?.name || planId} (${plan?.priceLabel}/bishii - ${plan?.charLimitLabel}). Email-kaygu waa: ${userEmail}`;
    return `${WHATSAPP_BASE}?text=${encodeURIComponent(msg)}`;
  };

  const expiryDateStr =
    planExpiresAt && planExpiresAt > 0
      ? new Date(planExpiresAt).toLocaleDateString("so-SO", {
          year: "numeric",
          month: "short",
          day: "numeric",
        })
      : null;

  return (
    <div className="space-y-6 animate-nolan-in">
      {/* Current Quota Summary */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-teal-700">
              {isAdmin ? "Akoonka Maamulka (Admin)" : "Xadka Xarfaha Bisha"}
            </p>
            <h2 className="text-lg font-bold text-slate-900 font-display mt-0.5">
              {activePlan.name} · {activePlan.priceLabel}/bishii
            </h2>
            {currentPlanId !== "free" && expiryDateStr && daysRemaining !== null && (
              <p className="text-xs font-medium text-emerald-700 mt-1 font-mono tabular-nums">
                Kuu furan ilaa {expiryDateStr} ({daysRemaining} maalmood hadhay)
              </p>
            )}
            {isExpired && (
              <p className="text-xs font-medium text-amber-700 mt-1">
                Mudadii hore way dhammaatay — akoonkaagu hadda wuxuu ku shaqaynayaa xadka 10,000 xaraf.
              </p>
            )}
          </div>
          <div className="text-left sm:text-right font-mono tabular-nums">
            <p className="text-sm font-semibold text-slate-900">
              {monthlyCharsUsed.toLocaleString()} / {monthlyCharLimit.toLocaleString()} xaraf
            </p>
            <p className="text-xs text-slate-500">
              Hadhaaga bishan: {remainingChars.toLocaleString()} xaraf
            </p>
          </div>
        </div>

        <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
          <div
            className={`h-full transition-transform duration-300 origin-left ${
              usedPercent >= 95 ? "bg-rose-600" : usedPercent >= 75 ? "bg-amber-600" : "bg-teal-700"
            }`}
            style={{ width: `${Math.max(2, usedPercent)}%` }}
          />
        </div>

        <p className="text-xs text-slate-600 leading-relaxed">
          Marka aad dhaafto xadka bilaashka ah ee 10,000 xaraf bishii, waxaad si fudud u dooran kartaa qorshaha <strong className="text-slate-900">$0.25/bishii (100,000 xaraf)</strong> ama <strong className="text-slate-900">$0.50/bishii (200,000 xaraf)</strong>.
        </p>
      </div>

      {/* Confirmation Notice after clicking a paid plan */}
      {(confirmedPlan || requestedPlanId !== "none") && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-emerald-950">
              Codsiga qorshaha waa la diiwaan geliyay
            </p>
            <p className="text-xs text-emerald-900 leading-relaxed">
              Si lacag bixinta loogu furo akoonkaaga markiiba (EVC Plus, Zaad, Sahal, ama PayPal), guji batoonka WhatsApp si aad ula xiriirto maamulaha.
            </p>
          </div>
          <a
            href={buildWhatsAppLink(
              confirmedPlan || (requestedPlanId === "pro_200k" ? "pro_200k" : "starter_100k")
            )}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <MessageCircle className="h-4 w-4" />
            <span>Ku Bixi & Fur WhatsApp</span>
          </a>
        </div>
      )}

      {/* 3 Plan Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-stretch">
        {SUBSCRIPTION_PLANS.map((plan) => {
          const isCurrent = plan.id === currentPlanId;
          const isPaid = plan.id !== "free";
          const isRequested = requestedPlanId === plan.id;

          return (
            <div
              key={plan.id}
              className={`bg-white rounded-2xl p-6 flex flex-col justify-between transition-shadow ${
                plan.recommended
                  ? "border-2 border-teal-700 shadow-sm"
                  : "border border-slate-200"
              }`}
            >
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-slate-900 font-display">
                      {plan.name}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {plan.charLimitLabel}
                    </p>
                  </div>
                  {plan.recommended && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-teal-800">
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>Ugu Fiican</span>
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

                <ul className="space-y-2 pt-2 border-t border-slate-100">
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2 text-xs text-slate-700">
                      <Check className="h-3.5 w-3.5 text-teal-700 mt-0.5 shrink-0" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="pt-6 mt-4 border-t border-slate-100">
                {isCurrent ? (
                  <div className="w-full py-2.5 px-4 text-center text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-lg">
                    Qorshahaaga Hadda
                  </div>
                ) : isPaid ? (
                  <div className="space-y-2">
                    <button
                      type="button"
                      disabled={submittingPlan === plan.id}
                      onClick={() =>
                        void handleSelectPaidPlan(plan.id as "starter_100k" | "pro_200k")
                      }
                      className={`w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                        plan.recommended
                          ? "text-white bg-teal-700 hover:bg-teal-800"
                          : "text-white bg-slate-900 hover:bg-slate-800"
                      } disabled:opacity-60`}
                    >
                      {submittingPlan === plan.id ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          <span>Diiwaan gelinaya...</span>
                        </>
                      ) : (
                        <span>
                          {isRequested
                            ? `La Codsaday (${plan.priceLabel})`
                            : `Dooro ${plan.priceLabel} · ${
                                plan.monthlyCharLimit === 200000 ? "200k" : "100k"
                              } Xaraf`}
                        </span>
                      )}
                    </button>
                    <a
                      href={buildWhatsAppLink(plan.id as "starter_100k" | "pro_200k")}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full py-2 inline-flex items-center justify-center gap-1.5 text-xs font-medium text-emerald-700 hover:text-emerald-800"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      <span>WhatsApp ku bixi si toos ah</span>
                    </a>
                  </div>
                ) : (
                  <div className="w-full py-2.5 px-4 text-center text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg">
                    Qorshaha Bilaashka (10k)
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
