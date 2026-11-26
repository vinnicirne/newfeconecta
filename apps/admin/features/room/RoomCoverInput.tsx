import { useEffect, useId, useState } from "react";
import { roomCoverAccept, validateRoomCover } from "./roomCoverStorage";

export default function RoomCoverInput({ file, onChange, label = "Imagem de capa (opcional)" }: {
  file: File | null;
  onChange: (file: File | null) => void;
  label?: string;
}) {
  const id = useId();
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!file) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block text-sm font-semibold">{label}</label>
      <input
        id={id}
        type="file"
        accept={roomCoverAccept}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-help ${id}-error` : `${id}-help`}
        onChange={(event) => {
          const selected = event.target.files?.[0];
          event.target.value = "";
          if (!selected) return;
          const validationError = validateRoomCover(selected);
          setError(validationError || "");
          if (!validationError) onChange(selected);
        }}
        className="block w-full min-w-0 rounded-xl border border-zinc-300 p-2 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-emerald-700 file:px-3 file:py-2 file:font-semibold file:text-white dark:border-white/20"
      />
      <p id={`${id}-help`} className="text-xs text-zinc-500 dark:text-zinc-400">JPG, PNG ou WebP, até 20 MB.</p>
      {error && <p id={`${id}-error`} role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
      {file && preview && (
        <div className="space-y-2">
          <img src={preview} alt="Prévia da capa" className="aspect-[3/1] max-h-36 w-full rounded-xl object-cover" />
          <button type="button" onClick={() => { onChange(null); setError(""); }} className="text-sm font-semibold underline">
            Remover imagem selecionada
          </button>
        </div>
      )}
    </div>
  );
}
