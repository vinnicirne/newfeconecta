import { RoomServiceClient } from 'livekit-server-sdk';
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { requireAuth } from '@/lib/auth-server';
import { warRoomMediaName } from '@/lib/war-room-server';

export async function POST(req: NextRequest) {
  let userId: string;
  try {
    ({ id: userId } = await requireAuth(req));
  } catch {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
  }

  try {
    const input = z.object({ roomId: z.string().uuid() }).safeParse(await req.json().catch(() => null));
    if (!input.success) {
      return NextResponse.json({ error: 'Sala inválida.' }, { status: 400 });
    }
    const { roomId } = input.data;

    const apiKey = process.env.LIVEKIT_API_KEY;
    const apiSecret = process.env.LIVEKIT_API_SECRET;
    const host = process.env.NEXT_PUBLIC_LIVEKIT_URL;
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRole = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!apiKey || !apiSecret || !host || !supabaseUrl || !serviceRole) {
      return NextResponse.json({ error: 'Serviço de sala indisponível.' }, { status: 503 });
    }

    const db = createClient(supabaseUrl, serviceRole, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: room, error: roomError } = await db.from('rooms').select('creator_id').eq('id', roomId).maybeSingle();
    if (roomError) throw roomError;
    if (!room) return NextResponse.json({ error: 'Sala não encontrada.' }, { status: 404 });

    if (room.creator_id !== userId) {
      const { data: profile, error } = await db.from('profiles').select('role').eq('id', userId).maybeSingle();
      if (error) throw error;
      if (!profile || !['admin', 'superadmin'].includes(profile.role)) {
        return NextResponse.json({ error: 'Você não pode encerrar esta sala.' }, { status: 403 });
      }
    }

    const roomService = new RoomServiceClient(host, apiKey, apiSecret);

    // Explicitly delete the room in LiveKit to drop all connections and stop billing
    await roomService.deleteRoom(warRoomMediaName(roomId));

    return NextResponse.json({ success: true, message: 'Room deleted from LiveKit' });
  } catch (err) {
    console.error("Failed to delete room in LiveKit:", err);
    return NextResponse.json({ success: false, error: 'Não foi possível desconectar o áudio da sala.' }, { status: 502 });
  }
}
