"use client";

import React, { useState } from "react";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { 
  Bot, 
  Send, 
  Database, 
  ShieldAlert, 
  Zap,
  Ghost,
  Layout,
  ShieldCheck,
  RefreshCw,
  ExternalLink,
  CheckCircle2,
  X
} from "lucide-react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import moment from "moment";
import "moment/locale/pt-br";

export default function ToolsPage() {
  const [executing, setExecuting] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  const [report, setReport] = useState<any>(null);

  const handleAction = async (title: string) => {
    setExecuting(title);
    
    try {
      if (title === "Teste de Notificação") {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error("Sessão administrativa ausente.");
        const { error } = await supabase.from("notifications").insert({
          recipient_id: user.id,
          sender_id: user.id,
          title: "Teste de notificação",
          content: "Notificação criada pelo painel administrativo.",
          priority: "high",
          type: "system",
        });
        if (error) throw error;
        toast.info("Notificação de teste registrada. Verifique o recebimento no dispositivo.");
      }
      else if (title === "Perfis incompletos") {
        const { count, error } = await supabase.from('profiles').select('*', { count: 'exact', head: true }).or('full_name.is.null,bio.is.null');
        if (error) throw error;
        setReport({
          title: "Perfis incompletos",
          impact: "Nome ou biografia ausente",
          items: [
            { label: "Perfis incompletos", value: count ?? 0 }
          ]
        });
      }
    } catch (err: any) {
      toast.error("Falha técnica: " + err.message);
    } finally {
      setExecuting(null);
    }
  };

  const tools = [
    { 
      title: "Gestão de Verificados", 
      description: "Analise solicitações pendentes e gerencie selos de autenticidade para líderes.",
      icon: ShieldCheck,
      color: "text-whatsapp-teal",
      bg: "bg-whatsapp-teal/10",
      action: "Painel de Controle",
      href: "/admin/verifications",
      type: "link"
    },
    { 
      title: "Teste de Notificação", 
      description: "Registra uma notificação para a conta conectada.",
      icon: Send,
      color: "text-whatsapp-green",
      bg: "bg-whatsapp-green/10",
      action: "Disparar Teste",
      type: "action"
    },
    { 
      title: "SEO & Identidade", 
      description: "Gerencie metadados, palavras-chave e informações globais do site.",
      icon: Layout,
      color: "text-blue-500",
      bg: "bg-blue-500/10",
      action: "Configurar SEO",
      href: "/admin/design",
      type: "link"
    },
    { 
      title: "Perfis incompletos",
      description: "Conta perfis sem nome ou biografia.",
      icon: Bot,
      color: "text-purple-500",
      bg: "bg-purple-500/10",
      action: "Consultar perfis",
      type: "action"
    },
  ];

  return (
    <div className="pb-12 animate-in fade-in duration-500">
      <PageHeader 
        title="Ferramentas Administrativas" 
        description="Utilitários operativos para manutenção técnica e saúde da infraestrutura FéConecta."
      />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mt-6">
        {tools.map((tool: any, i) => {
          const isProcessing = executing === tool.title;
          
          const Content = (
            <div className={cn(
               "bg-white dark:bg-whatsapp-darkLighter p-10 rounded-[40px] border border-gray-100 dark:border-white/5 shadow-xl shadow-black/[0.02] group hover:border-whatsapp-teal/30 transition-all flex flex-col h-full",
               tool.disabled && "opacity-60 grayscale cursor-not-allowed"
            )}>
               <div className={cn("p-5 rounded-3xl w-fit mb-8 group-hover:scale-110 transition-transform shadow-sm", tool.bg)}>
                  <tool.icon className={cn("w-7 h-7", tool.color)} />
               </div>
               <h4 className="font-black dark:text-white text-lg mb-3 uppercase tracking-tight">{tool.title}</h4>
               <p className="text-[11px] text-gray-500 dark:text-gray-400 mb-10 leading-relaxed font-medium uppercase tracking-tight">
                 {tool.description}
               </p>
               
               <div className="mt-auto">
                 {tool.type === "link" ? (
                   <Link href={tool.href || "#"} className="w-full block">
                     <button className="w-full py-5 rounded-3xl text-[9px] font-black uppercase tracking-[0.2em] bg-gray-50 dark:bg-black/20 text-whatsapp-teal hover:bg-whatsapp-teal hover:text-white transition-all flex items-center justify-center gap-2">
                       {tool.action} <ExternalLink className="w-3 h-3" />
                     </button>
                   </Link>
                 ) : (
                   <button 
                     disabled={tool.disabled || !!executing}
                     onClick={() => handleAction(tool.title)}
                     className={cn(
                       "w-full py-5 rounded-3xl text-[9px] font-black uppercase tracking-[0.2em] transition-all flex items-center justify-center gap-2",
                       "bg-gray-50 dark:bg-black/20 text-gray-400 hover:text-white hover:bg-whatsapp-dark dark:hover:bg-whatsapp-dark",
                       isProcessing && "bg-whatsapp-teal text-white"
                     )}
                   >
                     {isProcessing ? <RefreshCw className="w-3 h-3 animate-spin" /> : null}
                     {tool.disabled ? "Funcionalidade em Breve" : isProcessing ? "Processando..." : tool.action}
                   </button>
                 )}
               </div>
            </div>
          );

          return <div key={i}>{Content}</div>;
        })}
      </div>

      {/* Report Modal (Radix) */}
      <DialogPrimitive.Root open={!!report} onOpenChange={(open) => !open && setReport(null)}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm animate-in fade-in duration-300" />
          <DialogPrimitive.Content className="fixed left-[50%] top-[50%] z-50 w-full max-w-md translate-x-[-50%] translate-y-[-50%] bg-white dark:bg-whatsapp-darkLighter p-8 rounded-[40px] border border-white/10 shadow-2xl animate-in zoom-in-95 duration-300">
            <div className="flex items-center justify-between mb-8">
               <div className="w-12 h-12 rounded-2xl bg-whatsapp-teal/10 flex items-center justify-center text-whatsapp-teal">
                  <CheckCircle2 size={24} />
               </div>
               <DialogPrimitive.Close className="p-2 hover:bg-gray-100 dark:hover:bg-white/5 rounded-xl transition-all">
                  <X size={20} className="text-gray-400" />
               </DialogPrimitive.Close>
            </div>

            <DialogPrimitive.Title className="text-xl font-black mb-2 uppercase tracking-tight dark:text-white">
              {report?.title}
            </DialogPrimitive.Title>
            <p className="text-xs text-gray-500 mb-8 font-medium">Análise de telemetria concluída com sucesso.</p>

            <div className="space-y-3 mb-10">
              {report?.items.map((item: any, i: number) => (
                <div key={i} className="flex items-center justify-between p-4 bg-gray-50 dark:bg-black/20 rounded-2xl border border-black/5">
                   <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest">{item.label}</span>
                   <span className="text-xs font-black dark:text-white">{item.value}</span>
                </div>
              ))}
            </div>

            <div className="p-4 bg-whatsapp-teal/10 rounded-2xl border border-whatsapp-teal/20 flex items-center gap-3">
               <Zap className="w-5 h-5 text-whatsapp-teal" />
               <div>
                  <p className="text-[10px] font-black text-whatsapp-teal uppercase">Status de Impacto</p>
                  <p className="text-xs font-bold dark:text-white">{report?.impact}</p>
               </div>
            </div>

            <button 
              onClick={() => setReport(null)}
              className="w-full mt-8 py-5 bg-whatsapp-teal text-white rounded-3xl text-[10px] font-black uppercase tracking-[0.2em] shadow-xl shadow-whatsapp-teal/20 hover:scale-[1.02] active:scale-95 transition-all"
            >
              Entendido
            </button>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </div>
  );
}
