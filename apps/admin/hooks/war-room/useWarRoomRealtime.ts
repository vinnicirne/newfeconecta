import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import { toast } from 'sonner';
import { readBibleProjection, type BibleProjection } from '@/lib/bible-projection';

export type WarRoomRole = 'creator' | 'admin' | 'listener' | 'speaker' | 'none';

export function useWarRoomRealtime(
  roomData: any, user: any, onExit: () => void, onExitEndedRoom: () => void,
  onCoverChange: (path: string | null) => void,
  onProjectionChange: (passage: BibleProjection | null, revision: number) => void
) {
  const [myRole, setMyRole] = useState<WarRoomRole>(roomData?.creator_id === user?.id ? 'creator' : 'none');
  const [dbParticipants, setDbParticipants] = useState<any[]>([]);
  const [pendingRequests, setPendingRequests] = useState<any[]>([]);
  const [hasPendingRequest, setHasPendingRequest] = useState(false);
  const [speechBlocked, setSpeechBlocked] = useState(false);
  const supportsBibleProjection = roomData && 'bible_projection' in roomData;

  useEffect(() => {
    if (!roomData?.id) return;
    const isLeader = roomData.creator_id === user.id;
    let active = true;
    let requestFetch = 0;

    const refreshPendingRequests = async () => {
      if (!isLeader) return;
      const sequence = ++requestFetch;
      const { data } = await supabase.from('requests')
        .select('*, profiles:profiles!requests_user_id_fkey(full_name, avatar_url)')
        .eq('room_id', roomData.id)
        .eq('status', 'pending')
        .order('created_at');
      if (active && data && sequence === requestFetch) setPendingRequests(data);
    };

    const setupUserRole = async () => {
      if (!roomData?.id) return;

      if (isLeader) {
        await supabase.from('participants').upsert(
          { room_id: roomData.id, user_id: user.id, role: 'creator' },
          { onConflict: 'room_id,user_id' }
        );
        setMyRole('creator');
      } else {
        const { data: p } = await supabase.from('participants')
          .select('role, restriction')
          .eq('room_id', roomData.id)
          .eq('user_id', user.id)
          .maybeSingle();

        if (!active) return;
        if (p?.restriction === "banned") {
          toast.error("Você foi banido desta sala.");
          onExit();
          return;
        }
        if (p) {
          setSpeechBlocked(p.restriction === "blocked");
          setMyRole(p.role as WarRoomRole);
        } else {
          await supabase.from('participants').insert({
            room_id: roomData.id,
            user_id: user.id,
            role: 'listener'
          });
          setMyRole('listener');
        }

        const { data: ownRequests } = await supabase.from('requests')
          .select('id')
          .eq('room_id', roomData.id)
          .eq('user_id', user.id)
          .eq('status', 'pending')
          .limit(1);
        if (active && ownRequests) setHasPendingRequest(ownRequests.length > 0);
      }

    };
    setupUserRole();
    void refreshPendingRequests();
    const requestRefreshInterval = isLeader ? setInterval(refreshPendingRequests, 60_000) : null;

    const fetchDBMembers = async () => {
      const { data } = await supabase.from('participants')
        .select('*, profiles:profiles!participants_user_id_fkey(full_name, avatar_url)')
        .eq('room_id', roomData.id);
      if (active && data) {
        setDbParticipants(data);
        const me = data.find(p => p.user_id === user.id);
        if (me?.restriction === "banned") {
          toast.error("Você foi banido desta sala.");
          onExit();
          return;
        }
        if (me) {
          setMyRole(me.role as WarRoomRole);
          setSpeechBlocked(me.restriction === "blocked");
        }
      }
    };
    fetchDBMembers();

    const sc = supabase.channel(`war-room-control-${roomData.id}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'rooms', filter: `id=eq.${roomData.id}` }, (p) => {
        if (typeof p.new.cover_path === 'string' || p.new.cover_path === null) {
          onCoverChange(p.new.cover_path);
        }
        if ('bible_projection' in p.new && typeof p.new.bible_projection_revision === 'number') {
          onProjectionChange(readBibleProjection(p.new.bible_projection), p.new.bible_projection_revision);
        }
        if (p.new.status === 'ended') {
          toast.info("A sala foi encerrada.");
          onExitEndedRoom();
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'participants', filter: `room_id=eq.${roomData.id}` }, fetchDBMembers)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'requests', filter: `room_id=eq.${roomData.id}` }, (p) => {
        void refreshPendingRequests();
        if ('user_id' in p.new && p.new.user_id === user.id) {
          setHasPendingRequest(p.new.status === 'pending');
          if (p.new.status === 'approved') {
            setMyRole('speaker');
            toast.success("Palavra liberada. Toque no microfone para falar.");
          }
        }
      }).subscribe(async status => {
        if (status !== 'SUBSCRIBED') return;
        void fetchDBMembers();
        void refreshPendingRequests();
        if (!supportsBibleProjection) return;
        // Catch changes between loading the room and subscribing or reconnecting.
        const { data, error } = await supabase.from('rooms').select('bible_projection, bible_projection_revision').eq('id', roomData.id).single();
        if (active && !error && data) {
          onProjectionChange(readBibleProjection(data.bible_projection), data.bible_projection_revision);
        }
      });

    return () => {
      active = false;
      if (requestRefreshInterval !== null) clearInterval(requestRefreshInterval);
      supabase.removeChannel(sc);
    };
  }, [roomData?.id, roomData?.status, user.id, roomData?.creator_id, onExit, onExitEndedRoom, onCoverChange, onProjectionChange, supportsBibleProjection]);

  return { myRole, setMyRole, dbParticipants, pendingRequests, setPendingRequests, hasPendingRequest, setHasPendingRequest, speechBlocked };
}
