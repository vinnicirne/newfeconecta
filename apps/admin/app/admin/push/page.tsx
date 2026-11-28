"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { 
  Bell, Send, Users, History, CheckCircle2, AlertCircle,
  RefreshCw, Smartphone, Globe, Plus, X, ChevronRight,
  TrendingUp, Clock, Check, Trash2, Eye, ShieldAlert
} from "lucide-react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { supabase } from "@/lib/supabase";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import moment from "moment";
import "moment/locale/pt-br";

moment.locale("pt-br");

interface PushHistoryItem {
  id: string;
  title: string;
  body: string;
  segment: string;
  devices_count: number | null;
  status: "queued" | "unknown";
  created_at: string;
}

export default function AdminPushCenter() {
  const [title, setTitle] = useState("");
  const [segment, setSegment] = useState("all");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [selectedPush, setSelectedPush] = useState<PushHistoryItem | null>(null);

  const inFlight = useRef(false);
  const pendingCampaign = useRef<{ id: string; content: string } | null>(null);
  const [stats, setStats] = useState({
    totalDevices: null as number | null,
    queuedToday: null as number | null,
  });

  const [history, setHistory] = useState<PushHistoryItem[]>([]);

  useEffect(() => {
    loadStats();
    loadHistory();

  }, []);

  const loadStats = async () => {
    const [devices, queued] = await Promise.all([
      supabase.from("profiles").select("id", { count: "exact", head: true })
        .not("fcm_token", "is", null).neq("fcm_token", ""),
      supabase.from("notifications").select("id", { count: "exact", head: true })
        .eq("type", "broadcast").gte("created_at", moment().startOf("day").toISOString()),
    ]);

    if (devices.error || queued.error) toast.error("Não foi possível consultar as métricas de notificações.");
    setStats({
      totalDevices: devices.error ? null : devices.count,
      queuedToday: queued.error ? null : queued.count,
    });
  };

  const loadHistory = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from("system_errors")
        .select("*")
        .eq("module", "admin_push")
        .ilike("error_message", "[BROADCAST]%")
        .gte("created_at", moment().subtract(7, "days").toISOString())
        .order("created_at", { ascending: false })
        .limit(15);

      if (error) throw error;

      if (data && data.length > 0) {
        const formatted: PushHistoryItem[] = data.map((item: any) => ({
          id: item.id,
          title: item.metadata?.title || item.error_message?.replace("[BROADCAST]", "").trim() || "Notificação Push",
          body: item.metadata?.snippet || "Disparo enviado para a rede.",
          segment: item.metadata?.audience_type === "all" ? "Toda a base" : item.metadata?.audience_type === "members" ? "Membros" : "Segmentado",
          devices_count: item.metadata?.dispatch_status === "queued" ? item.metadata.users_count : null,
          status: item.metadata?.dispatch_status === "queued" ? "queued" : "unknown",
          created_at: item.created_at,
        }));
        setHistory(formatted);
      } else {
        setHistory([]);
      }
    } catch (err) {
      toast.error("Não foi possível carregar o histórico de notificações.");
      setHistory([]);
    } finally {
      setLoading(false);
    }
  };

  const handleSendPush = async () => {
    if (!title.trim() || !message.trim()) {
      toast.error("Preencha o título e a mensagem.");
      return;
    }

    if (inFlight.current) return;
    inFlight.current = true;
    setSending(true);
    const toastId = toast.loading("Disparando notificação push para a rede...");
    try {
      const content = JSON.stringify([segment, title.trim(), message.trim()]);
      if (pendingCampaign.current?.content !== content) {
        pendingCampaign.current = { id: crypto.randomUUID(), content };
      }
      const { data: count, error } = await supabase.rpc("enqueue_admin_broadcast", {
        p_campaign_id: pendingCampaign.current.id,
        p_audience: segment,
        p_title: title.trim(),
        p_body: message.trim(),
      });
      if (error) throw error;
      pendingCampaign.current = null;
      if (!count) {
        toast.info("Nenhum perfil corresponde ao público selecionado.", { id: toastId });
        return;
      }
      toast.success(`${Number(count).toLocaleString("pt-BR")} notificações registradas.`, { id: toastId });
      await Promise.all([loadStats(), loadHistory()]);
    } catch (err: any) {
      toast.error("Erro ao enviar notificação: " + err.message, { id: toastId });
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300 pb-10">
      {/* ─── HEADER PRINCIPAL ─── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border pb-5">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
              Notificação push
            </h1>
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-whatsapp-teal/10 text-whatsapp-teal dark:text-whatsapp-green border border-whatsapp-teal/20">
              <Smartphone className="h-3 w-3" />
              Push Gateway
            </span>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            {stats.totalDevices?.toLocaleString("pt-BR") ?? "Indisponível"} perfis com token push
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => { loadStats(); loadHistory(); }}
            disabled={loading}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-border bg-card text-xs font-medium text-foreground hover:bg-muted transition-colors disabled:opacity-50"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin text-whatsapp-green")} />
            <span>Atualizar</span>
          </button>
          <button
            onClick={() => {
              setTitle("");
              setMessage("");
            }}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-whatsapp-teal text-white text-xs font-semibold hover:bg-whatsapp-tealLight transition-colors shadow-sm active:scale-95"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Nova notificação</span>
          </button>
        </div>
      </div>

      {/* ─── 4 CARDS DE MÉTRICAS (STATS GRID) ─── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Dispositivos */}
        <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">Perfis com token push</span>
            <div className="p-2 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400">
              <Smartphone className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-foreground">
              {stats.totalDevices?.toLocaleString("pt-BR") ?? "Indisponível"}
            </span>
          </div>
        </div>

        {/* Enviadas Hoje */}
        <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">Notificações registradas hoje</span>
            <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <Send className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-foreground">
              {stats.queuedToday?.toLocaleString("pt-BR") ?? "Indisponível"}
            </span>
          </div>
        </div>

      </div>

      {/* ─── PAINEL: COMPOR NOTIFICAÇÃO ─── */}
      <div className="rounded-xl border border-border bg-card shadow-sm p-5 space-y-4">
        <div className="border-b border-border pb-3">
          <h2 className="text-sm font-bold text-foreground">Compor notificação</h2>
          <p className="text-xs text-muted-foreground">Selecione o público e revise a mensagem antes de confirmar.</p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="broadcast-title" className="block text-xs font-semibold text-foreground mb-1">
              Título
              <span className="text-[11px] text-muted-foreground font-normal ml-1.5">(Máximo 60 caracteres)</span>
            </label>
            <input
              type="text"
              id="broadcast-title"
              maxLength={60}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex: Culto de quarta começa em 30 min"
              className="h-9 w-full rounded-lg border border-border bg-muted/40 px-3 text-xs text-foreground outline-none focus:ring-1 focus:ring-whatsapp-green"
            />
          </div>

          <div>
            <label htmlFor="broadcast-audience" className="block text-xs font-semibold text-foreground mb-1">
              Segmento
              <span className="text-[11px] text-muted-foreground font-normal ml-1.5">(Público-alvo do disparo)</span>
            </label>
            <select
              id="broadcast-audience"
              value={segment}
              onChange={(e) => setSegment(e.target.value)}
              className="h-9 w-full rounded-lg border border-border bg-card px-3 text-xs text-foreground outline-none focus:ring-1 focus:ring-whatsapp-green"
            >
              <option value="all">Toda a base de usuários</option>
              <option value="members">Apenas Membros Cadastrados</option>
              <option value="leaders">Líderes e Pastores</option>
            </select>
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="broadcast-body" className="block text-xs font-semibold text-foreground mb-1">
              Mensagem
              <span className="text-[11px] text-muted-foreground font-normal ml-1.5">(Máximo 140 caracteres)</span>
            </label>
            <textarea
              rows={3}
              id="broadcast-body"
              maxLength={140}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Digite o texto da notificação..."
              className="w-full rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-foreground outline-none focus:ring-1 focus:ring-whatsapp-green leading-relaxed"
            />
          </div>

        </div>

        <div className="pt-3 border-t border-border flex items-center gap-2">
          <button
            onClick={() => {
              if (window.confirm("Registrar uma notificação para todo o público selecionado?")) void handleSendPush();
            }}
            disabled={sending}
            className="h-9 rounded-lg bg-whatsapp-teal hover:bg-whatsapp-tealLight text-white px-4 text-xs font-semibold transition-colors disabled:opacity-50 flex items-center gap-1.5 shadow-sm"
          >
            <Send className="h-3.5 w-3.5" />
            <span>{sending ? "Transmitindo..." : "Disparar agora"}</span>
          </button>
          <button
            onClick={() => {
              setTitle("");
              setMessage("");
            }}
            className="h-9 rounded-lg border border-border px-4 text-xs font-medium text-foreground hover:bg-muted transition-colors"
          >
            Descartar
          </button>
        </div>
      </div>

      {/* ─── PAINEL: ÚLTIMOS DISPAROS (7 DIAS) ─── */}
      <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden flex flex-col">
        <div className="p-4 border-b border-border bg-muted/20">
          <h2 className="text-sm font-bold text-foreground">Últimos disparos</h2>
          <p className="text-xs text-muted-foreground">Histórico de campanhas e notificações emitidas nos últimos 7 dias</p>
        </div>

        <div className="divide-y divide-border/60">
          {loading ? (
            <div className="py-12 text-center text-xs text-muted-foreground">
              Carregando histórico de notificações push...
            </div>
          ) : history.length === 0 ? (
            <div className="py-16 text-center space-y-2">
              <Bell className="h-8 w-8 text-whatsapp-teal dark:text-whatsapp-green mx-auto opacity-70" />
              <h3 className="text-sm font-semibold text-foreground">Nenhum disparo registrado</h3>
              <p className="text-xs text-muted-foreground">Crie a primeira notificação no painel acima.</p>
            </div>
          ) : (
            history.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 hover:bg-muted/30 transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-foreground">
                    {item.title}
                  </p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {item.devices_count === null ? "Quantidade indisponível" : `${item.devices_count.toLocaleString("pt-BR")} perfis`} · {moment(item.created_at).fromNow()}
                  </p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  {item.status === "queued" ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Registrado
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20">
                      <span className="h-1.5 w-1.5 rounded-full bg-red-500" /> Sem confirmação
                    </span>
                  )}

                  <button
                    onClick={() => setSelectedPush(item)}
                    className="text-[11px] font-semibold text-whatsapp-teal dark:text-whatsapp-green hover:underline cursor-pointer"
                  >
                    Detalhes
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* ─── MODAL DE DETALHES DO DISPARO ─── */}
      <DialogPrimitive.Root open={!!selectedPush} onOpenChange={(open) => !open && setSelectedPush(null)}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 animate-in fade-in" />
          <DialogPrimitive.Content className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-full max-w-md bg-card p-6 rounded-2xl z-50 border border-border shadow-2xl animate-in zoom-in-95 text-foreground">
            {selectedPush && (
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-border pb-3">
                  <div className="flex items-center gap-2">
                    <div className="p-2 rounded-lg bg-whatsapp-teal/10 text-whatsapp-teal dark:text-whatsapp-green">
                      <Bell className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="font-bold text-sm text-foreground">Detalhes do Disparo</h3>
                      <p className="text-[11px] text-muted-foreground font-mono">
                        ID: #{selectedPush.id.slice(0, 8)}
                      </p>
                    </div>
                  </div>
                  <DialogPrimitive.Close className="p-1.5 hover:bg-muted rounded-lg text-muted-foreground transition-colors">
                    <X className="h-4 w-4" />
                  </DialogPrimitive.Close>
                </div>

                <div className="space-y-3 text-xs">
                  <div className="p-3 bg-muted/40 rounded-xl border border-border space-y-1">
                    <span className="text-[10px] text-muted-foreground font-semibold uppercase">Título & Mensagem:</span>
                    <h4 className="font-bold text-foreground text-sm">{selectedPush.title}</h4>
                    <p className="text-muted-foreground leading-relaxed">
                      {selectedPush.body}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="p-2.5 bg-muted/30 rounded-lg border border-border">
                      <span className="text-[10px] text-muted-foreground uppercase font-semibold">Alcance:</span>
                      <span className="font-medium text-foreground block truncate">{selectedPush.devices_count?.toLocaleString("pt-BR") ?? "Indisponível"} disp.</span>
                    </div>
                    <div className="p-2.5 bg-muted/30 rounded-lg border border-border">
                      <span className="text-[10px] text-muted-foreground uppercase font-semibold">Taxa de Abertura:</span>
                      <span className="font-medium text-emerald-600 dark:text-emerald-400 block truncate">Sem medição</span>
                    </div>
                    <div className="p-2.5 bg-muted/30 rounded-lg border border-border">
                      <span className="text-[10px] text-muted-foreground uppercase font-semibold">Segmento:</span>
                      <span className="font-medium text-foreground block truncate">{selectedPush.segment}</span>
                    </div>
                    <div className="p-2.5 bg-muted/30 rounded-lg border border-border">
                      <span className="text-[10px] text-muted-foreground uppercase font-semibold">Emitido Em:</span>
                      <span className="font-medium text-foreground block truncate">{moment(selectedPush.created_at).format("DD/MM/YYYY HH:mm")}</span>
                    </div>
                  </div>
                </div>

                <div className="flex justify-end pt-3 border-t border-border">
                  <DialogPrimitive.Close asChild>
                    <button className="px-4 py-2 rounded-lg border border-border text-foreground hover:bg-muted transition-colors font-medium text-xs">
                      Fechar
                    </button>
                  </DialogPrimitive.Close>
                </div>
              </div>
            )}
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </div>
  );
}
