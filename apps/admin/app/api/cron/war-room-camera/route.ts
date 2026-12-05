import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { reconcileCamera, transitionCamera } from "@/lib/war-room-camera.server";
import { warRoomServices } from "@/lib/war-room-server";

export async function POST(request: Request) {
  const secret = process.env.WAR_ROOM_CAMERA_CRON_SECRET;
  const supplied = Buffer.from(request.headers.get("authorization") || "");
  const expected = Buffer.from(secret ? `Bearer ${secret}` : "");
  if (!secret || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  try {
    const services = warRoomServices();
    const { data, error } = await services.db.from("war_room_camera_budget")
      .select("room_id, rooms!inner(creator_id)")
      .lte("expires_at", new Date().toISOString()).order("expires_at").limit(20);
    if (error) throw error;

    let failures = 0;
    for (const row of data) {
      const room = Array.isArray(row.rooms) ? row.rooms[0] : row.rooms;
      if (!room?.creator_id) continue;
      try {
        const state = await transitionCamera(services, row.room_id, room.creator_id, "status", null);
        await reconcileCamera(services, row.room_id, room.creator_id, state);
      } catch (error) {
        failures++;
        console.error("Falha ao revogar câmera expirada:", error);
      }
    }
    return NextResponse.json({ scanned: data.length, failures }, { status: failures ? 502 : 200 });
  } catch (error) {
    console.error("Falha ao verificar câmeras expiradas:", error);
    return NextResponse.json({ error: "Não foi possível verificar câmeras expiradas." }, { status: 503 });
  }
}
