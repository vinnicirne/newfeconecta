import { PageHeader } from "@/components/page-header";

export default function CleanupPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader title="Limpeza de mídia" />
      <p role="status" className="rounded-xl border border-border bg-card p-5 text-sm text-foreground">
        A exclusão de mídia foi desativada. A ferramenta anterior verificava apenas parte dos
        registros e podia incluir arquivos em uso.
      </p>
    </div>
  );
}
