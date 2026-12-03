import { ServerError } from "livekit-server-sdk";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth-server";
import { warRoomMediaName, warRoomMediaPermissions, warRoomServices } from "@/lib/war-room-server";

const moderationInput = z.object({
  roomId: z.string().uuid(),
  userId: z.string().uuid(),
  requestId: z.string().uuid().optional(),
  action: z.enum(["approve", "deny", "revoke", "block", "unblock", "ban"]),
});

export async function POST(req: Request) {
  let organizerId: string;
  try {
    ({ id: organizerId } = await requireAuth(req));
  } catch {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  const input = moderationInput.safeParse(await req.json().catch(() => null));
  if (!input.success) return NextResponse.json({ error: "Ação inválida." }, { status: 400 });
  const { roomId, userId, requestId, action } = input.data;

  try {
    const { db, liveKit } = warRoomServices();
    const { error } = await db.rpc("moderate_war_room", {
      p_room_id: roomId,
      p_organizer: organizerId,
      p_user_id: userId,
      p_action: action,
      p_request_id: requestId ?? null,
    });
    if (error) {
      if (error.code === "42501") return NextResponse.json({ error: "Só o anfitrião pode moderar a sala." }, { status: 403 });
      if (error.code === "22023" || error.code === "P0002") {
        return NextResponse.json({ error: "O participante ou pedido não está disponível para essa ação." }, { status: 409 });
      }
      throw error;
    }

    if (action === "deny" || action === "unblock") return NextResponse.json({ success: true });
    const readMember = () => db.from("participants").select("role, restriction").eq("room_id", roomId).eq("user_id", userId).single();
    let member = await readMember();
    const mediaRoom = warRoomMediaName(roomId);
    for (let attempts = 0; attempts < 3; attempts++) {
      if (member.error || !member.data) break;
      try {
        if (member.data.restriction === "banned") {
          await liveKit.removeParticipant(mediaRoom, userId, { revokeTokenTs: BigInt(Math.floor(Date.now() / 1000) + 1) });
        } else {
          await liveKit.updateParticipant(mediaRoom, userId, { permission: warRoomMediaPermissions(member.data.role === "speaker" && !member.data.restriction) });
        }
      } catch (error) {
        // An offline participant will receive the current permissions when requesting a token.
        if (!(error instanceof ServerError) || error.status !== 404) {
          console.error("Erro ao sincronizar a moderação com o LiveKit:", error);
          break;
        }
      }
      const latest = await readMember();
      if (!latest.error && latest.data?.role === member.data.role && latest.data?.restriction === member.data.restriction) {
        return NextResponse.json({ success: true });
      }
      member = latest;
    }

    return NextResponse.json({
      success: false,
      error: "A decisão foi registrada, mas o áudio ainda não confirmou a alteração. Tente sincronizar novamente.",
    }, { status: 502 });
  } catch (error) {
    console.error("Erro na moderação da Sala de Guerra:", error);
    return NextResponse.json({ error: "Não foi possível concluir a moderação." }, { status: 503 });
  }
}
