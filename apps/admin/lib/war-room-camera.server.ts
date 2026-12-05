import { ServerError, TrackSource } from "livekit-server-sdk";
import { warRoomMediaName, warRoomMediaPermissions, warRoomServices } from "./war-room-server";

type Services = ReturnType<typeof warRoomServices>;
export type CameraBudget = {
  decision: string;
  remainingMs: number;
  leaseMs: number;
  leaseId: string | null;
  revoke: boolean;
  canExtend: boolean;
};

export async function transitionCamera(
  services: Services, roomId: string, hostId: string, action: string, leaseId: string | null,
): Promise<CameraBudget> {
  const { data, error } = await services.db.rpc("war_room_camera_transition", {
    p_room: roomId, p_host: hostId, p_action: action, p_lease: leaseId,
  });
  if (error) throw error;
  return data;
}

export async function denyCamera(services: Services, roomId: string, hostId: string) {
  try {
    await services.liveKit.updateParticipant(warRoomMediaName(roomId), hostId, {
      permission: warRoomMediaPermissions(true, true, false),
    });
  } catch (error) {
    if (!(error instanceof ServerError) || error.status !== 404) throw error;
  }
}

export async function reconcileCamera(
  services: Services, roomId: string, hostId: string, state: CameraBudget,
) {
  if (!state.revoke || !state.leaseId) return state;
  await denyCamera(services, roomId, hostId);
  const result = await transitionCamera(services, roomId, hostId, "ack", state.leaseId);
  return { ...result, decision: state.decision };
}

export async function allowCamera(services: Services, roomId: string, hostId: string, renew: boolean) {
  const room = warRoomMediaName(roomId);
  if (renew) {
    const participant = await services.liveKit.getParticipant(room, hostId);
    if (participant.permission?.canPublishSources.includes(TrackSource.CAMERA)) return;
  }
  await services.liveKit.updateParticipant(room, hostId, {
    permission: warRoomMediaPermissions(true, true, true),
  });
}
