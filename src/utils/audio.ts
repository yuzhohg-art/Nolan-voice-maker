/**
 * Converts a base64-encoded WAV file (with existing 44-byte RIFF header from Gemini TTS)
 * directly into a playable Blob and Object URL without modifying or re-wrapping headers.
 */
export function base64WavToObjectUrl(base64Audio: string): { url: string; blob: Blob; byteLength: number } {
  const cleanBase64 = base64Audio.includes(",")
    ? base64Audio.split(",")[1]
    : base64Audio;

  const binaryString = window.atob(cleanBase64);
  const length = binaryString.length;
  const bytes = new Uint8Array(length);

  for (let i = 0; i < length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }

  const blob = new Blob([bytes], { type: "audio/wav" });
  const url = URL.createObjectURL(blob);

  return { url, blob, byteLength: length };
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return "0:00";
  }
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function estimateReadingSeconds(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  if (words === 0) return 0;
  // Natural Somali interpreter pace ~130 words per minute
  return Math.max(1, Math.round((words / 130) * 60));
}

export function triggerWavDownload(url: string, filename: string) {
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename.endsWith(".wav") ? filename : `${filename}.wav`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

export async function downloadBlankVideoFromWavUrl(
  audioUrl: string,
  filename: string
): Promise<void> {
  const wavResponse = await fetch(audioUrl);
  const wavBlob = await wavResponse.blob();

  const videoResponse = await fetch("/api/export-video", {
    method: "POST",
    headers: {
      "Content-Type": "audio/wav",
    },
    body: wavBlob,
  });

  if (!videoResponse.ok) {
    let errorMsg = "Video-ga lama diyaarin karin.";
    try {
      const data = (await videoResponse.json()) as { error?: string };
      if (data.error) errorMsg = data.error;
    } catch {
      // Ignore JSON parse error
    }
    throw new Error(errorMsg);
  }

  const mp4Blob = await videoResponse.blob();
  const mp4Url = URL.createObjectURL(mp4Blob);
  try {
    const anchor = document.createElement("a");
    anchor.href = mp4Url;
    anchor.download = filename.endsWith(".mp4") ? filename : `${filename}.mp4`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  } finally {
    setTimeout(() => URL.revokeObjectURL(mp4Url), 1000);
  }
}
