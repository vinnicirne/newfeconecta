import { supabase } from '@/lib/supabase';
import useSWR from 'swr';

type NoteDraft = {
  title: string;
  content: string;
  type: 'note' | 'devotional';
  tags: string[];
  is_public: boolean;
};

export const notesKey = (userId: string) => `notes:${userId}`;

export async function insertNote(note: NoteDraft & { user_id: string; profile_id: string }) {
  const { data, error } = await supabase
    .from("user_notes")
    .insert(note)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export function useNotes(userId: string | null) {
  const { data, mutate, error } = useSWR(
    userId ? notesKey(userId) : null,
    async () => {
      let query = supabase
        .from("user_notes")
        .select("*")
        .order("created_at", { ascending: false })
        .or(`user_id.eq.${userId},profile_id.eq.${userId}`);

      const { data, error } = await query;
      if (error) throw error;
      return data;
    },
    { revalidateOnFocus: true }
  );

  const saveNote = async (noteData: any, editingId: string | null) => {
    // UI Otimista: Adiciona ou atualiza na hora no cache
    const payload = {
      ...noteData,
      profile_id: noteData.profile_id || noteData.user_id || userId,
      user_id: noteData.user_id || userId
    };
    const tempId = editingId || `temp-${Date.now()}`;
    const optimisticNote = { id: tempId, ...payload, created_at: new Date().toISOString() };

    mutate((currentNotes: any) => {
      if (editingId) {
        return currentNotes?.map((n: any) => n.id === editingId ? optimisticNote : n) || [];
      }
      return [optimisticNote, ...(currentNotes || [])];
    }, false);

    try {
      if (editingId) {
        const { data, error } = await supabase.from("user_notes").update(payload).eq("id", editingId).select().single();
        if (error) throw error;
        mutate(); // Revalida para garantir ID real
        return data;
      } else {
        const data = await insertNote(payload);
        mutate(); // Revalida para garantir ID real
        return data;
      }
    } catch (err) {
      mutate(); // Reverte em caso de erro
      throw err;
    }
  };

  const deleteNote = async (id: string) => {
    const previous = data || [];
    await mutate((currentNotes: any) => currentNotes?.filter((n: any) => n.id !== id) || [], false);
    const { error: deleteError } = await supabase.from("user_notes").delete().eq("id", id);
    if (deleteError) {
      await mutate(previous, false);
      throw deleteError;
    }
  };

  const toggleFavorite = async (id: string, currentState: boolean) => {
    const previous = data || [];
    await mutate((currentNotes: any) => {
      return currentNotes?.map((n: any) => n.id === id ? { ...n, is_favorite: !currentState } : n) || [];
    }, false);
    const { error: updateError } = await supabase.from("user_notes").update({ is_favorite: !currentState }).eq("id", id);
    if (updateError) {
      await mutate(previous, false);
      throw updateError;
    }
  };

  return {
    notes: data || [],
    isLoading: !data && !error,
    saveNote,
    deleteNote,
    toggleFavorite,
    refresh: mutate
  };
}
