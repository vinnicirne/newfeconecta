import { AccessToken } from "livekit-server-sdk";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth-server";
import { warRoomMediaName, warRoomMediaPermissions, warRoomServices } from "@/lib/war-room-server";
import { warRoomPhase, warRoomStart } from "@/lib/war-room-schedule";
import { warRoomProjectionEnabled, warRoomVideoEnabled } from "@/lib/war-room-video";

export async function GET(req: NextRequest) {
  let userId: string;
  try {
    ({ id: userId } = await requireAuth(req));
  } catch {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  const input = z.string().uuid().safeParse(req.nextUrl.searchParams.get("room"));
  if (!input.success) return NextResponse.json({ error: "Sala inválida." }, { status: 400 });
  const roomId = input.data;

  try {
    const { db, apiKey, apiSecret } = warRoomServices();
    const [roomResult, participantResult] = await Promise.all([
      db.from("rooms").select("creator_id, status, created_at, scheduled_at, duration_minutes").eq("id", roomId).maybeSingle(),
      db.from("participants").select("role, restriction").eq("room_id", roomId).eq("user_id", userId).maybeSingle(),
    ]);
    if (roomResult.error || participantResult.error) throw roomResult.error || participantResult.error;
    const room = roomResult.data;
    const serverTime = Date.now();
    const phase = room ? warRoomPhase(room, serverTime) : "ended";
    if (!room || phase === "ended") {
      return NextResponse.json({ error: "Esta sala está indisponível ou foi encerrada." }, { status: 404 });
    }

    const member = participantResult.data;
    const isOrganizer = room.creator_id === userId;
    if (!isOrganizer && (!member || member.restriction === "banned")) {
      const error = member?.restriction === "banned" ? "Você foi banido desta sala."
        : "Seu acesso a esta sala precisa ser autorizado.";
      return NextResponse.json({ error }, { status: 403 });
    }
    if (phase === "scheduled") {
      return NextResponse.json({ error: "A sala ainda não começou.", scheduledAt: warRoomStart(room), serverTime }, { status: 409 });
    }

    const token = new AccessToken(apiKey, apiSecret, {
      identity: userId,
      name: req.nextUrl.searchParams.get("name")?.slice(0, 100) || userId,
      metadata: JSON.stringify({ avatar: req.nextUrl.searchParams.get("avatar")?.slice(0, 600) || "" }),
      ttl: "5m",
    });
    const canSpeak = isOrganizer || (member?.role === "speaker" && !member.restriction);
    const videoEnabled = warRoomVideoEnabled();
    const projectionEnabled = warRoomProjectionEnabled();
    token.addGrant({
      roomJoin: true,
      room: warRoomMediaName(roomId),
      ...warRoomMediaPermissions(canSpeak, projectionEnabled && isOrganizer),
    });
    return NextResponse.json({ token: await token.toJwt(), videoEnabled, projectionEnabled }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Erro ao autenticar o áudio da Sala de Guerra:", error);
    return NextResponse.json({ error: "Não foi possível conectar ao áudio da sala." }, { status: 503 });
  }
}
