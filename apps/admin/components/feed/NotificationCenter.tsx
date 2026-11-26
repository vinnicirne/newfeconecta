"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import Link from "next/link";
import NotificationActivity from "./NotificationActivity";

export default function NotificationCenter({ open, onClose, userId }: {
  open: boolean;
  onClose: () => void;
  userId?: string | null;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={next => { if (!next) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[9990] bg-black/55" />
        <Dialog.Content className="fixed inset-y-0 right-0 z-[9991] flex w-full max-w-md flex-col bg-white shadow-2xl dark:bg-whatsapp-dark">
          <div className="flex items-center justify-between border-b px-4 pb-3 pt-[max(1rem,env(safe-area-inset-top))] dark:border-white/10">
            <Dialog.Title className="text-xl font-bold">Atividade</Dialog.Title>
            <Dialog.Description className="sr-only">Notificações recentes da sua conta</Dialog.Description>
            <Dialog.Close aria-label="Fechar notificações" className="grid size-10 place-items-center rounded-full hover:bg-zinc-100 dark:hover:bg-white/10">
              <X className="size-5" aria-hidden="true" />
            </Dialog.Close>
          </div>
          <div className="flex-1 overflow-y-auto overscroll-contain">
            <NotificationActivity userId={userId ?? null} compact onOpen={onClose} />
          </div>
          <div className="border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))] dark:border-white/10">
            <Link href="/notifications" onClick={onClose}
              className="block rounded-xl bg-emerald-50 px-4 py-3 text-center text-sm font-semibold text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200">
              Ver histórico completo
            </Link>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
