import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import { toast } from 'sonner';
import { warRoomEndTime } from '@/lib/war-room-schedule';

export function useWarRoomTimer(roomData: any, userId: string, onExit: () => void) {
  const [remainingTime, setRemainingTime] = useState("");
  const endTime = warRoomEndTime(roomData);

  useEffect(() => {
    if (!roomData?.created_at) return;

    const tInterval = setInterval(async () => {
      const diff = endTime - Date.now();

      if (diff <= 0) {
        setRemainingTime("00:00");
        clearInterval(tInterval);

        if (roomData.status !== 'ended' && roomData.creator_id === userId) {
          try {
            const { data: { session } } = await supabase.auth.getSession();
            const headers: Record<string, string> = { 'Content-Type': 'application/json' };
            if (session?.access_token) {
              headers['Authorization'] = `Bearer ${session.access_token}`;
            }

            fetch('/api/livekit/end-room', {
              method: 'POST',
              headers,
              body: JSON.stringify({ roomId: roomData.id })
            });
          } catch (e) {}

          await supabase.from('rooms').update({
            status: 'ended',
            ended_at: new Date().toISOString()
          }).eq('id', roomData.id);
        }
        
        toast.error("O tempo do clamor acabou! 🙏");
        setTimeout(() => onExit(), 1500);
        
        return;
      }

      const totalSeconds = Math.floor(diff / 1000);
      const hours = Math.floor(totalSeconds / 3600);
      const minutes = Math.floor((totalSeconds % 3600) / 60);
      const seconds = totalSeconds % 60;
      const twoDigits = (value: number) => String(value).padStart(2, '0');
      setRemainingTime(hours > 0
        ? `${twoDigits(hours)}:${twoDigits(minutes)}:${twoDigits(seconds)}`
        : `${twoDigits(minutes)}:${twoDigits(seconds)}`);
    }, 1000);

    return () => clearInterval(tInterval);
  }, [roomData?.id, roomData?.creator_id, roomData?.created_at, roomData?.status, endTime, userId, onExit]);

  return remainingTime;
}
