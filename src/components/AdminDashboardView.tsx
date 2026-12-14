import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Mail,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  Sparkles,
  Users,
  Volume2,
} from "lucide-react";
import type {
  ActivityLogDoc,
  AdminPlanUpdateOptions,
  UserProfileDoc,
} from "../services/userService";
import {
  ADMIN_EMAIL,
  fetchAdminDashboardData,
  getEffectiveQuota,
  setAdminUserPlan,
  setAdminUserRole,
} from "../services/userService";
import type { SubscriptionPlanId } from "../types/voice";
import { SUBSCRIPTION_PLANS } from "../types/voice";
import {
  AdminUnlockWizardModal,
  type AdminWizardMode,
} from "./AdminUnlockWizardModal";

interface AdminDashboardViewProps {
  currentUserEmail: string;
}

type LogFilter = "all" | "login" | "tts" | "error";

function formatTimestamp(ts?: { toDate: () => Date }): string {
  if (!ts) return "Hadda";
  try {
    return ts.toDate().toLocaleString("so-SO", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "Hadda";
  }
}

function formatActionLabel(action: ActivityLogDoc["actionType"]): string {
  switch (action) {
    case "login":
      return "Soo gelid Google";
    case "tts_single":
      return "Sameyn Cod (Hal Qof)";
    case "tts_dialogue":
      return "Sameyn Wada-hadal";
    case "translate":
      return "Turjumaad Soomaali";
    case "polish":
      return "Hagaajin Qoraal";
    case "export_video":
      return "Dhoofin Video MP4";
    case "video_dub":
      return "Dubbing Video Soomaali";
    default:
      return action;
  }
}

export function AdminDashboardView({
  currentUserEmail,
}: AdminDashboardViewProps) {
  const [users, setUsers] = useState<UserProfileDoc[]>([]);
  const [logs, setLogs] = useState<ActivityLogDoc[]>([]);
  const [serverHealthy, setServerHealthy] = useState<boolean | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [userSearch, setUserSearch] = useState("");
  const [logFilter, setLogFilter] = useState<LogFilter>("all");
  const [updatingUid, setUpdatingUid] = useState<string | null>(null);
  const [adminNotice, setAdminNotice] = useState<string | null>(null);
  const [wizardState, setWizardState] = useState<{
    isOpen: boolean;
    mode: AdminWizardMode;
    targetUser: UserProfileDoc | null;
    initialPlanId: SubscriptionPlanId;
  }>({
    isOpen: false,
    mode: "unlock",
    targetUser: null,
    initialPlanId: "starter_100k",
  });

  const loadData = async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const [dashboardData, healthRes] = await Promise.all([
        fetchAdminDashboardData(),
        fetch("/api/health").then((r) => r.ok).catch(() => false),
      ]);
      setUsers(dashboardData.users);
      setLogs(dashboardData.logs);
      setServerHealthy(healthRes);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Xogta maamulka lama soo qaadi karin."
      );
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const stats = useMemo(() => {
    const totalUsers = users.length;
    const totalGenerations = users.reduce(
      (sum, u) => sum + (u.totalGenerations || 0),
      0
    );
    const totalCharacters = users.reduce(
      (sum, u) => sum + (u.totalCharacters || 0),
      0
    );
    const videoExports = logs.filter(
      (l) => l.actionType === "export_video" && l.status === "success"
    ).length;
    const errorCount = logs.filter((l) => l.status === "error").length;

    const now = Date.now();
    const activeLast24h = users.filter((u) => {
      const ms = u.lastLoginAt?.toDate?.()?.getTime?.() || 0;
      return now - ms <= 24 * 60 * 60 * 1000;
    }).length;

    return {
      totalUsers,
      activeLast24h,
      totalGenerations,
      totalCharacters,
      videoExports,
      errorCount,
    };
  }, [users, logs]);

  const pendingUpgradeUsers = useMemo(
    () =>
      users.filter(
        (u) => u.requestedPlanId === "starter_100k" || u.requestedPlanId === "pro_200k"
      ),
    [users]
  );

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q)
    );
  }, [users, userSearch]);

  const filteredLogs = useMemo(() => {
    if (logFilter === "login") {
      return logs.filter((l) => l.actionType === "login");
    }
    if (logFilter === "tts") {
      return logs.filter(
        (l) => l.actionType === "tts_single" || l.actionType === "tts_dialogue"
      );
    }
    if (logFilter === "error") {
      return logs.filter((l) => l.status === "error");
    }
    return logs;
  }, [logs, logFilter]);

  const handleToggleRole = async (target: UserProfileDoc) => {
    if (target.email.toLowerCase() === ADMIN_EMAIL) return;
    const nextRole = target.role === "admin" ? "user" : "admin";
    setUpdatingUid(target.uid);
    try {
      await setAdminUserRole(target, nextRole);
      setUsers((prev) =>
        prev.map((u) => (u.uid === target.uid ? { ...u, role: nextRole } : u))
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Beddelista doorka ma suuroobin."
      );
    } finally {
      setUpdatingUid(null);
    }
  };

  const openUnlockWizard = (
    target: UserProfileDoc,
    planId: "starter_100k" | "pro_200k"
  ) => {
    setWizardState({
      isOpen: true,
      mode: "unlock",
      targetUser: target,
      initialPlanId: planId,
    });
  };

  const openRevokeWizard = (target: UserProfileDoc) => {
    setWizardState({
      isOpen: true,
      mode: "revoke",
      targetUser: target,
      initialPlanId: "free",
    });
  };

  const handleChangePlan = async (
    target: UserProfileDoc,
    planId: SubscriptionPlanId,
    options: AdminPlanUpdateOptions = {}
  ) => {
    setUpdatingUid(target.uid);
    setAdminNotice(null);
    setErrorMessage(null);
    const planMeta =
      SUBSCRIPTION_PLANS.find((p) => p.id === planId) || SUBSCRIPTION_PLANS[0];
    try {
      const result = await setAdminUserPlan(target, planId, options);
      setUsers((prev) =>
        prev.map((u) =>
          u.uid === target.uid
            ? {
                ...u,
                planId: planMeta.id,
                monthlyCharLimit: planMeta.monthlyCharLimit,
                requestedPlanId: "none",
                monthlyCharsUsed: options.resetUsage ? 0 : u.monthlyCharsUsed || 0,
                planDurationDays: result.planDurationDays,
                planExpiresAt: result.planExpiresAt,
                paymentMethod: result.paymentMethod,
                inboxUnread: Boolean(result.inboxTitle),
                inboxTitle: result.inboxTitle || u.inboxTitle,
              }
            : u
        )
      );
      setWizardState((prev) => ({ ...prev, isOpen: false }));
      if (planMeta.id === "starter_100k" || planMeta.id === "pro_200k") {
        setAdminNotice(
          `${target.displayName} waxaa loo furay ${planMeta.name} (${planMeta.priceLabel} · ${result.planDurationDays} maalmood), baqshad farriin ahna toos ayaa loogu diray!`
        );
      } else if (options.resetUsage) {
        setAdminNotice(`Tirada bisha ee ${target.displayName} waa la ebereeyay.`);
      } else {
        setAdminNotice(
          `${target.displayName} waxaa laga soo celiyay qaybtii lacagta, waxaana loo diray baqshad ogeysiis ah (10k Bilaash).`
        );
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Cusbooneysiinta qorshaha ma suuroobin."
      );
    } finally {
      setUpdatingUid(null);
    }
  };

  return (
    <div className="space-y-6">
      <AdminUnlockWizardModal
        isOpen={wizardState.isOpen}
        mode={wizardState.mode}
        targetUser={wizardState.targetUser}
        initialPlanId={wizardState.initialPlanId}
        isSubmitting={
          Boolean(wizardState.targetUser && updatingUid === wizardState.targetUser.uid)
        }
        onClose={() => setWizardState((prev) => ({ ...prev, isOpen: false }))}
        onConfirm={handleChangePlan}
      />

      {/* Dark Admin Command Banner */}
      <div className="bg-slate-950 text-white rounded-2xl px-6 py-5 flex flex-wrap items-center justify-between gap-4 border border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-teal-400" />
            <h2 className="text-base sm:text-lg font-bold text-white font-display">
              Xarunta Maamulka & Fasaxidda Lacagaha
            </h2>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Admin: {currentUserEmail} · U fasax qorshayaasha $0.25 iyo $0.50 marka laguu soo diro lacagta si baqshad farriin ah loogu diro isticmaalaha.
          </p>
        </div>

        <button
          type="button"
          disabled={isLoading}
          onClick={() => void loadData()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-800 border border-slate-700 hover:bg-slate-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
          <span>Cusbooneysii</span>
        </button>
      </div>

      {adminNotice && (
        <div
          role="status"
          className="bg-teal-50 border border-teal-200 text-teal-900 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs sm:text-sm animate-nolan-fade"
        >
          <div className="flex items-center gap-2">
            <Mail className="h-4 w-4 text-teal-700 shrink-0" />
            <span>{adminNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setAdminNotice(null)}
            className="text-xs font-semibold text-teal-800 hover:text-teal-950 cursor-pointer shrink-0"
          >
            Xir
          </button>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="bg-rose-50 border border-rose-200 text-rose-900 rounded-xl px-4 py-3 flex items-start gap-2.5 text-sm"
        >
          <AlertCircle className="h-4 w-4 text-rose-700 mt-0.5 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Pending Payment / Upgrade Requests Queue */}
      {pendingUpgradeUsers.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-amber-700 shrink-0" />
              <h3 className="text-sm font-bold text-amber-950 font-display">
                Codsiyada Lacagta ee Sugaya Fasaxidda ({pendingUpgradeUsers.length})
              </h3>
            </div>
            <span className="text-xs text-amber-800">
              Markaad fasaxdo, baqshad farriin ah ayaa toos ugu dhacaysa qofka
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {pendingUpgradeUsers.map((u) => {
              const reqPlan =
                u.requestedPlanId === "pro_200k" ? "pro_200k" : "starter_100k";
              const reqLabel =
                reqPlan === "pro_200k"
                  ? "$0.50 · Pro (200,000 xaraf)"
                  : "$0.25 · Plus (100,000 xaraf)";
              return (
                <div
                  key={`req-${u.uid}`}
                  className="bg-white border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {u.displayName}
                    </p>
                    <p className="text-xs text-slate-500 truncate">{u.email}</p>
                    <p className="text-xs font-semibold text-amber-800 mt-1">
                      Codsaday: {reqLabel}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={updatingUid === u.uid}
                    onClick={() => openUnlockWizard(u, reqPlan)}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Mail className="h-3.5 w-3.5" />
                    <span>Bilow Habka Furitaanka</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Dadka Soo Galay</span>
            <Users className="h-4 w-4 text-slate-400" />
          </div>
          <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-2">
            {stats.totalUsers}
          </p>
          <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
            {stats.activeLast24h} firfircoon 24-kii saac
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Codadka La Sameeyay</span>
            <Volume2 className="h-4 w-4 text-slate-400" />
          </div>
          <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-2">
            {stats.totalGenerations}
          </p>
          <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
            {stats.videoExports} video MP4 la dhoofiyay
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Xarfaha Guud</span>
            <Activity className="h-4 w-4 text-slate-400" />
          </div>
          <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-2">
            {stats.totalCharacters.toLocaleString()}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Wadarta xarfaha loo beddelay cod
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Xaaladda Server-ka</span>
            {serverHealthy ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            ) : (
              <AlertCircle className="h-4 w-4 text-amber-600" />
            )}
          </div>
          <p className="text-lg font-bold text-slate-900 mt-2">
            {serverHealthy === null
              ? "Hubinaya..."
              : serverHealthy
              ? "Waa Shaqaynayaa"
              : "Cilad Jirto"}
          </p>
          <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
            {stats.errorCount} khalad dhacay dhowaan
          </p>
        </div>
      </div>

      {/* Users Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Cidda Soo Gashay App-ka
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Liiska dadka Google ku soo galay, tirada codadka ay sameeyeen, iyo xilliga ugu dambeysay.
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="Raadi magac ama email..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-teal-700"
            />
          </div>
        </div>

        {isLoading ? (
          <div className="px-6 py-10 flex items-center justify-center gap-2 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Xogta waa la soo wadaa...</span>
          </div>
        ) : filteredUsers.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-slate-500">
            Isticmaale lama helin.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-6">Isticmaalaha</th>
                  <th className="py-3 px-4">Doorka</th>
                  <th className="py-3 px-4">Qorshaha & Xadka</th>
                  <th className="py-3 px-4">Hagaha</th>
                  <th className="py-3 px-4 text-right">Soo Gelid</th>
                  <th className="py-3 px-4 text-right">Codad</th>
                  <th className="py-3 px-4 text-right">Xaraf</th>
                  <th className="py-3 px-6 text-right">Markii Ugu Dambeysay</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredUsers.map((u) => {
                  const isMainAdmin = u.email.toLowerCase() === ADMIN_EMAIL;
                  const quota = getEffectiveQuota(u);
                  return (
                    <tr key={u.uid} className="hover:bg-slate-50/70">
                      <td className="py-3 px-6">
                        <div className="flex items-center gap-3 min-w-[200px]">
                          {u.photoURL ? (
                            <img
                              src={u.photoURL}
                              alt={u.displayName}
                              referrerPolicy="no-referrer"
                              className="h-8 w-8 rounded-full object-cover border border-slate-200 shrink-0"
                            />
                          ) : (
                            <div className="h-8 w-8 rounded-full bg-slate-200 text-slate-700 flex items-center justify-center text-xs font-semibold shrink-0">
                              {u.displayName.slice(0, 1).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="font-medium text-slate-900 truncate">
                              {u.displayName}
                            </p>
                            <p className="text-xs text-slate-500 truncate">
                              {u.email}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {isMainAdmin ? (
                          <span className="text-xs font-semibold text-teal-800">
                            Admin Guud
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={updatingUid === u.uid}
                            onClick={() => void handleToggleRole(u)}
                            className="text-xs font-medium text-slate-700 hover:text-teal-800 underline underline-offset-2 cursor-pointer"
                          >
                            {u.role === "admin" ? "Admin (Ka saar)" : "Isticmaale (Ka dhig Admin)"}
                          </button>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex flex-col gap-1.5 min-w-[235px]">
                          <select
                            aria-label={`Qorshaha ${u.displayName}`}
                            disabled={updatingUid === u.uid}
                            value={quota.rawPlanId}
                            onChange={(e) => {
                              const nextPlan = e.target.value as SubscriptionPlanId;
                              if (nextPlan === "free") {
                                openRevokeWizard(u);
                              } else {
                                openUnlockWizard(u, nextPlan);
                              }
                            }}
                            className="px-2 py-1 text-xs bg-white border border-slate-200 rounded-md text-slate-800 focus:outline-none focus:border-teal-700"
                          >
                            <option value="free">Bilaash (10k)</option>
                            <option value="starter_100k">$0.25 · Plus (100k)</option>
                            <option value="pro_200k">$0.50 · Pro (200k)</option>
                          </select>
                          <div className="flex flex-wrap items-center gap-1">
                            <button
                              type="button"
                              disabled={updatingUid === u.uid}
                              onClick={() => openUnlockWizard(u, "starter_100k")}
                              className={`px-2 py-0.5 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
                                quota.planId === "starter_100k"
                                  ? "bg-teal-700 text-white border-teal-700"
                                  : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-teal-50 hover:text-teal-800"
                              }`}
                            >
                              Fasax $0.25
                            </button>
                            <button
                              type="button"
                              disabled={updatingUid === u.uid}
                              onClick={() => openUnlockWizard(u, "pro_200k")}
                              className={`px-2 py-0.5 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
                                quota.planId === "pro_200k"
                                  ? "bg-teal-700 text-white border-teal-700"
                                  : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-teal-50 hover:text-teal-800"
                              }`}
                            >
                              Fasax $0.50
                            </button>
                            {quota.rawPlanId !== "free" && (
                              <button
                                type="button"
                                disabled={updatingUid === u.uid}
                                onClick={() => openRevokeWizard(u)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium border border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100 transition-colors cursor-pointer"
                              >
                                <RotateCcw className="h-3 w-3" />
                                <span>Ka Soo Celi</span>
                              </button>
                            )}
                          </div>
                          {quota.rawPlanId !== "free" && quota.planDurationDays > 0 && (
                            <span className="text-[11px] font-mono tabular-nums text-slate-500">
                              {quota.isExpired
                                ? "Waqtigii wuu dhacay"
                                : `${quota.daysRemaining} maalmood hadhay · ${quota.paymentMethod || "La xaqiijiyay"}`}
                            </span>
                          )}
                          <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-500">
                            <span>
                              {quota.monthlyCharsUsed.toLocaleString()} /{" "}
                              {quota.monthlyCharLimit.toLocaleString()}
                            </span>
                            {quota.monthlyCharsUsed > 0 && (
                              <button
                                type="button"
                                disabled={updatingUid === u.uid}
                                onClick={() =>
                                  void handleChangePlan(u, quota.rawPlanId, {
                                    resetUsage: true,
                                  })
                                }
                                className="font-sans text-teal-700 hover:underline cursor-pointer"
                              >
                                Eber ka dhig
                              </button>
                            )}
                          </div>
                          {quota.requestedPlanId !== "none" && (
                            <span className="text-[11px] font-semibold text-amber-800">
                              Codsi cusub:{" "}
                              {quota.requestedPlanId === "pro_200k"
                                ? "$0.50 (200k)"
                                : "$0.25 (100k)"}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap text-slate-600">
                        {u.onboardingCompleted ? "Dhammaystiray" : "Cusub"}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-700">
                        {u.loginCount || 1}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-700">
                        {u.totalGenerations || 0}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-700">
                        {(u.totalCharacters || 0).toLocaleString()}
                      </td>
                      <td className="py-3 px-6 text-right font-mono tabular-nums text-xs text-slate-500 whitespace-nowrap">
                        {formatTimestamp(u.lastLoginAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Activity Feed */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Dhaqdhaqaaqa App-ka ee Ugu Dambeeyay
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Soo gelitaanka, samaynta codadka, turjumaadda, iyo khaladaadka haddii ay jiraan.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: "all", label: "Dhammaan" },
                { id: "login", label: "Soo Gelid" },
                { id: "tts", label: "Codad" },
                { id: "error", label: "Khaladaad" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setLogFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  logFilter === tab.id
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {filteredLogs.length === 0 ? (
          <div className="px-6 py-8 text-center text-sm text-slate-500">
            Wax dhaqdhaqaaq ah weli ma diiwaan gashana qaybtan.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredLogs.slice(0, 40).map((log) => (
              <div
                key={log.id}
                className="px-6 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="font-semibold text-slate-900">
                    {log.userName}
                  </span>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span className="text-slate-700">
                    {formatActionLabel(log.actionType)}
                  </span>
                  {log.charCount > 0 && (
                    <>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span className="font-mono tabular-nums text-slate-500">
                        {log.charCount.toLocaleString()} xaraf
                      </span>
                    </>
                  )}
                  {log.voiceName && (
                    <>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span className="text-slate-500">{log.voiceName}</span>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <span
                    className={`inline-flex items-center gap-1 font-medium ${
                      log.status === "success"
                        ? "text-emerald-700"
                        : "text-rose-700"
                    }`}
                  >
                    {log.status === "success" ? (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    ) : (
                      <AlertCircle className="h-3.5 w-3.5" />
                    )}
                    <span>{log.status === "success" ? "Guul" : "Khalad"}</span>
                  </span>
                  <span className="font-mono tabular-nums text-slate-400">
                    {formatTimestamp(log.createdAt)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
