import { useRef, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import RoomCoverInput from "./RoomCoverInput";
import { removeRoomCover, uploadRoomCover } from "./roomCoverStorage";

export default function RoomCoverSettings({ roomId, creatorId, currentPath, onSaved }: {
  roomId: string;
  creatorId: string;
  currentPath: string | null;
  onSaved: (path: string) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const saveCover = async () => {
    if (!file || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    let newPath: string | undefined;
    try {
      newPath = await uploadRoomCover(file, creatorId);
      const update = supabase.from("rooms").update({ cover_path: newPath })
        .eq("id", roomId)
        .eq("creator_id", creatorId);
      const { error } = await (currentPath
        ? update.eq("cover_path", currentPath)
        : update.is("cover_path", null)).select("id").single();
      if (error) throw error;
    } catch (error) {
      if (newPath) await removeRoomCover(newPath);
      toast.error(error instanceof Error ? error.message : "Não foi possível salvar a capa da sala.");
      return;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }

    onSaved(newPath);
    setFile(null);
    toast.success("Capa da sala atualizada.");
    if (currentPath) await removeRoomCover(currentPath);
  };

  return (
    <fieldset disabled={saving} className="space-y-3 rounded-2xl border border-white/15 p-4">
      <RoomCoverInput file={file} onChange={setFile} label="Alterar imagem de capa" />
      <button
        type="button"
        disabled={!file || saving}
        onClick={saveCover}
        className="min-h-11 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
      >
        {saving ? "Salvando capa…" : "Salvar capa"}
      </button>
    </fieldset>
  );
}
