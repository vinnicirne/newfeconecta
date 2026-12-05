import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth-server";
import { allowCamera, denyCamera, reconcileCamera, transitionCamera } from "@/lib/war-room-camera.server";
import { warRoomServices } from "@/lib/war-room-server";
import { warRoomVideoEnabled } from "@/lib/war-room-video";

const cameraInput = z.object({
  roomId: z.string().uuid(),
  leaseId: z.string().uuid(),
  action: z.enum(["status", "start", "renew", "stop", "extend"]),
});

export async function POST(request: Request) {
  if (!warRoomVideoEnabled()) return NextResponse.json({ error: "A câmera está indisponível." }, { status: 404 });
  let hostId: string;
  try {
    ({ id: hostId } = await requireAuth(request));
  } catch {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  const input = cameraInput.safeParse(await request.json().catch(() => null));
  if (!input.success) return NextResponse.json({ error: "Solicitação de câmera inválida." }, { status: 400 });
  const { roomId, leaseId, action } = input.data;

  try {
    const services = warRoomServices();
    const initial = await transitionCamera(services, roomId, hostId, action, leaseId);
    if (initial.decision === "forbidden") return NextResponse.json({ error: "Só o anfitrião pode controlar a câmera." }, { status: 403 });
    const state = await reconcileCamera(services, roomId, hostId, initial);
    if (state.decision === "active") {
      try {
        await allowCamera(services, roomId, hostId, action === "renew");
      } catch (error) {
        const paused = await transitionCamera(services, roomId, hostId, "stop", leaseId);
        await reconcileCamera(services, roomId, hostId, paused);
        throw error;
      }
      const latest = await transitionCamera(services, roomId, hostId, "status", leaseId);
      if (latest.leaseId !== leaseId || latest.revoke || latest.leaseMs === 0) {
        if (!latest.leaseId) await denyCamera(services, roomId, hostId);
        else await reconcileCamera(services, roomId, hostId, latest);
        return NextResponse.json({ ...latest, decision: "paused" }, { status: 409 });
      }
      return NextResponse.json({ ...latest, decision: "active" }, { headers: { "Cache-Control": "no-store" } });
    }
    return NextResponse.json(state, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Falha ao sincronizar o tempo de câmera:", error);
    return NextResponse.json({ error: "Não foi possível confirmar o tempo da câmera. Tente novamente." }, { status: 503 });
  }
}
