import type { User } from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from "firebase/firestore";
import { db, handleFirestoreError, OperationType } from "../firebase";
import type {
  GeneratedClip,
  PrebuiltVoiceName,
  SubscriptionPlanId,
  SynthesisQuality,
} from "../types/voice";
import { SUBSCRIPTION_PLANS } from "../types/voice";

export const ADMIN_EMAIL = "yuzhohg@gmail.com";

export type UserRole = "user" | "admin";

export interface UserProfileDoc {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  role: UserRole;
  onboardingCompleted: boolean;
  totalGenerations: number;
  totalCharacters: number;
  loginCount: number;
  planId?: SubscriptionPlanId;
  monthlyCharLimit?: 10000 | 100000 | 200000;
  monthlyCharsUsed?: number;
  usageMonth?: string;
  requestedPlanId?: "none" | "starter_100k" | "pro_200k";
  planDurationDays?: number;
  planExpiresAt?: number;
  paymentMethod?: string;
  inboxTitle?: string;
  inboxBody?: string;
  inboxUnread?: boolean;
  inboxPlanId?: SubscriptionPlanId;
  inboxSentAt?: Timestamp;
  createdAt?: Timestamp;
  lastLoginAt?: Timestamp;
}

export type ActivityActionType =
  | "login"
  | "tts_single"
  | "tts_dialogue"
  | "translate"
  | "polish"
  | "export_video"
  | "video_dub";

export interface ActivityLogDoc {
  id: string;
  userId: string;
  userName: string;
  actionType: ActivityActionType;
  charCount: number;
  voiceName: string;
  modelUsed: string;
  status: "success" | "error";
  createdAt?: Timestamp;
}

export function getCurrentUsageMonth(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export function getEffectiveQuota(profile: UserProfileDoc | null): {
  planId: SubscriptionPlanId;
  rawPlanId: SubscriptionPlanId;
  monthlyCharLimit: 10000 | 100000 | 200000;
  monthlyCharsUsed: number;
  usageMonth: string;
  requestedPlanId: "none" | "starter_100k" | "pro_200k";
  planDurationDays: number;
  planExpiresAt: number;
  daysRemaining: number | null;
  isExpired: boolean;
  paymentMethod: string;
} {
  const currentMonth = getCurrentUsageMonth();
  const rawPlanId: SubscriptionPlanId = profile?.planId || "free";
  const planExpiresAt = profile?.planExpiresAt || 0;
  const planDurationDays = profile?.planDurationDays || 0;
  const now = Date.now();
  const isExpired =
    rawPlanId !== "free" && planExpiresAt > 0 && now > planExpiresAt;
  const planId: SubscriptionPlanId = isExpired ? "free" : rawPlanId;

  const planMeta =
    SUBSCRIPTION_PLANS.find((p) => p.id === planId) || SUBSCRIPTION_PLANS[0];
  const monthlyCharLimit = isExpired
    ? 10000
    : profile?.monthlyCharLimit || planMeta.monthlyCharLimit;
  const sameMonth = profile?.usageMonth === currentMonth;
  const monthlyCharsUsed = sameMonth ? profile?.monthlyCharsUsed || 0 : 0;
  const requestedPlanId = profile?.requestedPlanId || "none";
  const daysRemaining =
    rawPlanId !== "free" && planExpiresAt > 0
      ? Math.max(0, Math.ceil((planExpiresAt - now) / (24 * 60 * 60 * 1000)))
      : null;

  return {
    planId,
    rawPlanId,
    monthlyCharLimit,
    monthlyCharsUsed,
    usageMonth: currentMonth,
    requestedPlanId,
    planDurationDays,
    planExpiresAt,
    daysRemaining,
    isExpired,
    paymentMethod: profile?.paymentMethod || "",
  };
}

function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now()}-${rand}`.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 128);
}

export function isUserAdmin(user: User | null, profile: UserProfileDoc | null): boolean {
  if (!user) return false;
  if (user.emailVerified && user.email?.toLowerCase() === ADMIN_EMAIL) {
    return true;
  }
  return profile?.role === "admin";
}

export async function syncUserOnSignIn(
  user: User
): Promise<{ profile: UserProfileDoc; shouldShowOnboarding: boolean }> {
  const userPath = `users/${user.uid}`;
  const userRef = doc(db, "users", user.uid);
  const currentMonth = getCurrentUsageMonth();

  const displayName = (
    user.displayName?.trim() ||
    user.email?.split("@")[0]?.trim() ||
    "Isticmaale"
  ).slice(0, 120);
  const email = (user.email || "user@example.com").trim().slice(0, 254);
  const photoURL = (user.photoURL || "").trim().slice(0, 500);
  const isBootstrappedAdmin =
    user.emailVerified && email.toLowerCase() === ADMIN_EMAIL;

  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, userPath);
  }

  let profile: UserProfileDoc;
  let shouldShowOnboarding = false;

  if (!snap.exists()) {
    const newProfile: UserProfileDoc = {
      uid: user.uid,
      email,
      displayName,
      photoURL,
      role: isBootstrappedAdmin ? "admin" : "user",
      onboardingCompleted: false,
      totalGenerations: 0,
      totalCharacters: 0,
      loginCount: 1,
      planId: isBootstrappedAdmin ? "pro_200k" : "free",
      monthlyCharLimit: isBootstrappedAdmin ? 200000 : 10000,
      monthlyCharsUsed: 0,
      usageMonth: currentMonth,
      requestedPlanId: "none",
    };

    try {
      await setDoc(userRef, {
        ...newProfile,
        createdAt: serverTimestamp(),
        lastLoginAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, userPath);
    }

    profile = newProfile;
    shouldShowOnboarding = true;
  } else {
    const existing = snap.data() as UserProfileDoc;
    const isNewMonth = existing.usageMonth !== currentMonth;
    const updatePayload: Record<string, unknown> = {
      displayName,
      photoURL,
      loginCount: increment(1),
      lastLoginAt: serverTimestamp(),
    };
    if (isNewMonth) {
      updatePayload.usageMonth = currentMonth;
      updatePayload.monthlyCharsUsed = 0;
    }

    try {
      await updateDoc(userRef, updatePayload);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, userPath);
    }

    profile = {
      ...existing,
      displayName,
      photoURL,
      role: isBootstrappedAdmin ? "admin" : existing.role,
      loginCount: (existing.loginCount || 0) + 1,
      planId: existing.planId || (isBootstrappedAdmin ? "pro_200k" : "free"),
      monthlyCharLimit:
        existing.monthlyCharLimit || (isBootstrappedAdmin ? 200000 : 10000),
      monthlyCharsUsed: isNewMonth ? 0 : existing.monthlyCharsUsed || 0,
      usageMonth: currentMonth,
      requestedPlanId: existing.requestedPlanId || "none",
    };
    shouldShowOnboarding = !existing.onboardingCompleted;
  }

  // Record login event in activityLogs
  await logActivityEvent({
    user,
    actionType: "login",
    charCount: 0,
    voiceName: "",
    modelUsed: "google-auth",
    status: "success",
  });

  return { profile, shouldShowOnboarding };
}

export async function markOnboardingCompleted(uid: string): Promise<void> {
  const userPath = `users/${uid}`;
  try {
    await updateDoc(doc(db, "users", uid), {
      onboardingCompleted: true,
      lastLoginAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, userPath);
  }
}

export async function requestPlanUpgrade(
  uid: string,
  requestedPlanId: "starter_100k" | "pro_200k"
): Promise<void> {
  const userPath = `users/${uid}`;
  try {
    await updateDoc(doc(db, "users", uid), {
      requestedPlanId,
      lastLoginAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, userPath);
  }
}

export function subscribeToUserProfile(
  uid: string,
  onProfile: (profile: UserProfileDoc) => void,
  onError?: (error: Error) => void
): () => void {
  const userPath = `users/${uid}`;
  return onSnapshot(
    doc(db, "users", uid),
    (snap) => {
      if (snap.exists()) {
        onProfile(snap.data() as UserProfileDoc);
      }
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, userPath);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );
}

export async function markInboxRead(uid: string): Promise<void> {
  const userPath = `users/${uid}`;
  try {
    await updateDoc(doc(db, "users", uid), {
      inboxUnread: false,
      lastLoginAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, userPath);
  }
}

export interface AdminPlanUpdateOptions {
  resetUsage?: boolean;
  durationDays?: number;
  paymentMethod?: string;
  customNote?: string;
  revokeReason?: string;
}

export async function setAdminUserPlan(
  targetUser: UserProfileDoc,
  planId: SubscriptionPlanId,
  options: AdminPlanUpdateOptions = {}
): Promise<{
  inboxTitle?: string;
  inboxBody?: string;
  planDurationDays: number;
  planExpiresAt: number;
  paymentMethod: string;
}> {
  const userPath = `users/${targetUser.uid}`;
  const planMeta =
    SUBSCRIPTION_PLANS.find((p) => p.id === planId) || SUBSCRIPTION_PLANS[0];
  const currentMonth = getCurrentUsageMonth();
  const resetUsage = Boolean(options.resetUsage);
  const safeDuration = Math.max(1, Math.min(365, Math.round(options.durationDays || 30)));
  const safePaymentMethod = (options.paymentMethod || "EVC Plus")
    .trim()
    .slice(0, 60);

  const payload: Record<string, unknown> = {
    planId: planMeta.id,
    monthlyCharLimit: planMeta.monthlyCharLimit,
    requestedPlanId: "none",
    usageMonth: currentMonth,
    lastLoginAt: serverTimestamp(),
  };
  if (resetUsage) {
    payload.monthlyCharsUsed = 0;
  }

  let inboxTitle: string | undefined;
  let inboxBody: string | undefined;
  let planDurationDays = 0;
  let planExpiresAt = 0;

  if (planMeta.id === "starter_100k" || planMeta.id === "pro_200k") {
    planDurationDays = safeDuration;
    planExpiresAt = Date.now() + safeDuration * 24 * 60 * 60 * 1000;
    const expiryLabel = new Date(planExpiresAt).toLocaleDateString("so-SO", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
    const noteText = options.customNote?.trim()
      ? ` ${options.customNote.trim().slice(0, 200)}`
      : "";

    inboxTitle =
      planMeta.id === "pro_200k"
        ? `Hambalyo! Qorshaha $0.50 (200k) · ${safeDuration} Maalmood Waa Lagaa Furay`
        : `Hambalyo! Qorshaha $0.25 (100k) · ${safeDuration} Maalmood Waa Lagaa Furay`;
    inboxBody = `Qaybtaada lacagta (${planMeta.name} · ${planMeta.charLimitLabel}) hadda si rasmi ah ayay kuugu furan tahay kadib markii lacagtaada la xaqiijiyay (${safePaymentMethod}). Waxay kuu furnaan doontaa muddo ${safeDuration} maalmood ah (ilaa ${expiryLabel}).${noteText} Fadlan si taxaddar leh u isticmaal xarfahaaga si aysan kaaga dhammaan waqtigooda ka hor.`;

    payload.planDurationDays = planDurationDays;
    payload.planExpiresAt = planExpiresAt;
    payload.paymentMethod = safePaymentMethod;
    payload.inboxTitle = inboxTitle;
    payload.inboxBody = inboxBody;
    payload.inboxUnread = true;
    payload.inboxPlanId = planMeta.id;
    payload.inboxSentAt = serverTimestamp();
  } else {
    payload.planDurationDays = 0;
    payload.planExpiresAt = 0;
    payload.paymentMethod = "";

    const wasPaid =
      targetUser.planId === "starter_100k" || targetUser.planId === "pro_200k";
    if (wasPaid) {
      const reasonNote = options.revokeReason?.trim()
        ? ` Sababta: ${options.revokeReason.trim().slice(0, 220)}.`
        : "";
      inboxTitle = "Ogeysiis: Qaybtaadii Lacagta Waa La Soo Celiyay";
      inboxBody = `Maamulka Nolan ayaa ka soo celiyay qorshaha lacagta akoonkaaga.${reasonNote} Akoonkaagu hadda wuxuu ku soo noqday xadka bilaashka ah (10,000 xaraf bishii). Haddii aad u baahan tahay faahfaahin, la xiriir maamulka WhatsApp-ka.`;
      payload.inboxTitle = inboxTitle;
      payload.inboxBody = inboxBody;
      payload.inboxUnread = true;
      payload.inboxPlanId = "free";
      payload.inboxSentAt = serverTimestamp();
    } else {
      payload.inboxUnread = false;
    }
  }

  try {
    await updateDoc(doc(db, "users", targetUser.uid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, userPath);
  }

  return {
    inboxTitle,
    inboxBody,
    planDurationDays,
    planExpiresAt,
    paymentMethod: planMeta.id === "free" ? "" : safePaymentMethod,
  };
}

export async function logActivityEvent(params: {
  user: User;
  actionType: ActivityActionType;
  charCount: number;
  voiceName: string;
  modelUsed: string;
  status: "success" | "error";
  currentProfileUsageMonth?: string;
}): Promise<void> {
  const logId = makeSafeId("log");
  const logPath = `activityLogs/${logId}`;
  const userName = (
    params.user.displayName?.trim() ||
    params.user.email?.split("@")[0]?.trim() ||
    "Isticmaale"
  ).slice(0, 120);

  const clampedChars = Math.max(0, Math.min(10000, Math.round(params.charCount)));
  const currentMonth = getCurrentUsageMonth();

  try {
    await setDoc(doc(db, "activityLogs", logId), {
      userId: params.user.uid,
      userName,
      actionType: params.actionType,
      charCount: clampedChars,
      voiceName: params.voiceName.slice(0, 64),
      modelUsed: params.modelUsed.slice(0, 64),
      status: params.status,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, logPath);
  }

  if (
    params.status === "success" &&
    (params.actionType === "tts_single" ||
      params.actionType === "tts_dialogue" ||
      params.actionType === "video_dub")
  ) {
    const userPath = `users/${params.user.uid}`;
    const userRef = doc(db, "users", params.user.uid);
    let resetForNewMonth = Boolean(
      params.currentProfileUsageMonth &&
        params.currentProfileUsageMonth !== currentMonth
    );
    if (resetForNewMonth) {
      try {
        const latestSnap = await getDoc(userRef);
        if (latestSnap.exists()) {
          const latestData = latestSnap.data() as Partial<UserProfileDoc>;
          resetForNewMonth = latestData.usageMonth !== currentMonth;
        }
      } catch {
        resetForNewMonth = false;
      }
    }
    try {
      await updateDoc(userRef, {
        totalGenerations: increment(1),
        totalCharacters: increment(clampedChars),
        usageMonth: currentMonth,
        monthlyCharsUsed: resetForNewMonth ? clampedChars : increment(clampedChars),
        lastLoginAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, userPath);
    }
  }
}

export async function saveClipToFirestore(
  uid: string,
  clip: GeneratedClip
): Promise<void> {
  const safeClipId =
    clip.id.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 128) || makeSafeId("clip");
  const clipPath = `clips/${safeClipId}`;

  try {
    await setDoc(doc(db, "clips", safeClipId), {
      id: safeClipId,
      userId: uid,
      mode: clip.mode,
      title: (clip.title.trim() || "Cod Soomaali ah").slice(0, 160),
      textPreview: (clip.textPreview.trim() || "Qoraal").slice(0, 240),
      fullText: (clip.fullText.trim() || "Qoraal Soomaali ah").slice(0, 10000),
      voiceName: clip.voiceName,
      styleLabel: (clip.styleLabel.trim() || "Turjumaan").slice(0, 120),
      stylePrompt: (clip.stylePrompt.trim() || "Somali interpreter").slice(0, 1000),
      quality: clip.quality,
      modelUsed: (clip.modelUsed.trim() || "gemini-3.8-flash-tts").slice(0, 64),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, clipPath);
  }
}

export async function loadUserClipsFromFirestore(
  uid: string
): Promise<GeneratedClip[]> {
  const clipsPath = "clips";
  try {
    const q = query(
      collection(db, clipsPath),
      where("userId", "==", uid),
      limit(50)
    );
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => {
      const data = d.data() as {
        id: string;
        mode: "single" | "dialogue";
        title: string;
        textPreview: string;
        fullText: string;
        voiceName: PrebuiltVoiceName;
        styleLabel: string;
        stylePrompt: string;
        quality: SynthesisQuality;
        modelUsed: string;
        createdAt?: Timestamp;
      };
      return {
        id: data.id,
        mode: data.mode,
        title: data.title,
        textPreview: data.textPreview,
        fullText: data.fullText,
        voiceName: data.voiceName,
        styleLabel: data.styleLabel,
        stylePrompt: data.stylePrompt,
        quality: data.quality,
        modelUsed: data.modelUsed,
        createdAt: data.createdAt
          ? data.createdAt.toDate().toISOString()
          : new Date().toISOString(),
      };
    });
    return items.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, clipsPath);
  }
}

export async function deleteClipFromFirestore(clipId: string): Promise<void> {
  const safeId = clipId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 128);
  const clipPath = `clips/${safeId}`;
  try {
    await deleteDoc(doc(db, "clips", safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, clipPath);
  }
}

export async function fetchAdminDashboardData(): Promise<{
  users: UserProfileDoc[];
  logs: ActivityLogDoc[];
}> {
  let users: UserProfileDoc[] = [];
  let logs: ActivityLogDoc[] = [];

  try {
    const usersSnap = await getDocs(
      query(collection(db, "users"), orderBy("lastLoginAt", "desc"), limit(100))
    );
    users = usersSnap.docs.map((d) => d.data() as UserProfileDoc);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, "users");
  }

  try {
    const logsSnap = await getDocs(
      query(
        collection(db, "activityLogs"),
        orderBy("createdAt", "desc"),
        limit(100)
      )
    );
    logs = logsSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<ActivityLogDoc, "id">),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, "activityLogs");
  }

  return { users, logs };
}

export async function setAdminUserRole(
  targetUser: UserProfileDoc,
  newRole: UserRole
): Promise<void> {
  const userPath = `users/${targetUser.uid}`;
  const adminPath = `admins/${targetUser.uid}`;

  try {
    await updateDoc(doc(db, "users", targetUser.uid), {
      role: newRole,
      lastLoginAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, userPath);
  }

  try {
    if (newRole === "admin") {
      await setDoc(doc(db, "admins", targetUser.uid), {
        uid: targetUser.uid,
        email: targetUser.email,
        createdAt: serverTimestamp(),
      });
    } else {
      await deleteDoc(doc(db, "admins", targetUser.uid));
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, adminPath);
  }
}
