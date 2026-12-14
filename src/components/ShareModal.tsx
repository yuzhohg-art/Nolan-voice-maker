import { useState } from "react";
import {
  Check,
  Copy,
  Link2,
  MessageCircle,
  Share2,
  X,
} from "lucide-react";

export const OFFICIAL_SHARE_URL =
  "https://ais-pre-kzapg7b723vltwxxxmlheh-64198305181.europe-west1.run.app";

interface ShareModalProps {
  isOpen: boolean;
  clipTitle?: string;
  clipPreview?: string;
  onClose: () => void;
}

export function ShareModal({
  isOpen,
  clipTitle,
  clipPreview,
  onClose,
}: ShareModalProps) {
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedText, setCopiedText] = useState(false);

  if (!isOpen) return null;

  const shareUrl = OFFICIAL_SHARE_URL;
  const shareText = clipPreview
    ? `Dhageyso ama tijaabi qoraalkan Soomaaliga ah ee Nolan Voice Studio (${clipTitle || "Cod Soomaali ah"}): "${clipPreview.slice(0, 140)}..." — Ka soo gal: ${shareUrl}`
    : `Tijaabi Nolan — Istuudiyaha Qoraalka & Codka Soomaaliga oo leh lahjad faseex ah, shucuuro kala duwan, iyo MP4 Video export: ${shareUrl}`;

  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(shareText)}`;
  const supportsNativeShare =
    typeof navigator !== "undefined" && typeof navigator.share === "function";

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      setCopiedText(true);
      window.setTimeout(() => setCopiedText(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const handleNativeShare = async () => {
    if (!supportsNativeShare) return;
    try {
      await navigator.share({
        title: clipTitle
          ? `Nolan · ${clipTitle}`
          : "Nolan — Somali AI Voice Studio",
        text: clipPreview
          ? `${clipPreview.slice(0, 140)}...`
          : "U beddel qoraalka Soomaaliga cod turjumaan tayo sare leh.",
        url: shareUrl,
      });
    } catch {
      // User dismissed share sheet
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-modal-title"
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 animate-nolan-fade"
    >
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden animate-nolan-in">
        <div className="bg-slate-950 text-white px-6 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Share2 className="h-5 w-5 text-teal-400 shrink-0" />
            <div>
              <h2
                id="share-modal-title"
                className="text-sm font-bold font-display text-white"
              >
                {clipTitle ? "La Wadaag Codkan & Nolan" : "La Wadaag Barnaamijka Nolan"}
              </h2>
              <p className="text-[11px] text-slate-400">
                U dir saaxiibbadaa, kooxdaada, ama WhatsApp-ka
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

        <div className="p-6 space-y-4">
          {clipTitle && (
            <div className="bg-teal-50 border border-teal-200 rounded-xl p-3.5 text-xs space-y-1">
              <p className="font-semibold text-teal-900 truncate">{clipTitle}</p>
              {clipPreview && (
                <p className="text-slate-600 line-clamp-2">{clipPreview}</p>
              )}
            </div>
          )}

          <div>
            <label
              htmlFor="share-official-url"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Link-ga rasmiga ah ee website-ka Nolan
            </label>
            <div className="flex items-center gap-2">
              <div className="flex-1 flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 min-w-0">
                <Link2 className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                <input
                  id="share-official-url"
                  type="text"
                  readOnly
                  value={shareUrl}
                  className="w-full bg-transparent text-xs font-mono text-slate-800 focus:outline-none truncate"
                />
              </div>
              <button
                type="button"
                onClick={() => void handleCopyUrl()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedUrl ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    <span>La Koobiyay</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Koobiyee</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <MessageCircle className="h-4 w-4 shrink-0" />
              <span>Ku Dir WhatsApp</span>
            </a>

            {supportsNativeShare ? (
              <button
                type="button"
                onClick={() => void handleNativeShare()}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                <Share2 className="h-4 w-4 shrink-0" />
                <span>La Wadaag (App Kale)</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleCopyInvite()}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                {copiedText ? (
                  <>
                    <Check className="h-4 w-4 text-emerald-600 shrink-0" />
                    <span>Qoraalka La Koobiyay</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4 shrink-0" />
                    <span>Koobiyee Farriinta</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
