"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PlusCircle, Wallet, TrendingUp, Megaphone, Eye, ArrowUpRight, Pause, Play, X } from "lucide-react";
import { PartnerNavbar } from "@/components/ads/PartnerNavbar";
import { KpiCard } from "@/components/ads/KpiCard";
import { StatusBadge } from "@/components/ads/StatusBadge";
import { BudgetProgress } from "@/components/ads/BudgetProgress";
import { DataTable, Column } from "@/components/ads/DataTable";
import { adsApiFetch, formatCurrency, formatDate, formatPercentage } from "@/lib/ads-utils";
import { Campaign, WalletBalanceDto } from "@/domain/ads/types";
import { toast } from "sonner";

export default function PartnerDashboardPage() {
  const router = useRouter();
  const [wallet, setWallet] = useState<WalletBalanceDto | null>(null);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>("todos");
  const [changingStatusId, setChangingStatusId] = useState<string | null>(null);

  useEffect(() => {
    async function loadData() {
      try {
        setIsLoading(true);
        const [walletRes, campsRes] = await Promise.all([
          adsApiFetch<WalletBalanceDto>("/api/wallet").catch(() => null),
          adsApiFetch<any>("/api/campaigns").catch(() => []),
        ]);
        if (walletRes) setWallet(walletRes);
        
        // Trata retorno tanto se for array direto quanto objeto com { campaigns: [...] }
        const campaignList = Array.isArray(campsRes) 
          ? campsRes 
          : Array.isArray(campsRes?.campaigns) 
          ? campsRes.campaigns 
          : [];
        setCampaigns(campaignList);
      } catch (err: any) {
        toast.error("Erro ao carregar dados do parceiro", {
          description: err.message,
        });
        setCampaigns([]);
      } finally {
        setIsLoading(false);
      }
    }

    loadData();
  }, []);

  // Métricas calculadas reais (com proteção contra não-arrays)
  const safeCampaigns = Array.isArray(campaigns) ? campaigns : [];
  const activeCampaigns = safeCampaigns.filter((c) => c.status === "ativa").length;
  const totalGasto = safeCampaigns.reduce((acc, c) => acc + (Number(c.gasto) || 0), 0);
  const totalOrcamento = safeCampaigns.reduce((acc, c) => acc + (Number(c.orcamento) || 0), 0);
  const percentConsumido = formatPercentage(totalGasto, totalOrcamento);

  const filteredCampaigns = safeCampaigns.filter((c) => {
    if (statusFilter === "todos") return true;
    return c.status === statusFilter;
  });

  async function handleStatusChange(campaignId: string, nome: string, newStatus: "pausado" | "ativa" | "encerrado") {
    const labels: Record<string, string> = { pausado: "pausar", ativa: "reativar", encerrado: "encerrar" };
    const confirmed = window.confirm(`Deseja realmente ${labels[newStatus]} a campanha "${nome}"?`);
    if (!confirmed) return;

    try {
      setChangingStatusId(campaignId);
      await adsApiFetch<Campaign>(`/api/campaigns/${campaignId}`, {
        method: "PATCH",
        body: JSON.stringify({ status: newStatus }),
      });
      setCampaigns((prev) =>
        prev.map((c) => (c.id === campaignId ? { ...c, status: newStatus as any } : c))
      );
      toast.success(
        newStatus === "pausado" ? "Campanha pausada." :
        newStatus === "encerrado" ? "Campanha encerrada." : "Campanha reativada."
      );
    } catch (err: any) {
      toast.error("Erro ao alterar status", { description: err.message });
    } finally {
      setChangingStatusId(null);
    }
  }

  const columns: Column<Campaign>[] = [
    {
      header: "Campanha",
      cell: (c) => (
        <div>
          <div className="font-semibold text-foreground hover:text-emerald-700 dark:hover:text-emerald-400 transition-colors">
            <Link href={`/campanha/${c.id}`}>{c.nome}</Link>
          </div>
          <div className="text-xs text-zinc-600 dark:text-zinc-400 uppercase tracking-wider mt-0.5">
            Formato: {c.formato} • Objetivo: {c.objetivo}
          </div>
        </div>
      ),
    },
    {
      header: "Status",
      cell: (c) => <StatusBadge status={c.status} />,
    },
    {
      header: "Orçamento / Consumo",
      className: "w-48",
      cell: (c) => <BudgetProgress spent={c.gasto} total={c.orcamento} />,
    },
    {
      header: "Período",
      cell: (c) => (
        <div className="text-xs text-zinc-700 dark:text-zinc-300">
          {formatDate(c.periodo_inicio)} até {formatDate(c.periodo_fim)}
        </div>
      ),
    },
    {
      header: "Ações",
      className: "text-right",
      cell: (c) => {
        const isChanging = changingStatusId === c.id;
        return (
          <div className="flex items-center justify-end gap-1.5">
            {/* Pausar – apenas ativa */}
            {c.status === "ativa" && (
              <button
                onClick={() => handleStatusChange(c.id, c.nome, "pausado")}
                disabled={isChanging}
                title="Pausar campanha"
                className="p-1.5 rounded-lg border border-amber-500/20 bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 transition-colors disabled:opacity-40"
              >
                <Pause className="h-3.5 w-3.5" />
              </button>
            )}

            {/* Reativar – apenas pausada */}
            {c.status === "pausado" && (
              <button
                onClick={() => handleStatusChange(c.id, c.nome, "ativa")}
                disabled={isChanging}
                title="Reativar campanha"
                className="p-1.5 rounded-lg border border-emerald-500/20 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 transition-colors disabled:opacity-40"
              >
                <Play className="h-3.5 w-3.5" />
              </button>
            )}

            {/* Encerrar – apenas ativa ou pausada */}
            {(c.status === "ativa" || c.status === "pausado") && (
              <button
                onClick={() => handleStatusChange(c.id, c.nome, "encerrado")}
                disabled={isChanging}
                title="Encerrar campanha"
                className="p-1.5 rounded-lg border border-rose-500/20 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 transition-colors disabled:opacity-40"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}

            <Link
              href={`/campanha/${c.id}`}
              className="inline-flex items-center gap-1 rounded-lg border border-border dark:border-white/10 px-3 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-black/5 dark:hover:bg-white/5 hover:text-foreground transition-colors"
            >
              <span>Ver</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        );
      },
    },
  ];

  return (
    <div className="min-h-screen bg-background dark:bg-[#0a0a0a] text-foreground">
      <PartnerNavbar saldoDisponivel={wallet ? formatCurrency(wallet.saldo_disponivel) : undefined} />

      <main className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
              Painel de Campanhas
            </h1>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
              Gerencie seus anúncios patrocinados, orçamentos e saldo da carteira.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/campanha/carteira"
              className="flex items-center gap-2 rounded-xl border border-border dark:border-white/10 bg-black/5 dark:bg-white/5 px-4 py-2.5 text-sm font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-black/10 dark:hover:bg-white/10 transition-colors"
            >
              <Wallet className="h-4 w-4" />
              <span>Minha Carteira</span>
            </Link>

            <Link
              href="/campanha/nova"
              className="flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-emerald-600/20 hover:bg-emerald-500 active:scale-95 transition-all"
            >
              <PlusCircle className="h-4 w-4" />
              <span>Nova Campanha</span>
            </Link>
          </div>
        </div>

        {/* KPIs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard
            label="Saldo Disponível"
            value={wallet ? formatCurrency(wallet.saldo_disponivel) : "..."}
            description="Livre para novas campanhas ou reembolso"
            variant="primary"
            icon={Wallet}
            linkText="Adicionar saldo"
            onLinkClick={() => router.push("/campanha/carteira")}
          />
          <KpiCard
            label="Saldo Investido"
            value={wallet ? formatCurrency(wallet.saldo_investido) : "..."}
            description="Comprometido em campanhas ativas"
            icon={TrendingUp}
            linkText="Ver ativas"
            onLinkClick={() => setStatusFilter("ativa")}
          />
          <KpiCard
            label="Campanhas Ativas"
            value={activeCampaigns}
            description="Veiculando no feed, stories e banners"
            icon={Megaphone}
            variant="success"
          />
          <KpiCard
            label="Total Consumido"
            value={formatCurrency(totalGasto)}
            description={`${percentConsumido} do orçamento alocado`}
            tooltip="Total financeiro consumido em veiculação de anúncios em todas as suas campanhas."
            icon={Eye}
          />
        </div>

        {/* Lista de Campanhas */}
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-border dark:border-white/10 pb-4">
            <h2 className="text-lg font-bold text-foreground tracking-tight">
              Minhas Campanhas ({campaigns.length})
            </h2>

            <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0">
              {["todos", "ativa", "pendente", "pausado", "reprovado", "encerrado"].map((status) => (
                <button
                  key={status}
                  onClick={() => setStatusFilter(status)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold uppercase tracking-wider transition-all whitespace-nowrap ${
                    statusFilter === status
                      ? "bg-white text-zinc-950 shadow"
                      : "bg-black/5 dark:bg-white/5 text-zinc-600 dark:text-zinc-400 hover:bg-black/10 dark:hover:bg-white/10 hover:text-foreground"
                  }`}
                >
                  {status === "todos" ? "Todas" : status}
                </button>
              ))}
            </div>
          </div>

          <DataTable
            columns={columns}
            data={filteredCampaigns}
            isLoading={isLoading}
            getRowKey={(c) => c.id}
            emptyMessage={
              statusFilter === "todos"
                ? "Você ainda não possui campanhas. Clique em 'Nova Campanha' para criar a primeira."
                : `Nenhuma campanha encontrada com o status "${statusFilter}".`
            }
          />
        </div>
      </main>
    </div>
  );
}
