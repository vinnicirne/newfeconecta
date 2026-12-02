"use client";

import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { MessageCircle, Facebook, Link2, Share2, CirclePlus, Download, Loader2 } from "lucide-react";
import { Capacitor } from "@capacitor/core";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { postShareText } from "@/lib/post-share";

interface ShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  url: string;
  title: string;
  postContent?: string;
  postId?: string;
  imageKind?: "photo" | "text" | null;
}

export default function ShareModal({ isOpen, onClose, url, title, postContent, postId, imageKind }: ShareModalProps) {
  const attachmentUrl = imageKind && postId ? `/post/${encodeURIComponent(postId)}/preview.jpg?attachment=1` : null;
  const filename = `feconecta-${postId}.jpg`;
  const [browserShare, setBrowserShare] = useState(false);
  const [nativeShare, setNativeShare] = useState(false);
  const [fileShare, setFileShare] = useState<"native" | "browser" | null>(null);
  const [attachment, setAttachment] = useState<{ url: string; file: File | null } | null>(null);
  const [sharing, setSharing] = useState(false);
  const [publishingStory, setPublishingStory] = useState(false);
  const publishingRef = useRef(false);

  useEffect(() => {
    if (!isOpen) return;
    const browser = typeof navigator.share === "function";
    const native = Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("Share");
    const platform = native && Capacitor.isPluginAvailable("Filesystem")
      ? "native"
      : browser && navigator.canShare?.({ files: [new File([], filename, { type: "image/jpeg" })] })
        ? "browser"
        : null;
    setBrowserShare(browser);
    setNativeShare(native);
    setFileShare(platform);
    if (!attachmentUrl || !platform) return;

    // Prepare the file before the tap so browser sharing retains user activation.
    const abort = new AbortController();
    setAttachment(null);
    fetch(attachmentUrl, { signal: abort.signal })
      .then(async response => {
        if (!response.ok || response.headers.get("content-type") !== "image/jpeg") {
          throw new Error("Invalid share image");
        }
        const file = new File([await response.blob()], filename, { type: "image/jpeg" });
        const supported = platform === "native" || navigator.canShare?.({ files: [file] });
        if (!abort.signal.aborted) setAttachment({ url: attachmentUrl, file: supported ? file : null });
      })
      .catch(() => {
        if (!abort.signal.aborted) setAttachment({ url: attachmentUrl, file: null });
      });
    return () => abort.abort();
  }, [attachmentUrl, filename, isOpen]);

  const currentAttachment = attachment?.url === attachmentUrl ? attachment : null;
  const preparing = Boolean(attachmentUrl && fileShare && !currentAttachment);
  const file = currentAttachment?.file;
  const text = imageKind ? postShareText(postContent) : postShareText(postContent).slice(0, 100);
  const message = [title, text, `Veja mais em: ${url}`].filter(Boolean).join("\n\n");

  const publishStory = async () => {
    if (!postId || publishingRef.current) return;
    publishingRef.current = true;
    setPublishingStory(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        toast.error("Entre na sua conta para publicar nos Stories.");
        return;
      }
      const { error } = await supabase.from("stories").insert({
        author_id: user.id,
        user_id: user.id,
        profile_id: user.id,
        media_type: "text",
        content: "Publicação compartilhada",
        background_color: "#075e54",
        shared_post_id: postId,
        expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      });
      if (error) throw error;
      toast.success("Publicação compartilhada nos Stories!");
      onClose();
    } catch {
      toast.error("Não foi possível compartilhar nos Stories. Tente novamente.");
    } finally {
      publishingRef.current = false;
      setPublishingStory(false);
    }
  };

  const shareOptions = [
    {
      name: "WhatsApp",
      icon: <MessageCircle className="w-5 h-5 text-[#25D366]" />,
      color: "bg-[#25D366]/10 dark:bg-[#25D366]/15",
      action: () => file
        ? handleNativeShare()
        : window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, "_blank", "noopener,noreferrer"),
    },
    {
      name: "Facebook",
      icon: <Facebook className="w-5 h-5 text-[#1877F2]" />,
      color: "bg-[#1877F2]/10 dark:bg-[#1877F2]/15",
      action: () => {
        window.open(
          `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`,
          "_blank",
        );
      },
    },
    {
      name: "Copiar Link",
      icon: <Link2 className="w-5 h-5 text-gray-500 dark:text-gray-400" />,
      color: "bg-gray-100 dark:bg-white/10",
      action: async () => {
        try {
          await navigator.clipboard.writeText(url);
          toast.success("Link copiado com sucesso!");
          onClose();
        } catch {
          toast.error("Não foi possível copiar o link.");
        }
      },
    },
  ];

  const handleNativeShare = async () => {
    if (preparing || sharing) return;
    setSharing(true);
    try {
      if (file && fileShare === "browser") {
        await navigator.share({ files: [file], text: message });
      } else if (file && fileShare === "native") {
        const [{ Share }, { Directory, Filesystem }] = await Promise.all([
          import("@capacitor/share"), import("@capacitor/filesystem"),
        ]);
        const data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result).split(",")[1]);
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(file);
        });
        const { uri } = await Filesystem.writeFile({ path: filename, data, directory: Directory.Cache });
        await Share.share({ files: [uri], text: message, dialogTitle: "Compartilhar publicação" });
      } else if (nativeShare) {
        const { Share } = await import("@capacitor/share");
        await Share.share({ title, text, url });
      } else if (browserShare) {
        await navigator.share({ title, text, url });
      }
      onClose();
    } catch (err) {
      if (!(err instanceof Error && (err.name === "AbortError" || err.message === "Share canceled"))) {
        toast.error("Não foi possível compartilhar a publicação.");
      }
    } finally {
      setSharing(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => {
      if (!open && !publishingRef.current) onClose();
    }}>
      <DialogContent
        className={cn(
          // Reset total do posicionamento padrão do shadcn (left-50% / top-50% / translate)
          "!fixed !left-0 !right-0 !bottom-0 !top-auto !translate-x-0 !translate-y-0",
          "!w-full !max-w-none rounded-t-[28px] rounded-b-none p-0 gap-0 overflow-hidden",
          "border border-black/5 dark:border-white/10 shadow-2xl",
          "bg-white dark:bg-[#111b21] z-[120]",
          "animate-in slide-in-from-bottom duration-300",
          // Limite de altura no mobile (evita sair da tela em telas baixas / teclado)
          "max-h-[min(90dvh,640px)]",
          // Desktop: volta ao modal centralizado
          "sm:!left-1/2 sm:!right-auto sm:!top-1/2 sm:!bottom-auto",
          "sm:!-translate-x-1/2 sm:!-translate-y-1/2",
          "sm:!max-w-md sm:rounded-3xl sm:max-h-[85vh]",
        )}
      >
        {/* Handle (mobile) */}
        <div className="flex justify-center pt-3 sm:hidden">
          <div className="w-10 h-1 rounded-full bg-gray-300 dark:bg-white/20" />
        </div>

        <div className="px-5 pt-3 pb-1 sm:px-6 sm:pt-5">
          <DialogTitle className="text-base sm:text-lg font-black uppercase tracking-wider text-gray-900 dark:text-white">
            Compartilhar Fé
          </DialogTitle>
          <DialogDescription className="text-xs text-gray-500 font-semibold tracking-wide mt-0.5">
            Espalhe a palavra com um toque
          </DialogDescription>
        </div>

        <div
          className="px-5 pt-3 sm:px-6 overflow-y-auto"
          style={{
            paddingBottom: "max(env(safe-area-inset-bottom, 0px), 20px)",
          }}
        >
          {/* Preview */}
          <div className="mb-5 p-3.5 rounded-2xl bg-gray-50 dark:bg-[#202c33] border border-gray-100 dark:border-white/5">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-whatsapp-teal/15 flex items-center justify-center flex-shrink-0">
                <Share2 className="w-5 h-5 text-whatsapp-teal" />
              </div>
              <div className="flex-1 min-w-0">
                <h4 className="text-xs font-black truncate text-gray-900 dark:text-white uppercase tracking-tight">
                  {title}
                </h4>
                <p className="text-[11px] text-gray-500 dark:text-gray-300 line-clamp-2 mt-0.5 leading-snug">
                  {postContent || "Confira este conteúdo exclusivo no FéConecta."}
                </p>
              </div>
            </div>
          </div>

          {postId && (
            <Button
              type="button"
              onClick={publishStory}
              disabled={publishingStory}
              className="mb-3 min-h-11 w-full gap-2 rounded-2xl bg-whatsapp-teal font-bold text-white hover:bg-whatsapp-tealLight"
            >
              {publishingStory ? <Loader2 className="size-5 animate-spin" /> : <CirclePlus className="size-5" />}
              {publishingStory ? "Publicando nos Stories…" : "Publicar nos Stories"}
            </Button>
          )}

          {/* Opções */}
          <div className="grid grid-cols-3 gap-2 mb-5">
            {shareOptions.map((option) => (
              <button
                key={option.name}
                type="button"
                disabled={publishingStory || sharing || (option.name === "WhatsApp" && preparing)}
                onClick={option.action}
                className="flex flex-col items-center gap-2 group p-2 rounded-2xl hover:bg-black/5 dark:hover:bg-white/5 transition-all active:scale-95"
              >
                <div
                  className={cn(
                    "w-12 h-12 sm:w-14 sm:h-14 rounded-2xl flex items-center justify-center shadow-sm",
                    option.color,
                  )}
                >
                  {option.icon}
                </div>
                <span className="text-[10px] font-bold text-gray-600 dark:text-gray-300 group-hover:text-whatsapp-teal transition-colors text-center leading-tight">
                  {option.name === "WhatsApp" && preparing ? "Preparando imagem…" : option.name}
                </span>
              </button>
            ))}
          </div>

          {file && (
            <p className="mb-3 text-center text-xs text-gray-600 dark:text-gray-300">
              Selecione o WhatsApp para enviar {imageKind === "photo" ? "a foto" : "o cartão"} como anexo.
            </p>
          )}
          {attachmentUrl && !preparing && (
            <a href={attachmentUrl} download={filename} className="mb-3 flex min-h-11 items-center justify-center gap-2 rounded-2xl border text-sm font-semibold">
              <Download className="size-4" /> {imageKind === "photo" ? "Baixar foto" : "Baixar cartão"}
            </a>
          )}
          {(browserShare || nativeShare) && (
            <Button
              onClick={handleNativeShare}
              disabled={publishingStory || preparing || sharing}
              className="w-full h-11 sm:h-12 rounded-2xl bg-whatsapp-teal hover:bg-whatsapp-tealLight text-white font-bold uppercase tracking-wider text-xs flex items-center justify-center gap-2 shadow-lg shadow-whatsapp-teal/20 active:scale-[0.98] transition-all"
            >
              <Share2 className="w-4 h-4" /> Mais Opções
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
