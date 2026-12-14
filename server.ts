import "dotenv/config";
import { execFile } from "child_process";
import express from "express";
import type { Request, Response } from "express";
import fs from "fs";
import os from "os";
import path from "path";
import { promisify } from "util";
import {
  GoogleGenAI,
  Modality,
  ThinkingLevel,
  Type,
  type LiveServerMessage,
} from "@google/genai";

const execFileAsync = promisify(execFile);
const PORT = Number(process.env.PORT) || 3000;
const MAX_CHARS = 10000;
const SINGLE_CHUNK_CHARS = 3500;
const ALLOWED_VOICES = new Set(["Kore", "Charon", "Zephyr", "Puck", "Fenrir"]);
const SOMALI_PHONETIC_BASELINE =
  "Speak strictly as a native Somali speaker with an authentic Horn of Africa Somali accent, natural Somali intonation, crisp pharyngeal 'c' and 'x', uvular 'q', retroflex 'dh', clear geminated consonants, and accurate Somali short vs. long vowel lengths (aa, ee, ii, oo, uu). Never use an English or foreign accent; deliver every word with professional native Somali broadcast clarity.";

class AsyncTaskQueue {
  private activeCount = 0;
  private readonly waiting: Array<() => void> = [];
  private lastStartedAt = 0;

  constructor(
    private readonly maxConcurrent: number,
    private readonly minIntervalMs: number,
    private readonly maxQueued: number
  ) {}

  getStats() {
    return {
      active: this.activeCount,
      waiting: this.waiting.length,
    };
  }

  async run<T>(task: () => Promise<T>): Promise<T> {
    if (this.waiting.length >= this.maxQueued) {
      throw new Error(
        "QUEUE_FULL: Server-ku hadda shaqooyin badan ayuu hayaa. Fadlan waxyar sug oo isku day mar kale."
      );
    }

    if (this.activeCount >= this.maxConcurrent) {
      await new Promise<void>((resolve) => {
        this.waiting.push(resolve);
      });
    }

    this.activeCount += 1;
    try {
      const elapsed = Date.now() - this.lastStartedAt;
      if (elapsed < this.minIntervalMs) {
        await new Promise((r) => setTimeout(r, this.minIntervalMs - elapsed));
      }
      this.lastStartedAt = Date.now();
      return await task();
    } finally {
      this.activeCount -= 1;
      const next = this.waiting.shift();
      if (next) {
        next();
      }
    }
  }
}

const geminiQueue = new AsyncTaskQueue(1, 350, 35);
const videoQueue = new AsyncTaskQueue(2, 200, 20);

const dailyExhaustedModels = new Map<string, number>();

function isDailyQuotaError(err: unknown): boolean {
  const lower = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    lower.includes("generaterequestsperday") ||
    lower.includes("per day limit") ||
    lower.includes("perdayperproject")
  );
}

function isModelDailyExhausted(modelName: string): boolean {
  const until = dailyExhaustedModels.get(modelName);
  if (!until) return false;
  if (Date.now() > until) {
    dailyExhaustedModels.delete(modelName);
    return false;
  }
  return true;
}

function markModelDailyExhausted(modelName: string) {
  dailyExhaustedModels.set(modelName, Date.now() + 5 * 60 * 1000);
}

function isRateLimitError(err: unknown): boolean {
  const lower = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    lower.includes("resource_exhausted") ||
    lower.includes("429") ||
    lower.includes("too many requests") ||
    lower.includes("rate limit")
  );
}

function isTransientUpstreamError(err: unknown): boolean {
  const lower = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    isRateLimitError(err) ||
    lower.includes("503") ||
    lower.includes("unavailable") ||
    lower.includes("deadline_exceeded") ||
    lower.includes("request_timeout")
  );
}

async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  label: string
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`REQUEST_TIMEOUT: ${label} exceeded ${timeoutMs}ms`));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function callWithRateLimitRetry<T>(
  fn: () => Promise<T>,
  maxRetries = 2
): Promise<T> {
  const delays = [1200, 2600, 4500];
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (
        attempt === maxRetries ||
        isDailyQuotaError(err) ||
        !isTransientUpstreamError(err)
      ) {
        throw err;
      }
      const baseDelay = delays[Math.min(attempt, delays.length - 1)];
      const jitter = Math.floor(Math.random() * 300);
      await new Promise((r) => setTimeout(r, baseDelay + jitter));
    }
  }
  throw lastError;
}

function getApiKey(): string {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) {
    throw new Error("GEMINI_API_KEY lama helin. Fadlan ku hubi Settings > Secrets.");
  }
  return key;
}

let cachedAi: GoogleGenAI | null = null;
let cachedTtsAi: GoogleGenAI | null = null;
let cachedKey: string | null = null;

function getClients(): { ai: GoogleGenAI; ttsAi: GoogleGenAI } {
  const key = getApiKey();
  if (!cachedAi || !cachedTtsAi || cachedKey !== key) {
    cachedKey = key;
    cachedAi = new GoogleGenAI({
      apiKey: key,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
    // speechMetadata and speechConfig require v1beta (SDK 3.0+ defaults to v1).
    cachedTtsAi = new GoogleGenAI({
      apiKey: key,
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return { ai: cachedAi, ttsAi: cachedTtsAi };
}

interface DialogueLineInput {
  speaker: string;
  text: string;
}

interface DialogueSpeakerInput {
  name: string;
  voiceName: string;
  style?: string;
}

interface TtsRequestBody {
  mode?: "single" | "dialogue";
  text?: string;
  voiceName?: string;
  style?: string;
  quality?: "expressive" | "fast";
  speakers?: DialogueSpeakerInput[];
  speakerA?: { name: string; voiceName: string; style: string };
  speakerB?: { name: string; voiceName: string; style: string };
  dialogueLines?: DialogueLineInput[];
}

interface PrepareTextBody {
  text?: string;
  action?: "translate_to_somali" | "polish_somali" | "format_dialogue";
  speakerNames?: string[];
}

function formatApiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();

  if (lower.includes("gemini_api_key")) {
    return {
      status: 500,
      message: "Furaha adeegga (GEMINI_API_KEY) ma diyaarsana. Fadlan ka hubi Settings > Secrets.",
    };
  }
  if (lower.includes("api_key_invalid") || lower.includes("permission_denied") || lower.includes("403")) {
    return {
      status: 403,
      message: "Ogolaanshaha furaha API waa la diiday. Fadlan ka hubi furaha Settings > Secrets.",
    };
  }
  if (lower.includes("queue_full")) {
    return {
      status: 503,
      message: "Server-ku hadda saf buu hayaa si uusan u buuxsamin. Fadlan ilbiriqsiyo sug oo isku day mar kale.",
    };
  }
  if (isDailyQuotaError(err)) {
    return {
      status: 429,
      message:
        "Xadka maalinlaha ah ee bilaashka ah (Free Tier) ee furaha API wuu buuxsamay. Fadlan furaha billing-ka ku dar Settings > Secrets ama sug dib u furista maalinlaha ah.",
    };
  }
  if (lower.includes("resource_exhausted") || lower.includes("429")) {
    return {
      status: 429,
      message:
        "Adeegga codka hadda wuu mashquulsan yahay. Fadlan sug 10 ilbiriqsi kadibna mar kale isku day.",
    };
  }
  if (lower.includes("503") || lower.includes("unavailable") || lower.includes("request_timeout")) {
    return {
      status: 503,
      message:
        "Adeegga AI hadda culeys ku meel gaar ah ayaa haysta. Fadlan guji 'Dib u Tijaabi' si uu mar kale u shaqeeyo.",
    };
  }
  if (lower.includes("invalid_argument") || lower.includes("400")) {
    return {
      status: 400,
      message: `Codsiga lama aqbalin: ${raw}`,
    };
  }
  return {
    status: 500,
    message: `Khalad ayaa ka dhacay abuurista codka: ${raw}`,
  };
}

function splitTextIntoChunks(text: string, maxLen: number): string[] {
  if (text.length <= maxLen) return [text];

  const chunks: string[] = [];
  let remaining = text.trim();

  while (remaining.length > maxLen) {
    const slice = remaining.slice(0, maxLen);
    let splitIdx = Math.max(
      slice.lastIndexOf("\n"),
      slice.lastIndexOf(". "),
      slice.lastIndexOf("! "),
      slice.lastIndexOf("? ")
    );
    if (splitIdx < maxLen * 0.4) {
      splitIdx = slice.lastIndexOf(" ");
    }
    if (splitIdx <= 0) {
      splitIdx = maxLen;
    } else if (slice[splitIdx] === "." || slice[splitIdx] === "!" || slice[splitIdx] === "?") {
      splitIdx += 1;
    }

    const part = remaining.slice(0, splitIdx).trim();
    if (part) chunks.push(part);
    remaining = remaining.slice(splitIdx).trim();
  }

  if (remaining) {
    chunks.push(remaining);
  }
  return chunks;
}

function extractWavPcm(wavBuffer: Buffer): {
  pcm: Buffer;
  numChannels: number;
  sampleRate: number;
  bitsPerSample: number;
} {
  const numChannels = wavBuffer.length >= 24 ? wavBuffer.readUInt16LE(22) : 1;
  const sampleRate = wavBuffer.length >= 28 ? wavBuffer.readUInt32LE(24) : 24000;
  const bitsPerSample = wavBuffer.length >= 36 ? wavBuffer.readUInt16LE(34) : 16;

  // Scan chunks after 12-byte RIFF header to locate the exact 'data' subchunk
  let offset = 12;
  while (offset + 8 <= wavBuffer.length) {
    const chunkId = wavBuffer.toString("ascii", offset, offset + 4);
    const chunkSize = wavBuffer.readUInt32LE(offset + 4);
    if (chunkId === "data") {
      const start = offset + 8;
      const end = Math.min(wavBuffer.length, start + chunkSize);
      return {
        pcm: wavBuffer.subarray(start, end),
        numChannels,
        sampleRate,
        bitsPerSample,
      };
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }

  return {
    pcm: wavBuffer.subarray(Math.min(44, wavBuffer.length)),
    numChannels,
    sampleRate,
    bitsPerSample,
  };
}

function concatenateWavBuffers(wavBuffers: Buffer[]): Buffer {
  if (wavBuffers.length === 1) return wavBuffers[0];

  const first = extractWavPcm(wavBuffers[0]);
  const pcmParts = [first.pcm, ...wavBuffers.slice(1).map((b) => extractWavPcm(b).pcm)];
  const totalPcm = Buffer.concat(pcmParts);

  const header = Buffer.alloc(44);
  const byteRate = (first.sampleRate * first.numChannels * first.bitsPerSample) / 8;
  const blockAlign = (first.numChannels * first.bitsPerSample) / 8;

  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(36 + totalPcm.length, 4);
  header.write("WAVE", 8, "ascii");
  header.write("fmt ", 12, "ascii");
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(first.numChannels, 22);
  header.writeUInt32LE(first.sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(first.bitsPerSample, 34);
  header.write("data", 36, "ascii");
  header.writeUInt32LE(totalPcm.length, 40);

  return Buffer.concat([header, totalPcm]);
}

interface DubSession {
  id: string;
  dirPath: string;
  sourceVideoPath: string;
  hasAudio: boolean;
  videoDurationSec: number;
  width: number;
  height: number;
  createdAt: number;
  expiresAt: number;
}

const dubSessions = new Map<string, DubSession>();
const DUB_SESSION_TTL_MS = 25 * 60 * 1000;
const MAX_VIDEO_UPLOAD_BYTES = 95 * 1024 * 1024;
const MAX_VIDEO_DURATION_SEC = 300;
const VALID_EMOTION_IDS = new Set([
  "neutral",
  "joyful",
  "empathetic",
  "dramatic",
  "calm",
  "urgent",
  "friendly",
  "curious",
  "reverent",
]);

const SOMALI_STYLE_PROMPTS: Record<string, string> = {
  interpreter:
    "Native Somali simultaneous interpreter speaking authentic Standard Somali with genuine Somali accent, crisp pharyngeal 'c' and 'x', distinct uvular 'q', retroflex 'dh', accurate long vowels (aa/ee/ii/oo/uu), and measured broadcast clarity.",
  news:
    "Professional native Somali broadcast news anchor (BBC Somali / VOA Somali style) delivering Somali news with authentic Horn of Africa Somali accent, confident rhythm, and crisp articulation.",
  mogadishu:
    "Native Somali speaker from Mogadishu with warm, natural southern Somali intonation, authentic colloquial rhythm, clear Somali vowel melody, and expressive professional delivery.",
  hargeisa:
    "Native Somali speaker from Hargeisa with authentic northern Somali cadence, crisp traditional articulation of 'dh', 'q', 'x', and 'c', and natural Somali broadcast poise.",
  storyteller:
    "Warm, expressive native Somali storyteller narrating Somali prose and heritage with gentle emotion, poetic cadence, and authentic Somali pronunciation.",
  educator:
    "Patient, articulate native Somali teacher explaining concepts clearly with deliberate Somali vowel lengths and natural pauses so every listener understands effortlessly.",
};

const EMOTION_PROMPT_TONES: Record<string, string> = {
  neutral: "Deliver with a calm, balanced, poised, and professional emotional tone.",
  joyful:
    "Speak with genuine joy, uplifting warmth, bright smiling energy, and encouraging enthusiasm.",
  empathetic:
    "Speak with deep empathy, tender sorrow, soft heartfelt compassion, and emotional sincerity.",
  dramatic:
    "Speak with passionate dramatic intensity, gripping excitement, dynamic vocal emphasis, and powerful conviction.",
  calm: "Speak slowly and gently with a soothing, peaceful, comforting, and relaxed tone.",
  urgent:
    "Speak with serious urgency, firm authority, weighty gravity, and breaking-news importance.",
  friendly:
    "Speak in a cheerful, warm, approachable, smiling conversational tone as if talking to a close friend.",
  curious:
    "Speak with lively curiosity, wonder, intrigued anticipation, and engaging storytelling inflection.",
  reverent:
    "Speak with solemn reverence, deep respect, thoughtful gravity, and spiritual calm.",
};

const FEMALE_VOICE_POOL = ["Kore", "Zephyr"] as const;
const MALE_VOICE_POOL = ["Charon", "Puck", "Fenrir"] as const;
const ALL_VOICE_POOL = ["Kore", "Charon", "Zephyr", "Puck", "Fenrir"] as const;

function createSessionId(): string {
  return `dub-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

async function cleanupDubSession(sessionId: string): Promise<void> {
  const existing = dubSessions.get(sessionId);
  if (!existing) return;
  dubSessions.delete(sessionId);
  await fs.promises
    .rm(existing.dirPath, { recursive: true, force: true })
    .catch(() => undefined);
}

const sessionSweeper = setInterval(() => {
  const now = Date.now();
  for (const [id, session] of dubSessions.entries()) {
    if (session.expiresAt <= now) {
      void cleanupDubSession(id);
    }
  }
}, 5 * 60 * 1000);
sessionSweeper.unref();

interface MediaProbeInfo {
  durationSec: number;
  hasVideo: boolean;
  hasAudio: boolean;
  width: number;
  height: number;
}

async function probeMediaFile(filePath: string): Promise<MediaProbeInfo> {
  const { stdout } = await execFileAsync("ffprobe", [
    "-v",
    "error",
    "-print_format",
    "json",
    "-show_format",
    "-show_streams",
    filePath,
  ]);
  const parsed = JSON.parse(stdout) as {
    format?: { duration?: string };
    streams?: Array<{
      codec_type?: string;
      width?: number;
      height?: number;
      duration?: string;
    }>;
  };
  const streams = parsed.streams || [];
  const videoStream = streams.find((s) => s.codec_type === "video");
  const audioStream = streams.find((s) => s.codec_type === "audio");
  const rawDuration =
    Number(parsed.format?.duration) ||
    Number(videoStream?.duration) ||
    Number(audioStream?.duration) ||
    0;

  return {
    durationSec: Number.isFinite(rawDuration) && rawDuration > 0 ? rawDuration : 0,
    hasVideo: Boolean(videoStream),
    hasAudio: Boolean(audioStream),
    width: Number(videoStream?.width) || 0,
    height: Number(videoStream?.height) || 0,
  };
}

function getWavDurationSeconds(wavBuffer: Buffer): number {
  const { pcm, numChannels, sampleRate, bitsPerSample } = extractWavPcm(wavBuffer);
  const bytesPerSec = Math.max(1, (sampleRate * numChannels * bitsPerSample) / 8);
  return pcm.length / bytesPerSec;
}

function buildMono24kWavFromPcm(pcm: Buffer): Buffer {
  const header = Buffer.alloc(44);
  const sampleRate = 24000;
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;

  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8, "ascii");
  header.write("fmt ", 12, "ascii");
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36, "ascii");
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

interface SpeechInterval {
  startSec: number;
  endSec: number;
}

async function detectSpeechIntervals(
  videoPath: string,
  totalDurationSec: number
): Promise<SpeechInterval[]> {
  const fallback: SpeechInterval[] = [
    { startSec: 0.05, endSec: Math.max(0.5, totalDurationSec - 0.05) },
  ];

  const runSilencePass = async (noiseDb: number): Promise<SpeechInterval[]> => {
    const { stderr } = await videoQueue.run(() =>
      execFileAsync("ffmpeg", [
        "-i",
        videoPath,
        "-af",
        `silencedetect=noise=${noiseDb}dB:d=0.16`,
        "-f",
        "null",
        "-",
      ])
    );

    const silences: Array<{ start: number; end: number }> = [];
    let currentStart: number | null = null;
    for (const line of stderr.split(/\r?\n/)) {
      const startMatch = line.match(/silence_start:\s*([0-9.]+)/);
      if (startMatch) {
        currentStart = Number(startMatch[1]);
      }
      const endMatch = line.match(/silence_end:\s*([0-9.]+)/);
      if (endMatch) {
        const endVal = Number(endMatch[1]);
        silences.push({
          start: currentStart !== null ? currentStart : Math.max(0, endVal - 0.18),
          end: endVal,
        });
        currentStart = null;
      }
    }
    if (currentStart !== null) {
      silences.push({ start: currentStart, end: totalDurationSec });
    }

    if (silences.length === 0) {
      return [];
    }

    const rawIntervals: SpeechInterval[] = [];
    let cursor = 0;
    for (const s of silences) {
      if (s.start - cursor >= 0.22) {
        rawIntervals.push({
          startSec: Number(cursor.toFixed(2)),
          endSec: Number(Math.min(totalDurationSec, s.start).toFixed(2)),
        });
      }
      cursor = Math.max(cursor, s.end);
    }
    if (totalDurationSec - cursor >= 0.22) {
      rawIntervals.push({
        startSec: Number(cursor.toFixed(2)),
        endSec: Number(totalDurationSec.toFixed(2)),
      });
    }

    if (rawIntervals.length === 0) {
      return [];
    }

    // Merge micro-pauses (< 0.35s) while preserving real mouth-close gaps
    const merged: SpeechInterval[] = [rawIntervals[0]];
    for (let i = 1; i < rawIntervals.length; i++) {
      const prev = merged[merged.length - 1];
      const curr = rawIntervals[i];
      if (curr.startSec - prev.endSec < 0.35) {
        prev.endSec = curr.endSec;
      } else {
        merged.push({ ...curr });
      }
    }

    while (merged.length > 12) {
      let bestIdx = 0;
      let smallestGap = Infinity;
      for (let i = 0; i < merged.length - 1; i++) {
        const gap = merged[i + 1].startSec - merged[i].endSec;
        if (gap < smallestGap) {
          smallestGap = gap;
          bestIdx = i;
        }
      }
      merged[bestIdx].endSec = merged[bestIdx + 1].endSec;
      merged.splice(bestIdx + 1, 1);
    }

    return merged;
  };

  try {
    let intervals = await runSilencePass(-28);
    // If background noise/music prevented silence detection on a >4s clip, try tighter -22dB threshold
    const singleSpanRatio =
      intervals.length === 1
        ? (intervals[0].endSec - intervals[0].startSec) / Math.max(1, totalDurationSec)
        : 0;
    if ((intervals.length === 0 || singleSpanRatio > 0.88) && totalDurationSec > 4) {
      const tighter = await runSilencePass(-22);
      if (tighter.length > intervals.length) {
        intervals = tighter;
      }
    }
    return intervals.length > 0 ? intervals : fallback;
  } catch {
    return fallback;
  }
}

async function trimWavSilence(
  wavBuffer: Buffer,
  workDir: string,
  tag: string
): Promise<Buffer> {
  const inPath = path.join(workDir, `trim-in-${tag}.wav`);
  const outPath = path.join(workDir, `trim-out-${tag}.wav`);
  try {
    await fs.promises.writeFile(inPath, wavBuffer);
    await execFileAsync("ffmpeg", [
      "-y",
      "-i",
      inPath,
      "-af",
      "silenceremove=start_periods=1:start_threshold=-42dB:start_silence=0.02:detection=peak,areverse,silenceremove=start_periods=1:start_threshold=-42dB:start_silence=0.03:detection=peak,areverse",
      outPath,
    ]);
    const trimmed = await fs.promises.readFile(outPath);
    if (extractWavPcm(trimmed).pcm.length > 1600) {
      return trimmed;
    }
    return wavBuffer;
  } catch {
    return wavBuffer;
  } finally {
    await fs.promises.unlink(inPath).catch(() => undefined);
    await fs.promises.unlink(outPath).catch(() => undefined);
  }
}

function buildAtempoFilterChain(tempo: number): string {
  let rem = Math.max(0.55, Math.min(2.2, tempo));
  if (Math.abs(rem - 1.0) <= 0.015) return "";
  const stages: string[] = [];
  while (rem > 1.95) {
    stages.push("atempo=1.9000");
    rem /= 1.9;
  }
  while (rem < 0.55) {
    stages.push("atempo=0.6000");
    rem /= 0.6;
  }
  if (Math.abs(rem - 1.0) > 0.01) {
    stages.push(`atempo=${rem.toFixed(4)}`);
  }
  return stages.join(",");
}

function normalizePcmLoudness(pcm: Buffer, targetRmsRatio = 0.145): Buffer {
  const totalSamples = Math.floor(pcm.length / 2);
  if (totalSamples < 480) return pcm;

  let sumSq = 0;
  let peak = 0;
  for (let i = 0; i < totalSamples; i++) {
    const sample = pcm.readInt16LE(i * 2);
    const norm = sample / 32768;
    sumSq += norm * norm;
    const absNorm = Math.abs(norm);
    if (absNorm > peak) peak = absNorm;
  }

  const rms = Math.sqrt(sumSq / totalSamples);
  if (rms < 0.008 || peak <= 0.01) return pcm;

  let gain = targetRmsRatio / rms;
  gain = Math.max(0.68, Math.min(1.85, gain));
  if (peak * gain > 0.93) {
    gain = 0.93 / peak;
  }

  if (Math.abs(gain - 1.0) < 0.04) return pcm;

  for (let i = 0; i < totalSamples; i++) {
    const val = Math.round(pcm.readInt16LE(i * 2) * gain);
    pcm.writeInt16LE(Math.max(-32767, Math.min(32767, val)), i * 2);
  }
  return pcm;
}

async function resampleSegmentTo24kPcm(
  wavBuffer: Buffer,
  tempo: number,
  pitchSemitones: number,
  workDir: string,
  tag: string
): Promise<Buffer> {
  const inPath = path.join(workDir, `rs-in-${tag}.wav`);
  const outPath = path.join(workDir, `rs-out-${tag}.pcm`);
  try {
    await fs.promises.writeFile(inPath, wavBuffer);
    const safeTempo = Math.max(0.84, Math.min(1.78, tempo));
    const safePitch = Math.max(-3, Math.min(3, pitchSemitones));
    const filters: string[] = [];

    if (Math.abs(safePitch) >= 0.25) {
      const pitchRatio = Math.pow(2, safePitch / 12);
      const shiftedRate = Math.round(24000 * pitchRatio);
      filters.push(`asetrate=${shiftedRate}`);
      filters.push("aresample=24000");
      const compensatedTempo = buildAtempoFilterChain(safeTempo / pitchRatio);
      if (compensatedTempo) filters.push(compensatedTempo);
    } else {
      const tempoChain = buildAtempoFilterChain(safeTempo);
      if (tempoChain) filters.push(tempoChain);
      filters.push("aresample=24000");
    }

    await execFileAsync("ffmpeg", [
      "-y",
      "-i",
      inPath,
      "-af",
      filters.join(","),
      "-ac",
      "1",
      "-ar",
      "24000",
      "-f",
      "s16le",
      "-acodec",
      "pcm_s16le",
      outPath,
    ]);

    const pcm = normalizePcmLoudness(await fs.promises.readFile(outPath));
    // Apply 12ms linear fade-in and fade-out to prevent click/pop at speaker boundaries
    const totalSamples = Math.floor(pcm.length / 2);
    const fadeSamples = Math.min(288, Math.floor(totalSamples / 4));
    for (let i = 0; i < fadeSamples; i++) {
      const gain = i / Math.max(1, fadeSamples);
      const startSample = pcm.readInt16LE(i * 2);
      pcm.writeInt16LE(Math.round(startSample * gain), i * 2);

      const endIdx = totalSamples - 1 - i;
      const endSample = pcm.readInt16LE(endIdx * 2);
      pcm.writeInt16LE(Math.round(endSample * gain), endIdx * 2);
    }
    return pcm;
  } finally {
    await fs.promises.unlink(inPath).catch(() => undefined);
    await fs.promises.unlink(outPath).catch(() => undefined);
  }
}

interface RawDubSpeaker {
  id: string;
  label?: string;
  voiceName?: string;
  emotionId?: string;
  styleId?: string;
  pitchSemitones?: number;
}

interface RawRenderSegment {
  speakerId?: string;
  startSec: number;
  endSec: number;
  somaliText: string;
}

function resolveSpeakerVoiceStyle(
  speaker: RawDubSpeaker | undefined,
  fallbackStyle: string,
  fallbackEmotionId: string
): string {
  if (!speaker) return fallbackStyle;
  const styleId = speaker.styleId && SOMALI_STYLE_PROMPTS[speaker.styleId]
    ? speaker.styleId
    : "interpreter";
  const basePrompt = SOMALI_STYLE_PROMPTS[styleId] || SOMALI_STYLE_PROMPTS.interpreter;
  const effectiveEmoId =
    speaker.emotionId && speaker.emotionId !== "auto" && EMOTION_PROMPT_TONES[speaker.emotionId]
      ? speaker.emotionId
      : fallbackEmotionId;
  const emoTone = EMOTION_PROMPT_TONES[effectiveEmoId] || EMOTION_PROMPT_TONES.neutral;
  return `${basePrompt} ${emoTone}`;
}

async function buildLipSyncedMasterWav(params: {
  segments: RawRenderSegment[];
  speakers?: RawDubSpeaker[];
  voiceName: string;
  style: string;
  fallbackEmotionId: string;
  quality: "expressive" | "fast";
  videoDurationSec: number;
  lipSyncOffsetMs: number;
  workDir: string;
  renderId: string;
}): Promise<{ wavBuffer: Buffer; modelUsed: string; masterDurationSec: number }> {
  const speakerMap = new Map<string, RawDubSpeaker>();
  if (Array.isArray(params.speakers)) {
    for (const sp of params.speakers) {
      if (sp && sp.id) {
        speakerMap.set(sp.id, sp);
      }
    }
  }

  const offsetSec = Math.max(-0.6, Math.min(0.6, params.lipSyncOffsetMs / 1000));
  const cleanSegments = params.segments
    .map((s) => ({
      speakerId: (s.speakerId || "").trim(),
      startSec: Math.max(0, Number(s.startSec) + offsetSec),
      endSec: Math.max(0.35, Number(s.endSec) + offsetSec),
      somaliText: (s.somaliText || "").trim(),
    }))
    .filter((s) => s.somaliText.length > 0)
    .sort((a, b) => a.startSec - b.startSec);

  const placedSegments: Array<{
    startSec: number;
    maxEndSec: number;
    pcm: Buffer;
  }> = [];

  let finalModelUsed =
    params.quality === "fast" ? "gemini-3.8-flash-lite-tts" : "gemini-3.8-flash-tts";
  let requiredSamples = Math.ceil(params.videoDurationSec * 24000);

  for (let i = 0; i < cleanSegments.length; i++) {
    const seg = cleanSegments[i];
    const nextSeg = cleanSegments[i + 1];
    const speaker = seg.speakerId ? speakerMap.get(seg.speakerId) : undefined;
    const segVoice =
      speaker?.voiceName && ALLOWED_VOICES.has(speaker.voiceName)
        ? speaker.voiceName
        : params.voiceName;
    const segStyle = resolveSpeakerVoiceStyle(
      speaker,
      params.style,
      params.fallbackEmotionId
    );
    const segPitch = Number(speaker?.pitchSemitones) || 0;

    const windowDur = Math.max(0.32, seg.endSec - seg.startSec);
    // Strict mouth-close target: finish slightly before speaker closes lips, never bleed into silence or past video end
    const targetMouthDur = Math.max(0.28, windowDur - 0.04);
    const mouthCloseCapSec = windowDur + 0.04;
    const nextTurnCapSec = nextSeg
      ? Math.max(0.28, nextSeg.startSec - seg.startSec - 0.03)
      : Infinity;
    const videoEndCapSec = Math.max(0.28, params.videoDurationSec - seg.startSec);
    const maxAllowedSpan = Math.max(
      0.28,
      Math.min(mouthCloseCapSec, nextTurnCapSec, videoEndCapSec)
    );

    const { wavBuffer: rawSegWav, modelUsed } = await synthesizeSingleSomaliWav({
      text: seg.somaliText,
      voiceName: segVoice,
      style: segStyle,
      quality: params.quality,
    });
    finalModelUsed = modelUsed;

    const trimmedWav = await trimWavSilence(
      rawSegWav,
      params.workDir,
      `${params.renderId}-${i}`
    );
    const rawDur = Math.max(0.2, getWavDurationSeconds(trimmedWav));

    let tempo = 1.0;
    if (rawDur > targetMouthDur) {
      tempo = Math.min(1.78, rawDur / Math.max(0.28, targetMouthDur));
    } else if (rawDur < targetMouthDur * 0.82) {
      tempo = Math.max(0.88, rawDur / targetMouthDur);
    }

    const pcm = await resampleSegmentTo24kPcm(
      trimmedWav,
      tempo,
      segPitch,
      params.workDir,
      `${params.renderId}-${i}`
    );

    // Strict mouth-close & non-overlap ceiling on EVERY segment (including the last) so AI never keeps speaking after mouth closes
    const hardLimitSamples = Math.max(
      Math.round(0.24 * 24000),
      Math.round(maxAllowedSpan * 24000)
    );
    let finalPcm = pcm;
    const rawSampleCount = Math.floor(pcm.length / 2);
    if (rawSampleCount > hardLimitSamples) {
      finalPcm = Buffer.from(pcm.subarray(0, hardLimitSamples * 2));
      const tailFadeSamples = Math.min(960, Math.floor(hardLimitSamples / 4));
      for (let f = 0; f < tailFadeSamples; f++) {
        const idx = hardLimitSamples - 1 - f;
        const gain = f / Math.max(1, tailFadeSamples);
        finalPcm.writeInt16LE(Math.round(finalPcm.readInt16LE(idx * 2) * gain), idx * 2);
      }
    }

    const segStartSample = Math.max(0, Math.round(seg.startSec * 24000));
    const segSampleCount = Math.floor(finalPcm.length / 2);
    const cappedEndSample = Math.min(
      Math.ceil(params.videoDurationSec * 24000),
      segStartSample + segSampleCount
    );
    requiredSamples = Math.max(requiredSamples, cappedEndSample);
    placedSegments.push({
      startSec: seg.startSec,
      maxEndSec: seg.startSec + segSampleCount / 24000,
      pcm: finalPcm,
    });
  }

  const masterPcm = Buffer.alloc(requiredSamples * 2);
  for (const item of placedSegments) {
    const offsetSamples = Math.max(0, Math.round(item.startSec * 24000));
    const sampleCount = Math.floor(item.pcm.length / 2);
    for (let j = 0; j < sampleCount; j++) {
      const targetIdx = offsetSamples + j;
      if (targetIdx >= requiredSamples) break;
      const existing = masterPcm.readInt16LE(targetIdx * 2);
      const incoming = item.pcm.readInt16LE(j * 2);
      const summed = Math.max(-32767, Math.min(32767, existing + incoming));
      masterPcm.writeInt16LE(summed, targetIdx * 2);
    }
  }

  return {
    wavBuffer: buildMono24kWavFromPcm(masterPcm),
    modelUsed: finalModelUsed,
    masterDurationSec: requiredSamples / 24000,
  };
}

async function synthesizeChunkViaLiveApi(params: {
  chunkText: string;
  voiceName: string;
  style: string;
}): Promise<Buffer> {
  const { ttsAi } = getClients();
  const voiceName = ALLOWED_VOICES.has(params.voiceName) ? params.voiceName : "Kore";

  return geminiQueue.run(async () => {
    const pcmChunks: Buffer[] = [];
    let settled = false;
    let resolveDone!: () => void;
    let rejectDone!: (err: unknown) => void;
    const donePromise = new Promise<void>((res, rej) => {
      resolveDone = res;
      rejectDone = rej;
    });

    const timeoutHandle = setTimeout(() => {
      if (!settled) {
        settled = true;
        rejectDone(new Error("REQUEST_TIMEOUT: gemini-4-live exceeded 28s"));
      }
    }, 28000);

    const session = await ttsAi.live.connect({
      model: "gemini-4-live",
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName },
          },
        },
        systemInstruction: `You are a verbatim Somali text-to-speech voice actor. Read aloud ONLY the exact text provided by the user, word for word, in authentic Horn of Africa Somali without adding commentary, translations, greetings, or extra words. Apply this voice style: ${params.style}`,
      },
      callbacks: {
        onmessage: (message: LiveServerMessage) => {
          for (const part of message.serverContent?.modelTurn?.parts ?? []) {
            if (part.inlineData?.data) {
              pcmChunks.push(Buffer.from(part.inlineData.data, "base64"));
            }
          }
          if (message.serverContent?.turnComplete && !settled) {
            settled = true;
            clearTimeout(timeoutHandle);
            resolveDone();
          }
        },
        onerror: (ev: unknown) => {
          if (!settled) {
            settled = true;
            clearTimeout(timeoutHandle);
            rejectDone(
              ev instanceof Error ? ev : new Error("gemini-4-live connection error")
            );
          }
        },
        onclose: () => {
          if (!settled) {
            settled = true;
            clearTimeout(timeoutHandle);
            if (pcmChunks.length > 0) {
              resolveDone();
            } else {
              rejectDone(new Error("gemini-4-live closed without audio"));
            }
          }
        },
      },
    });

    try {
      session.sendClientContent({
        turns: [{ role: "user", parts: [{ text: params.chunkText }] }],
        turnComplete: true,
      });
      await donePromise;
    } finally {
      clearTimeout(timeoutHandle);
      try {
        session.close();
      } catch {
        // Ignore close error
      }
    }

    const combinedPcm = Buffer.concat(pcmChunks);
    if (combinedPcm.length < 320) {
      throw new Error("Cod lama soo saarin (Live API). Fadlan isku day mar kale.");
    }
    return buildMono24kWavFromPcm(combinedPcm);
  });
}

async function synthesizeSingleSomaliWav(params: {
  text: string;
  voiceName: string;
  style: string;
  quality: "expressive" | "fast";
}): Promise<{ wavBuffer: Buffer; modelUsed: string }> {
  const { ttsAi } = getClients();
  const voiceName = ALLOWED_VOICES.has(params.voiceName)
    ? params.voiceName
    : "Kore";
  const rawStyle =
    params.style.trim() ||
    "Clear, articulate, high-quality professional native Somali interpreter speaking fluent Standard Somali with natural cadence and warm clarity.";
  const style = rawStyle.toLowerCase().includes("horn of africa somali accent")
    ? rawStyle
    : `${rawStyle} ${SOMALI_PHONETIC_BASELINE}`;

  const primaryTtsModel =
    params.quality === "fast" ? "gemini-3.8-flash-lite-tts" : "gemini-3.8-flash-tts";
  const alternateTtsModel =
    primaryTtsModel === "gemini-3.8-flash-tts"
      ? "gemini-3.8-flash-lite-tts"
      : "gemini-3.8-flash-tts";

  const chunks = splitTextIntoChunks(params.text, SINGLE_CHUNK_CHARS);
  const wavBuffers: Buffer[] = [];
  let modelUsed = primaryTtsModel;

  const synthesizeSingleChunk = (chunkText: string, targetModel: string) =>
    geminiQueue.run(() =>
      callWithRateLimitRetry(
        () =>
          withTimeout(
            ttsAi.models.generateContent({
              model: targetModel,
              contents: [
                {
                  role: "user",
                  parts: [
                    {
                      text: chunkText,
                      speechMetadata: {
                        style,
                      },
                    },
                  ],
                },
              ],
              config: {
                responseModalities: ["AUDIO"],
                speechConfig: {
                  voiceConfig: {
                    prebuiltVoiceConfig: { voiceName },
                  },
                },
              },
            }),
            26000,
            targetModel
          ),
        1
      )
    );

  for (const chunkText of chunks) {
    let chunkWav: Buffer | null = null;
    const candidateModels = [primaryTtsModel, alternateTtsModel].filter(
      (m) => !isModelDailyExhausted(m)
    );

    for (const candidate of candidateModels) {
      try {
        const response = await synthesizeSingleChunk(chunkText, candidate);
        const base64Part =
          response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
        if (!base64Part) {
          throw new Error("Cod lama soo saarin. Fadlan isku day mar kale.");
        }
        chunkWav = Buffer.from(base64Part, "base64");
        modelUsed = candidate;
        break;
      } catch (err) {
        if (isDailyQuotaError(err)) {
          markModelDailyExhausted(candidate);
        }
        if (!isTransientUpstreamError(err)) {
          throw err;
        }
      }
    }

    if (!chunkWav) {
      // Fallback to Gemini 4 Live Audio synthesis when TTS quota/load is exhausted
      const liveChunks = splitTextIntoChunks(chunkText, 900);
      const liveWavs: Buffer[] = [];
      for (const lc of liveChunks) {
        liveWavs.push(
          await synthesizeChunkViaLiveApi({
            chunkText: lc,
            voiceName,
            style,
          })
        );
      }
      chunkWav = liveWavs.length === 1 ? liveWavs[0] : concatenateWavBuffers(liveWavs);
      modelUsed = "gemini-4-live";
    }

    wavBuffers.push(chunkWav);
  }

  return {
    wavBuffer:
      wavBuffers.length === 1 ? wavBuffers[0] : concatenateWavBuffers(wavBuffers),
    modelUsed,
  };
}

async function normalizeUploadedVideo(
  rawBuffer: Buffer,
  fileExt: string
): Promise<{
  session: DubSession;
}> {
  const sessionId = createSessionId();
  const dirPath = path.join(os.tmpdir(), `nolan-${sessionId}`);
  await fs.promises.mkdir(dirPath, { recursive: true });

  const safeExt = /^[a-z0-9]{2,5}$/i.test(fileExt) ? fileExt : "mp4";
  const rawInputPath = path.join(dirPath, `raw-input.${safeExt}`);
  const normalizedPath = path.join(dirPath, "source.mp4");

  try {
    await fs.promises.writeFile(rawInputPath, rawBuffer);
    const rawProbe = await probeMediaFile(rawInputPath);
    if (!rawProbe.hasVideo) {
      throw new Error(
        "INVALID_VIDEO: Faylkan muuqaal sax ah ma laha. Fadlan soo geli MP4, MOV, ama WebM sax ah."
      );
    }
    if (rawProbe.durationSec > MAX_VIDEO_DURATION_SEC) {
      throw new Error(
        "VIDEO_TOO_LONG: Dhererka video-gu waa inuu ka yaraadaa 5 daqiiqo (300 ilbiriqsi)."
      );
    }

    // Normalize any container/codec/orientation/odd resolution into a reliable H.264 MP4
    const ffArgs = [
      "-y",
      "-i",
      rawInputPath,
      "-vf",
      "scale='min(1280,iw)':-2,pad=ceil(iw/2)*2:ceil(ih/2)*2",
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "23",
      "-pix_fmt",
      "yuv420p",
    ];
    if (rawProbe.hasAudio) {
      ffArgs.push("-c:a", "aac", "-b:a", "128k");
    } else {
      ffArgs.push("-an");
    }
    ffArgs.push("-movflags", "+faststart", normalizedPath);

    await videoQueue.run(() => execFileAsync("ffmpeg", ffArgs));
    await fs.promises.unlink(rawInputPath).catch(() => undefined);

    const normProbe = await probeMediaFile(normalizedPath);
    if (!normProbe.hasVideo || normProbe.durationSec <= 0) {
      throw new Error(
        "INVALID_VIDEO: Video-ga lama akhriyi karin. Fadlan tijaabi video kale."
      );
    }
    if (normProbe.durationSec > MAX_VIDEO_DURATION_SEC) {
      throw new Error(
        "VIDEO_TOO_LONG: Dhererka video-gu waa inuu ka yaraadaa 5 daqiiqo (300 ilbiriqsi)."
      );
    }

    const now = Date.now();
    const session: DubSession = {
      id: sessionId,
      dirPath,
      sourceVideoPath: normalizedPath,
      hasAudio: normProbe.hasAudio,
      videoDurationSec: normProbe.durationSec,
      width: normProbe.width,
      height: normProbe.height,
      createdAt: now,
      expiresAt: now + DUB_SESSION_TTL_MS,
    };
    dubSessions.set(sessionId, session);
    return { session };
  } catch (err) {
    await fs.promises
      .rm(dirPath, { recursive: true, force: true })
      .catch(() => undefined);
    throw err;
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "4mb" }));

  app.get("/api/health", (_req: Request, res: Response) => {
    res.json({
      ok: true,
      queues: {
        ai: geminiQueue.getStats(),
        video: videoQueue.getStats(),
      },
    });
  });

  app.post("/api/prepare-text", async (req: Request, res: Response) => {
    try {
      const body = req.body as PrepareTextBody;
      const text = (body.text || "").trim();
      const action = body.action || "polish_somali";

      if (!text) {
        res.status(400).json({ error: "Fadlan marka hore qor ama geli qoraal." });
        return;
      }
      if (text.length > MAX_CHARS) {
        res.status(400).json({ error: "Qoraalku waa inuu ka yaraadaa 10,000 xaraf." });
        return;
      }

      const { ai } = getClients();

      let systemInstruction = "";
      let userPrompt = "";

      if (action === "translate_to_somali") {
        systemInstruction =
          "You are an elite Somali simultaneous interpreter and literary translator. Translate the user's text into natural, idiomatic, eloquent Standard Somali (Af-Soomaali faseex ah). Spell out numbers and symbols into natural spoken Somali words where helpful for audio reading, preserve all meaning and tone accurately, and use clear punctuation suitable for native Somali broadcast narration. Output ONLY the Somali translation with no preamble or notes.";
        userPrompt = `Translate the following text into natural, high-quality Standard Somali ready to be spoken aloud by a native Somali broadcaster:\n\n${text}`;
      } else if (action === "format_dialogue") {
        const names =
          Array.isArray(body.speakerNames) && body.speakerNames.length >= 2
            ? body.speakerNames.map((n) => n.trim()).filter(Boolean).slice(0, 5)
            : ["Xaliimo", "Cabdi"];
        const quotedNames = names.map((n) => `'${n}'`).join(", ");
        const prefixRules = names.map((n) => `'${n}:'`).join(" or ");
        systemInstruction = `You are a Somali broadcast producer. Convert the user's Somali text or topic into a natural, engaging ${names.length}-speaker Somali conversation between hosts named ${quotedNames}. Each line must start strictly with ${prefixRules}. Use authentic everyday Somali phrasing, proper double vowels, and clear punctuation. Keep it concise (${Math.max(4, names.length * 2)} to ${Math.max(8, names.length * 3)} turns). Output ONLY the dialogue lines.`;
        userPrompt = `Create a clear, natural Somali multi-speaker dialogue (${names.length} speakers) based on this:\n\n${text}`;
      } else {
        systemInstruction =
          "You are an expert Somali language editor and broadcast script coach. Proofread and refine the user's Somali text for native Somali voice narration: fix Somali orthography (proper double vowels aa/ee/ii/oo/uu, digraphs dh/kh/sh), expand shorthand/symbols into spoken Somali where appropriate, and add natural punctuation (commas and periods for smooth Somali breathing pauses) while preserving the exact meaning and voice. Output ONLY the refined Somali text with no preamble or commentary.";
        userPrompt = `Refine this Somali text so a native Somali narrator reads it naturally and professionally:\n\n${text}`;
      }

      const callPrepare = async (targetModel: string, level: ThinkingLevel) =>
        geminiQueue.run(() =>
          callWithRateLimitRetry(
            () =>
              withTimeout(
                ai.models.generateContent({
                  model: targetModel,
                  contents: userPrompt,
                  config: {
                    systemInstruction,
                    thinkingConfig: { thinkingLevel: level },
                  },
                }),
                32000,
                targetModel
              ),
            1
          )
        );

      let response;
      try {
        response = await callPrepare("gemini-4-hydrogen", ThinkingLevel.LOW);
      } catch (err) {
        if (isTransientUpstreamError(err)) {
          response = await geminiQueue.run(() =>
            callWithRateLimitRetry(
              () =>
                withTimeout(
                  ai.models.generateContent({
                    model: "gemini-3.5-flash-lite",
                    contents: userPrompt,
                    config: {
                      systemInstruction,
                      thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
                    },
                  }),
                  32000,
                  "gemini-3.5-flash-lite"
                ),
              2
            )
          );
        } else {
          throw err;
        }
      }

      const resultText = (response.text || "").trim();
      if (!resultText) {
        res.status(502).json({ error: "Natiijo qoraal ah lagama helin adeegga." });
        return;
      }

      res.json({ text: resultText });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post("/api/tts", async (req: Request, res: Response) => {
    try {
      const body = req.body as TtsRequestBody;
      const mode = body.mode === "dialogue" ? "dialogue" : "single";
      const { ttsAi } = getClients();

      if (mode === "dialogue") {
        const rawLines = Array.isArray(body.dialogueLines) ? body.dialogueLines : [];
        const validLines = rawLines
          .map((line) => ({
            speaker: (line.speaker || "").trim(),
            text: (line.text || "").trim(),
          }))
          .filter((line) => line.text.length > 0);

        if (validLines.length === 0) {
          res.status(400).json({ error: "Fadlan geli ugu yaraan hal sadar oo wada-hadal ah." });
          return;
        }

        const totalChars = validLines.reduce((acc, l) => acc + l.text.length, 0);
        if (totalChars > MAX_CHARS) {
          res.status(400).json({ error: "Wada-hadalku waa inuu ka yaraadaa 10,000 xaraf." });
          return;
        }

        // Normalize speaker roster (supports 2 to 5 distinct speakers)
        const rosterInput: DialogueSpeakerInput[] =
          Array.isArray(body.speakers) && body.speakers.length >= 2
            ? body.speakers.slice(0, 5)
            : [
                {
                  name: (body.speakerA?.name || "Xaliimo").trim() || "Xaliimo",
                  voiceName: body.speakerA?.voiceName || "Kore",
                  style: body.speakerA?.style,
                },
                {
                  name: (body.speakerB?.name || "Cabdi").trim() || "Cabdi",
                  voiceName: body.speakerB?.voiceName || "Charon",
                  style: body.speakerB?.style,
                },
              ];

        const normalizedRoster = rosterInput.map((sp, idx) => ({
          name: (sp.name || `Qofka ${idx + 1}aad`).trim(),
          voiceName: ALLOWED_VOICES.has(sp.voiceName)
            ? sp.voiceName
            : ALL_VOICE_POOL[idx % ALL_VOICE_POOL.length],
          style: `${
            (sp.style || "").trim() ||
            "Warm, articulate native Somali speaker with authentic Somali cadence"
          }. ${SOMALI_PHONETIC_BASELINE}`,
        }));

        const synthesizeTurnByTurnDialogue = async () => {
          const turnGroups: Array<{
            speaker: (typeof normalizedRoster)[number];
            text: string;
          }> = [];
          for (const line of validLines) {
            const matchedSpeaker =
              normalizedRoster.find(
                (s) => s.name.toLowerCase() === line.speaker.toLowerCase()
              ) || normalizedRoster[0];
            const prev = turnGroups[turnGroups.length - 1];
            if (prev && prev.speaker.name === matchedSpeaker.name) {
              prev.text = `${prev.text} ${line.text}`;
            } else {
              turnGroups.push({ speaker: matchedSpeaker, text: line.text });
            }
          }

          const workDir = path.join(
            os.tmpdir(),
            `nolan-dlg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
          );
          await fs.promises.mkdir(workDir, { recursive: true });
          try {
            const pcmPieces: Buffer[] = [];
            const pauseBuffer = Buffer.alloc(Math.round(0.22 * 24000) * 2); // 220ms conversational gap
            let finalModelUsed = "gemini-3.8-flash-tts";

            for (let i = 0; i < turnGroups.length; i++) {
              const turn = turnGroups[i];
              const { wavBuffer, modelUsed } = await synthesizeSingleSomaliWav({
                text: turn.text,
                voiceName: turn.speaker.voiceName,
                style: turn.speaker.style,
                quality: body.quality === "fast" ? "fast" : "expressive",
              });
              finalModelUsed = modelUsed;
              const trimmed = await trimWavSilence(wavBuffer, workDir, `turn-${i}`);
              const resampled = await resampleSegmentTo24kPcm(
                trimmed,
                1.0,
                0,
                workDir,
                `turn-${i}`
              );
              pcmPieces.push(resampled);
              if (i < turnGroups.length - 1) {
                pcmPieces.push(pauseBuffer);
              }
            }

            const combinedWav = buildMono24kWavFromPcm(Buffer.concat(pcmPieces));
            return {
              audioBase64: combinedWav.toString("base64"),
              mimeType: "audio/wav" as const,
              modelUsed: finalModelUsed,
            };
          } finally {
            await fs.promises
              .rm(workDir, { recursive: true, force: true })
              .catch(() => undefined);
          }
        };

        // Exactly 2 speakers -> try native Gemini dual-speaker screenplay first, then fall back cleanly
        if (normalizedRoster.length === 2) {
          const [spA, spB] = normalizedRoster;
          const parts = validLines.map((line) => {
            const isA = line.speaker.toLowerCase() === spA.name.toLowerCase();
            const chosen = isA ? spA : spB;
            return {
              text: line.text,
              speechMetadata: {
                speaker: chosen.name,
                style: chosen.style,
              },
            };
          });

          const generateDialogueWithModel = (targetModel: string) =>
            geminiQueue.run(() =>
              callWithRateLimitRetry(
                () =>
                  withTimeout(
                    ttsAi.models.generateContent({
                      model: targetModel,
                      contents: [{ role: "user", parts }],
                      config: {
                        responseModalities: ["AUDIO"],
                        speechConfig: {
                          multiSpeakerVoiceConfig: {
                            speakerVoiceConfigs: [
                              {
                                speaker: spA.name,
                                voiceConfig: {
                                  prebuiltVoiceConfig: { voiceName: spA.voiceName },
                                },
                              },
                              {
                                speaker: spB.name,
                                voiceConfig: {
                                  prebuiltVoiceConfig: { voiceName: spB.voiceName },
                                },
                              },
                            ],
                          },
                        },
                      },
                    }),
                    28000,
                    targetModel
                  ),
                1
              )
            );

          let base64Audio: string | undefined;
          let actualModelUsed = "gemini-3.8-flash-tts";
          const dualCandidates = [
            "gemini-3.8-flash-tts",
            "gemini-3.8-flash-lite-tts",
          ].filter((m) => !isModelDailyExhausted(m));

          for (const candidate of dualCandidates) {
            try {
              const response = await generateDialogueWithModel(candidate);
              const rawB64 =
                response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
              if (rawB64) {
                base64Audio = rawB64;
                actualModelUsed = candidate;
                break;
              }
            } catch (err) {
              if (isDailyQuotaError(err)) {
                markModelDailyExhausted(candidate);
              }
              if (!isTransientUpstreamError(err)) {
                throw err;
              }
            }
          }

          if (base64Audio) {
            res.json({
              audioBase64: base64Audio,
              mimeType: "audio/wav",
              modelUsed: actualModelUsed,
            });
            return;
          }

          const stitchedFallback = await synthesizeTurnByTurnDialogue();
          res.json(stitchedFallback);
          return;
        }

        // 3 to 5 speakers -> group consecutive speaker turns & stitch cleanly at 24kHz PCM
        const stitchedMulti = await synthesizeTurnByTurnDialogue();
        res.json(stitchedMulti);
        return;
      }

      // Single-speaker mode
      const text = (body.text || "").trim();
      if (!text) {
        res.status(400).json({ error: "Fadlan qor qoraal Soomaali ah si cod loogu beddelo." });
        return;
      }
      if (text.length > MAX_CHARS) {
        res.status(400).json({ error: "Qoraalku waa inuu ka yaraadaa 10,000 xaraf." });
        return;
      }

      const { wavBuffer, modelUsed } = await synthesizeSingleSomaliWav({
        text,
        voiceName: body.voiceName || "Kore",
        style: body.style || "",
        quality: body.quality === "fast" ? "fast" : "expressive",
      });

      res.json({
        audioBase64: wavBuffer.toString("base64"),
        mimeType: "audio/wav",
        modelUsed,
      });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post(
    "/api/export-video",
    express.raw({ type: ["audio/wav", "application/octet-stream"], limit: "60mb" }),
    async (req: Request, res: Response) => {
      const audioBuffer = req.body as Buffer;
      if (!Buffer.isBuffer(audioBuffer) || audioBuffer.length < 44) {
        res.status(400).json({ error: "Cod WAV sax ah lama helin si video loogu beddelo." });
        return;
      }

      const uniqueId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const inputPath = path.join(os.tmpdir(), `codka-in-${uniqueId}.wav`);
      const outputPath = path.join(os.tmpdir(), `codka-out-${uniqueId}.mp4`);

      try {
        const mp4Buffer = await videoQueue.run(async () => {
          await fs.promises.writeFile(inputPath, audioBuffer);

          await execFileAsync("ffmpeg", [
            "-y",
            "-f",
            "lavfi",
            "-i",
            "color=c=black:s=640x360:r=1",
            "-i",
            inputPath,
            "-c:v",
            "libx264",
            "-tune",
            "stillimage",
            "-preset",
            "ultrafast",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-shortest",
            "-movflags",
            "+faststart",
            outputPath,
          ]);

          return fs.promises.readFile(outputPath);
        });

        res.setHeader("Content-Type", "video/mp4");
        res.setHeader("Content-Disposition", 'attachment; filename="codka-video.mp4"');
        res.send(mp4Buffer);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        res.status(500).json({
          error: `Video-ga lama samayn karin: ${msg}`,
        });
      } finally {
        await fs.promises.unlink(inputPath).catch(() => undefined);
        await fs.promises.unlink(outputPath).catch(() => undefined);
      }
    }
  );

  // Step 1 of Video Dubbing: Upload video, normalize reliably, extract tiny audio + keyframes, transcribe & translate to Somali
  app.post(
    "/api/video-dub/analyze",
    express.raw({
      type: ["video/*", "application/octet-stream"],
      limit: MAX_VIDEO_UPLOAD_BYTES,
    }),
    async (req: Request, res: Response) => {
      try {
        const rawBuffer = req.body as Buffer;
        if (!Buffer.isBuffer(rawBuffer) || rawBuffer.length < 256) {
          res.status(400).json({
            error: "Fadlan soo geli fayl video ah oo sax ah.",
          });
          return;
        }

        const rawName = decodeURIComponent(
          String(req.headers["x-file-name"] || "video.mp4")
        );
        const fileExt = path.extname(rawName).replace(".", "") || "mp4";
        const sourceLangHint = decodeURIComponent(
          String(req.headers["x-source-lang"] || "auto")
        ).slice(0, 48);

        const { session } = await normalizeUploadedVideo(rawBuffer, fileExt);
        const targetWordEstimate = Math.max(
          8,
          Math.min(600, Math.round(session.videoDurationSec * 2.15))
        );

        const analysisParts: Array<
          { text: string } | { inlineData: { mimeType: string; data: string } }
        > = [];

        // Extract compact 16kHz mono MP3 audio if video has an audio track
        const mp3Path = path.join(session.dirPath, "speech-extract.mp3");
        if (session.hasAudio) {
          try {
            await videoQueue.run(() =>
              execFileAsync("ffmpeg", [
                "-y",
                "-i",
                session.sourceVideoPath,
                "-vn",
                "-ac",
                "1",
                "-ar",
                "16000",
                "-b:a",
                "48k",
                mp3Path,
              ])
            );
            const mp3Stat = await fs.promises.stat(mp3Path).catch(() => null);
            if (mp3Stat && mp3Stat.size > 256 && mp3Stat.size < 12 * 1024 * 1024) {
              const mp3Buf = await fs.promises.readFile(mp3Path);
              analysisParts.push({
                inlineData: {
                  mimeType: "audio/mp3",
                  data: mp3Buf.toString("base64"),
                },
              });
            }
          } catch {
            // Fall back to keyframes cleanly if audio stream cannot be extracted
          } finally {
            await fs.promises.unlink(mp3Path).catch(() => undefined);
          }
        }

        const detectedIntervals = session.hasAudio
          ? await detectSpeechIntervals(
              session.sourceVideoPath,
              session.videoDurationSec
            )
          : [
              {
                startSec: 0.05,
                endSec: Number(Math.max(0.6, session.videoDurationSec - 0.05).toFixed(2)),
              },
            ];

        // Extract compact JPEG keyframes right at the midpoint of speech intervals (up to 6 frames)
        // so Gemini sees the actual person speaking (man vs woman) in each window
        const sampleTimestamps: number[] = [];
        if (detectedIntervals.length > 0 && session.hasAudio) {
          const step = Math.max(1, Math.ceil(detectedIntervals.length / 6));
          for (let i = 0; i < detectedIntervals.length && sampleTimestamps.length < 6; i += step) {
            const iv = detectedIntervals[i];
            sampleTimestamps.push(
              Math.max(0.08, Math.min(session.videoDurationSec - 0.08, (iv.startSec + iv.endSec) / 2))
            );
          }
        }
        if (sampleTimestamps.length === 0) {
          const fallbackCount = analysisParts.length > 0 ? 4 : 5;
          for (let i = 0; i < fallbackCount; i++) {
            sampleTimestamps.push(
              Math.max(0.1, ((i + 0.5) / fallbackCount) * session.videoDurationSec)
            );
          }
        }

        for (let i = 0; i < sampleTimestamps.length; i++) {
          const timestampSec = sampleTimestamps[i];
          const framePath = path.join(session.dirPath, `frame-${i}.jpg`);
          try {
            await videoQueue.run(() =>
              execFileAsync("ffmpeg", [
                "-y",
                "-ss",
                timestampSec.toFixed(2),
                "-i",
                session.sourceVideoPath,
                "-frames:v",
                "1",
                "-vf",
                "scale='min(420,iw)':-2",
                "-q:v",
                "6",
                framePath,
              ])
            );
            const frameBuf = await fs.promises.readFile(framePath);
            if (frameBuf.length > 100) {
              analysisParts.push({
                inlineData: {
                  mimeType: "image/jpeg",
                  data: frameBuf.toString("base64"),
                },
              });
            }
          } catch {
            // Ignore single frame read error
          } finally {
            await fs.promises.unlink(framePath).catch(() => undefined);
          }
        }

        if (analysisParts.length === 0) {
          await cleanupDubSession(session.id);
          res.status(400).json({
            error: "Video-gan cod ama muuqaal la turjumi karo lagama helin.",
          });
          return;
        }

        const intervalPromptList = detectedIntervals
          .map((iv, idx) => {
            const winDur = Math.max(0.4, iv.endSec - iv.startSec);
            const targetWords = Math.max(2, Math.round(winDur * 1.7));
            const maxChars = Math.max(18, Math.round(winDur * 11.5));
            return `Window ${idx + 1}: ${iv.startSec.toFixed(2)}s -> ${iv.endSec.toFixed(
              2
            )}s (${winDur.toFixed(
              2
            )}s, target ~${targetWords} Somali words / <=${maxChars} chars)`;
          })
          .join("\n");

        const langInstruction =
          sourceLangHint && sourceLangHint !== "auto"
            ? `The user indicated the video's original language is likely ${sourceLangHint}.`
            : "Auto-detect the primary spoken or on-screen language.";

        analysisParts.push({
          text: [
            `This video lasts ${session.videoDurationSec.toFixed(1)} seconds. ${langInstruction}`,
            "Measured speaker speech/lip activity windows from audio:",
            intervalPromptList,
            "Instructions for tight multi-speaker lip-sync Somali dubbing:",
            "1. Listen carefully to vocal pitch/timbre AND inspect the visual frames from each speech window to identify EVERY distinct person speaking (1 to 6 speakers). ALWAYS distinguish male vs female voices accurately ('male' for men/boys, 'female' for women/girls — only use 'unknown' if truly synthetic or purely non-human).",
            "2. For each speaker give a clear Somali label showing whether they are a man or woman (e.g., 'Nin 1aad (Marti-geliye)', 'Haweeney 1aad (Marti)'), exact gender ('male' | 'female' | 'unknown'), recommendedEmotion (neutral, joyful, empathetic, dramatic, calm, urgent, friendly, curious, reverent), recommendedStyle (interpreter, news, mogadishu, hargeisa, storyteller, educator), and visual notes in Somali describing who they are on screen.",
            "3. Break the dubbing into timestamped `segments` aligned to exact mouth open/close seconds. NEVER extend `endSec` past when the speaker stops speaking and closes their mouth. ALWAYS set `speakerId` on EVERY segment to match the man or woman talking at that timestamp, and split mid-window speaker turns into separate segments.",
            "4. CRITICAL LENGTH RULE: Somali words are longer than English words. Keep each segment's `somaliText` concise (~1.6 to 1.8 Somali words per second, strictly within the max character budget listed above) so the Somali voice ALWAYS finishes BEFORE or AT `endSec` when the person's mouth shuts — never keep talking during silence! Use fluent Standard Somali with proper double vowels (aa, ee, ii, oo, uu) and NO brackets or speaker labels inside `somaliText`.",
            `5. Also provide the combined full Somali script in somaliScript (~${targetWordEstimate} words total).`,
            "6. Choose the overall recommendedEmotion and write a concise 1-sentence Somali summary.",
          ].join("\n"),
        });

        const { ai } = getClients();
        const analysisSchema = {
          type: Type.OBJECT,
          properties: {
            detectedLanguage: {
              type: Type.STRING,
              description:
                "Detected spoken or visual language name in Somali (e.g. Ingiriisi, Carabi, Turki, Muuqaal Aamusan).",
            },
            originalTranscript: {
              type: Type.STRING,
              description:
                "Original spoken transcript or visual description if silent.",
            },
            somaliScript: {
              type: Type.STRING,
              description:
                "Combined fluent Somali dubbing script ready to be narrated aloud with zero brackets.",
            },
            recommendedEmotion: {
              type: Type.STRING,
              description:
                "One of: neutral, joyful, empathetic, dramatic, calm, urgent, friendly, curious, reverent.",
            },
            summary: {
              type: Type.STRING,
              description: "Brief 1-sentence Somali summary of the video.",
            },
            speakers: {
              type: Type.ARRAY,
              description:
                "Distinct speakers identified in the video (1 to 6).",
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  label: { type: Type.STRING },
                  gender: {
                    type: Type.STRING,
                    description: "One of: male, female, unknown",
                  },
                  recommendedEmotion: { type: Type.STRING },
                  recommendedStyle: { type: Type.STRING },
                  notes: { type: Type.STRING },
                },
                required: ["id", "label", "gender"],
              },
            },
            segments: {
              type: Type.ARRAY,
              description:
                "Timestamped lip-sync utterances aligned to speaker mouth movements.",
              items: {
                type: Type.OBJECT,
                properties: {
                  speakerId: { type: Type.STRING },
                  startSec: { type: Type.NUMBER },
                  endSec: { type: Type.NUMBER },
                  originalText: { type: Type.STRING },
                  somaliText: { type: Type.STRING },
                },
                required: [
                  "speakerId",
                  "startSec",
                  "endSec",
                  "originalText",
                  "somaliText",
                ],
              },
            },
          },
          required: [
            "detectedLanguage",
            "originalTranscript",
            "somaliScript",
            "recommendedEmotion",
            "summary",
            "speakers",
            "segments",
          ],
        };
        const analysisSysInst =
          "You are an expert Somali lip-sync dubbing director and speaker-diarization specialist. Identify every distinct speaker accurately and return valid JSON matching the schema with authentic Standard Somali (Af-Soomaali faseex ah) tightly matched to each speaker's mouth window.";

        const runVideoAnalysis = (targetModel: string, level: ThinkingLevel) =>
          geminiQueue.run(() =>
            callWithRateLimitRetry(
              () =>
                withTimeout(
                  ai.models.generateContent({
                    model: targetModel,
                    contents: { parts: analysisParts },
                    config: {
                      systemInstruction: analysisSysInst,
                      thinkingConfig: { thinkingLevel: level },
                      responseMimeType: "application/json",
                      responseSchema: analysisSchema,
                    },
                  }),
                  40000,
                  targetModel
                ),
              1
            )
          );

        let aiResponse;
        try {
          aiResponse = await runVideoAnalysis("gemini-4-hydrogen", ThinkingLevel.LOW);
        } catch (err) {
          if (isTransientUpstreamError(err)) {
            aiResponse = await geminiQueue.run(() =>
              callWithRateLimitRetry(
                () =>
                  withTimeout(
                    ai.models.generateContent({
                      model: "gemini-3.5-flash-lite",
                      contents: { parts: analysisParts },
                      config: {
                        systemInstruction: analysisSysInst,
                        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
                        responseMimeType: "application/json",
                        responseSchema: analysisSchema,
                      },
                    }),
                    40000,
                    "gemini-3.5-flash-lite"
                  ),
                2
              )
            );
          } else {
            throw err;
          }
        }

        let parsedJson: {
          detectedLanguage?: string;
          originalTranscript?: string;
          somaliScript?: string;
          recommendedEmotion?: string;
          summary?: string;
          speakers?: Array<{
            id?: string;
            label?: string;
            gender?: string;
            recommendedEmotion?: string;
            recommendedStyle?: string;
            notes?: string;
          }>;
          segments?: Array<{
            speakerId?: string;
            startSec?: number;
            endSec?: number;
            originalText?: string;
            somaliText?: string;
          }>;
        } = {};
        try {
          parsedJson = JSON.parse((aiResponse.text || "{}").trim());
        } catch {
          const fallbackText = (aiResponse.text || "").trim();
          parsedJson = {
            detectedLanguage: "Si toos ah",
            originalTranscript: fallbackText || "Muuqaalka waa la falanqeeyay.",
            somaliScript:
              fallbackText ||
              "Muuqaalkani wuxuu soo bandhigayaa nuxur muhiim ah oo hadda af-Soomaali laguugu turjumayo.",
            recommendedEmotion: "neutral",
            summary: "Video-ga si guul leh ayaa loo diyaariyay.",
            speakers: [],
            segments: [],
          };
        }

        const recommendedEmotion = VALID_EMOTION_IDS.has(
          parsedJson.recommendedEmotion || ""
        )
          ? parsedJson.recommendedEmotion!
          : "neutral";

        // Assign distinct, gender-matched Somali voices & subtle pitch differentiation for >3 same-gender speakers
        const usedVoiceCount = new Map<string, number>();
        const rawSpeakers = Array.isArray(parsedJson.speakers)
          ? parsedJson.speakers.slice(0, 6)
          : [];
        const finalSpeakers = (
          rawSpeakers.length > 0
            ? rawSpeakers
            : [
                {
                  id: "spk-1",
                  label: "Qofka 1aad",
                  gender: "unknown",
                  recommendedEmotion,
                  recommendedStyle: "interpreter",
                  notes: "",
                },
              ]
        ).map((sp, idx) => {
          const cleanId = (sp.id || `spk-${idx + 1}`).trim() || `spk-${idx + 1}`;
          const rawGender = (sp.gender || "unknown").toLowerCase();
          let gender: "male" | "female" | "unknown" =
            rawGender === "male" || rawGender === "female"
              ? rawGender
              : "unknown";
          if (gender === "unknown") {
            const cueText = `${sp.label || ""} ${sp.notes || ""}`.toLowerCase();
            if (/\b(haweeney|gabadh|gabar|naag|hooyo|marwo|female|woman|girl|lady|mother|sister)\b/.test(cueText)) {
              gender = "female";
            } else if (/\b(nin|wiil|aabe|odey|mudane|male|man|boy|father|brother|gentleman)\b/.test(cueText)) {
              gender = "male";
            }
          }

          const pool: readonly string[] =
            gender === "female"
              ? FEMALE_VOICE_POOL
              : gender === "male"
              ? MALE_VOICE_POOL
              : ALL_VOICE_POOL;

          // Strictly match gender pool: women only get female voices (Kore/Zephyr), men only get male voices (Charon/Puck/Fenrir)
          let chosenVoice = pool.find((v) => !usedVoiceCount.has(v));
          if (!chosenVoice) {
            if (gender === "unknown") {
              chosenVoice = ALL_VOICE_POOL.find((v) => !usedVoiceCount.has(v));
            }
            if (!chosenVoice) {
              // Pick the least-used voice strictly within this gender's pool
              chosenVoice = [...pool].sort(
                (a, b) => (usedVoiceCount.get(a) || 0) - (usedVoiceCount.get(b) || 0)
              )[0];
            }
          }

          const priorUsage = usedVoiceCount.get(chosenVoice) || 0;
          usedVoiceCount.set(chosenVoice, priorUsage + 1);

          // Differentiate speakers who share a base voice (e.g. 3rd woman or 4th man) cleanly via pitch
          const pitchSemitones =
            priorUsage === 0 ? 0 : priorUsage % 2 === 1 ? 1.5 : -1.5;

          const emoId = VALID_EMOTION_IDS.has(sp.recommendedEmotion || "")
            ? sp.recommendedEmotion!
            : recommendedEmotion;
          const styleId =
            sp.recommendedStyle && SOMALI_STYLE_PROMPTS[sp.recommendedStyle]
              ? sp.recommendedStyle
              : "interpreter";

          return {
            id: cleanId,
            label: (sp.label || `Qofka ${idx + 1}aad`).trim(),
            gender,
            voiceName: chosenVoice,
            emotionId: emoId,
            styleId,
            pitchSemitones,
            notes: (sp.notes || "").trim(),
          };
        });

        const validSpeakerIds = new Set(finalSpeakers.map((s) => s.id));
        const defaultSpeakerId = finalSpeakers[0].id;

        const sanitizedSegments = Array.isArray(parsedJson.segments)
          ? parsedJson.segments
              .map((seg, idx) => {
                const startSec = Math.max(
                  0,
                  Math.min(
                    Math.max(0, session.videoDurationSec - 0.35),
                    Number(seg.startSec) || 0
                  )
                );
                const endSec = Math.max(
                  startSec + 0.35,
                  Math.min(
                    session.videoDurationSec,
                    Number(seg.endSec) || session.videoDurationSec
                  )
                );
                const rawSpk = (seg.speakerId || "").trim();
                return {
                  id: `seg-${idx + 1}`,
                  speakerId: validSpeakerIds.has(rawSpk) ? rawSpk : defaultSpeakerId,
                  startSec: Number(startSec.toFixed(2)),
                  endSec: Number(endSec.toFixed(2)),
                  originalText: (seg.originalText || "").trim(),
                  somaliText: (seg.somaliText || "").trim(),
                };
              })
              .filter((s) => s.somaliText.length > 0)
              .sort((a, b) => a.startSec - b.startSec)
              .slice(0, 14)
          : [];

        // Enforce non-overlapping boundaries across sanitized segments
        for (let i = 1; i < sanitizedSegments.length; i++) {
          if (sanitizedSegments[i].startSec < sanitizedSegments[i - 1].endSec) {
            sanitizedSegments[i].startSec = Number(
              Math.min(
                sanitizedSegments[i].endSec - 0.25,
                sanitizedSegments[i - 1].endSec + 0.04
              ).toFixed(2)
            );
          }
        }

        const fallbackScript = (parsedJson.somaliScript || "").trim().slice(0, MAX_CHARS);
        const finalSegments =
          sanitizedSegments.length > 0
            ? sanitizedSegments
            : fallbackScript
            ? [
                {
                  id: "seg-1",
                  speakerId: defaultSpeakerId,
                  startSec: Number((detectedIntervals[0]?.startSec ?? 0.05).toFixed(2)),
                  endSec: Number(
                    (
                      detectedIntervals[detectedIntervals.length - 1]?.endSec ??
                      session.videoDurationSec
                    ).toFixed(2)
                  ),
                  originalText: (parsedJson.originalTranscript || "").trim(),
                  somaliText: fallbackScript,
                },
              ]
            : [];

        const somaliScript = (
          finalSegments.length > 0
            ? finalSegments.map((s) => s.somaliText).join(" ")
            : fallbackScript
        )
          .trim()
          .slice(0, MAX_CHARS);

        if (!somaliScript) {
          await cleanupDubSession(session.id);
          res.status(502).json({
            error: "Qoraalka dubbing-ka lama soo saari karin. Fadlan mar kale isku day.",
          });
          return;
        }

        res.json({
          sessionId: session.id,
          videoDurationSec: Number(session.videoDurationSec.toFixed(2)),
          hasAudio: session.hasAudio,
          width: session.width,
          height: session.height,
          detectedLanguage: (parsedJson.detectedLanguage || "Si toos ah").trim(),
          originalTranscript: (parsedJson.originalTranscript || "").trim(),
          somaliScript,
          recommendedEmotion,
          summary: (parsedJson.summary || "").trim(),
          speakers: finalSpeakers,
          segments: finalSegments,
        });
      } catch (err) {
        const raw = err instanceof Error ? err.message : String(err);
        if (raw.startsWith("INVALID_VIDEO:") || raw.startsWith("VIDEO_TOO_LONG:")) {
          res.status(400).json({ error: raw.replace(/^[A-Z_]+:\s*/, "") });
          return;
        }
        const formatted = formatApiError(err);
        res.status(formatted.status).json({ error: formatted.message });
      }
    }
  );

  // Silent re-attach helper if a dub session expired or server restarted before render
  app.post(
    "/api/video-dub/reattach",
    express.raw({
      type: ["video/*", "application/octet-stream"],
      limit: MAX_VIDEO_UPLOAD_BYTES,
    }),
    async (req: Request, res: Response) => {
      try {
        const rawBuffer = req.body as Buffer;
        if (!Buffer.isBuffer(rawBuffer) || rawBuffer.length < 256) {
          res.status(400).json({ error: "Fayl video ah lama helin." });
          return;
        }
        const rawName = decodeURIComponent(
          String(req.headers["x-file-name"] || "video.mp4")
        );
        const fileExt = path.extname(rawName).replace(".", "") || "mp4";
        const { session } = await normalizeUploadedVideo(rawBuffer, fileExt);
        res.json({
          sessionId: session.id,
          videoDurationSec: Number(session.videoDurationSec.toFixed(2)),
          hasAudio: session.hasAudio,
        });
      } catch (err) {
        const formatted = formatApiError(err);
        res.status(formatted.status).json({ error: formatted.message });
      }
    }
  );

  // Step 2 of Video Dubbing: Generate lip-synced or continuous Somali TTS (with per-speaker voices) & mux MP4
  app.post("/api/video-dub/render", async (req: Request, res: Response) => {
    const body = req.body as {
      sessionId?: string;
      somaliScript?: string;
      speakers?: RawDubSpeaker[];
      segments?: RawRenderSegment[];
      syncMode?: "lip_sync" | "continuous";
      lipSyncOffsetMs?: number;
      voiceName?: string;
      style?: string;
      fallbackEmotionId?: string;
      quality?: "expressive" | "fast";
      audioMix?: "replace" | "duck";
    };

    const sessionId = (body.sessionId || "").trim();
    const session = dubSessions.get(sessionId);
    if (!session || !fs.existsSync(session.sourceVideoPath)) {
      res.status(410).json({
        code: "SESSION_EXPIRED",
        error: "Xiriirkii video-ga wuu dhacay. Dib ayaa loo soo xirayaa...",
      });
      return;
    }
    session.expiresAt = Date.now() + DUB_SESSION_TTL_MS;

    const validSegments = Array.isArray(body.segments)
      ? body.segments.filter((s) => (s.somaliText || "").trim().length > 0)
      : [];
    const somaliScript = (
      body.somaliScript ||
      validSegments.map((s) => s.somaliText.trim()).join(" ")
    ).trim();

    if (!somaliScript) {
      res.status(400).json({
        error: "Fadlan geli qoraalka Soomaaliga ee lagu dub-gareynayo video-ga.",
      });
      return;
    }
    if (somaliScript.length > MAX_CHARS) {
      res.status(400).json({
        error: "Qoraalka dubbing-ku waa inuu ka yaraadaa 10,000 xaraf.",
      });
      return;
    }

    const renderId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const dubWavPath = path.join(session.dirPath, `dub-${renderId}.wav`);
    const outMp4Path = path.join(session.dirPath, `out-${renderId}.mp4`);

    try {
      const useLipSync = body.syncMode !== "continuous" && validSegments.length > 0;
      const quality = body.quality === "fast" ? "fast" : "expressive";
      const voiceName = body.voiceName || "Kore";
      const style = body.style || "";
      const fallbackEmotionId = VALID_EMOTION_IDS.has(body.fallbackEmotionId || "")
        ? body.fallbackEmotionId!
        : "neutral";

      const videoDur = Math.max(0.5, session.videoDurationSec);
      let modelUsed =
        quality === "fast" ? "gemini-3.8-flash-lite-tts" : "gemini-3.8-flash-tts";
      let dubDur = videoDur;
      let tempo = 1.0;
      let finalDur = videoDur;

      if (useLipSync) {
        const lipResult = await buildLipSyncedMasterWav({
          segments: validSegments,
          speakers: Array.isArray(body.speakers) ? body.speakers : undefined,
          voiceName,
          style,
          fallbackEmotionId,
          quality,
          videoDurationSec: videoDur,
          lipSyncOffsetMs: Number(body.lipSyncOffsetMs) || 0,
          workDir: session.dirPath,
          renderId,
        });
        await fs.promises.writeFile(dubWavPath, lipResult.wavBuffer);
        modelUsed = lipResult.modelUsed;
        dubDur = lipResult.masterDurationSec;
        finalDur = videoDur; // Strictly match original video duration so the last frame never freezes while AI keeps talking
        tempo = 1.0; // Segments are already precisely time-aligned inside master WAV
      } else {
        const singleRes = await synthesizeSingleSomaliWav({
          text: somaliScript,
          voiceName,
          style,
          quality,
        });
        modelUsed = singleRes.modelUsed;
        const trimmedSingle = await trimWavSilence(
          singleRes.wavBuffer,
          session.dirPath,
          `${renderId}-single`
        );
        await fs.promises.writeFile(dubWavPath, trimmedSingle);

        dubDur = Math.max(0.2, getWavDurationSeconds(trimmedSingle));
        try {
          const dubProbe = await probeMediaFile(dubWavPath);
          if (dubProbe.durationSec > 0) {
            dubDur = dubProbe.durationSec;
          }
        } catch {
          // Keep WAV header calculation
        }

        tempo =
          dubDur > videoDur * 1.03 ? Math.min(1.28, dubDur / videoDur) : 1.0;
        const effectiveDubDur = dubDur / tempo;
        finalDur = Math.max(videoDur, effectiveDubDur);
      }

      const extraHoldSec = Math.max(0, finalDur - videoDur);
      const wantsDuck = body.audioMix === "duck" && session.hasAudio;

      const runMux = async (useDuck: boolean) => {
        const videoFilter =
          extraHoldSec > 0.08
            ? `[0:v]tpad=stop_mode=clone:stop_duration=${extraHoldSec.toFixed(
                3
              )},setpts=PTS-STARTPTS[vout]`
            : `[0:v]setpts=PTS-STARTPTS[vout]`;

        const tempoChain =
          tempo > 1.005 ? `atempo=${tempo.toFixed(4)},` : "";

        const audioFilter = useDuck
          ? `[1:a]${tempoChain}apad=whole_dur=${finalDur.toFixed(
              3
            )},volume=1.30[dub];[0:a]apad=whole_dur=${finalDur.toFixed(
              3
            )},volume=0.14[orig];[orig][dub]amix=inputs=2:duration=first:dropout_transition=2:normalize=0,atrim=0:${finalDur.toFixed(
              3
            )}[aout]`
          : `[1:a]${tempoChain}apad=whole_dur=${finalDur.toFixed(
              3
            )},volume=1.10,atrim=0:${finalDur.toFixed(3)}[aout]`;

        const filterComplex = `${videoFilter};${audioFilter}`;

        await videoQueue.run(() =>
          execFileAsync("ffmpeg", [
            "-y",
            "-i",
            session.sourceVideoPath,
            "-i",
            dubWavPath,
            "-filter_complex",
            filterComplex,
            "-map",
            "[vout]",
            "-map",
            "[aout]",
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-crf",
            "23",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-t",
            finalDur.toFixed(3),
            "-movflags",
            "+faststart",
            outMp4Path,
          ])
        );
      };

      try {
        await runMux(wantsDuck);
      } catch (muxErr) {
        if (wantsDuck) {
          // Automatic fallback to pure Somali voice track if original stream failed to mix
          await runMux(false);
        } else {
          throw muxErr;
        }
      }

      const finalMp4 = await fs.promises.readFile(outMp4Path);
      res.setHeader("Content-Type", "video/mp4");
      res.setHeader(
        "Content-Disposition",
        'attachment; filename="nolan-somali-dub.mp4"'
      );
      res.setHeader("X-Model-Used", modelUsed);
      res.setHeader("X-Video-Duration", finalDur.toFixed(2));
      res.setHeader("X-Dub-Duration", dubDur.toFixed(2));
      res.send(finalMp4);
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    } finally {
      await fs.promises.unlink(dubWavPath).catch(() => undefined);
      await fs.promises.unlink(outMp4Path).catch(() => undefined);
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("*", (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, "index.html");
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send("Build assets not found.");
      }
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Codka server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
