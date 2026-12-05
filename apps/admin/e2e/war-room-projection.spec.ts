import { expect, test, type Page, type WebSocketRoute } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import { RoomServiceClient } from "livekit-server-sdk";
import { warRoomMediaPermissions } from "../lib/war-room-server";
import { dirname, join } from "node:path";

const roomId = randomUUID();
const mockPort = Number(process.env.FECONECTA_WAR_ROOM_MOCK_PORT ?? 54328);
const hostId = "22222222-2222-4222-8222-222222222222";
const listenerId = "33333333-3333-4333-8333-333333333333";
const inviteeId = "44444444-4444-4444-8444-444444444444";
const topic = `realtime:war-room-control-${roomId}`;
const inviteTopic = `realtime:internal-notifications-${listenerId}`;
const verse = "No princípio, Deus criou os céus e a terra.";
const nextVerse = "A terra era sem forma e vazia.";

function twoPagePdf() {
  const first = "1 0 0 rg 0 0 400 225 re f";
  const second = "0 0 1 rg 0 0 225 400 re f";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R 5 0 R] /Count 2 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 225] /Contents 4 0 R >>",
    `<< /Length ${first.length} >>\nstream\n${first}\nendstream`,
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 225 400] /Contents 6 0 R >>",
    `<< /Length ${second.length} >>\nstream\n${second}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = pdf.length;
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset.toString().padStart(10, "0") + " 00000 n \n";
  });
  const xref = pdf.length;
  pdf += `xref\n0 7\n0000000000 65535 f \n${offsets.join("")}trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf);
}
const mediaIntegration = process.env.FECONECTA_WAR_ROOM_VIDEO === "1";
const interactivePreview = mediaIntegration && process.env.FECONECTA_WAR_ROOM_PREVIEW === "1";
const mobilePreview = interactivePreview && process.env.FECONECTA_WAR_ROOM_PREVIEW_MOBILE === "1";
const mobileWidth = 390;
let testSupabase: Server | undefined;
let testLiveKit: RoomServiceClient | undefined;
const mediaRoomName = `war-room-${roomId}`;

test.afterEach(async () => {
  if (testSupabase) await new Promise<void>(resolve => { testSupabase?.close(() => resolve()); });
  if (testLiveKit) {
    const [room] = await testLiveKit.listRooms([mediaRoomName]);
    if (room) await testLiveKit.deleteRoom(mediaRoomName);
  }
});

test("controles móveis da sala, envio de chat e projeção sincronizada", async ({ page, browser, baseURL }) => {
  test.setTimeout(180000);
  const subscribers = new Map<WebSocketRoute, { joinRef: string; id: number }>();
  const chatSubscribers = new Map<WebSocketRoute, { joinRef: string; id: number }>();
  const chatTopic = `realtime:room_chat_${roomId}`;
  const inviteSubscribers = new Map<WebSocketRoute, { joinRef: string; id: number }>();
  let chatAttempts = 0;
  let projectionAttempts = 0;
  let sentInvites = 0;
  let speechRequest: { id: string; user_id: string; status: string; profiles: { full_name: string } } | undefined;
  const listenerMember = {
    id: "listener-member",
    user_id: listenerId,
    role: "listener",
    restriction: null as "blocked" | "banned" | null,
    profiles: { full_name: "Ouvinte de teste" },
  };
  const room = {
    id: roomId,
    name: "Sala de teste",
    creator_id: hostId,
    visibility: "private",
    status: "active",
    created_at: new Date().toISOString(),
    duration_minutes: interactivePreview ? 15 : 60,
    bible_projection: null as { reference: string; text: string } | null,
    bible_projection_revision: 0,
  };

  const previewCameraSeconds = Number(process.env.FECONECTA_WAR_ROOM_PREVIEW_CAMERA_SECONDS);
  let cameraRemaining = interactivePreview && Number.isInteger(previewCameraSeconds) && previewCameraSeconds > 0 && previewCameraSeconds < 900
    ? previewCameraSeconds * 1000
    : 900_000;
  let cameraStartedAt = 0;
  let cameraDeadline = 0;
  let cameraLease: string | null = null;
  let cameraRevoke = false;
  let previewStarted = false;

  if (mediaIntegration) {
    testSupabase = createServer((request, response) => {
      const url = new URL(request.url || "/", `http://127.0.0.1:${mockPort}`);
      const userId = request.headers.authorization?.replace("Bearer test-room-token-", "");
      response.setHeader("Content-Type", "application/json");
      if (url.pathname === "/auth/v1/user" && [hostId, listenerId].includes(userId || "")) {
        response.end(JSON.stringify({ id: userId, app_metadata: {}, user_metadata: {} }));
      } else if (url.pathname === "/rest/v1/rpc/war_room_camera_transition") {
        let body = "";
        request.on("data", chunk => { body += chunk; });
        request.on("end", () => {
          const args = JSON.parse(body);
          const now = Date.now();
          let decision = "status";
          if (args.p_host !== hostId || args.p_room !== roomId) {
            response.end(JSON.stringify({ decision: "forbidden" }));
            return;
          }
          if (cameraStartedAt && (now >= cameraDeadline || args.p_action === "stop")) {
            cameraRemaining = Math.max(0, cameraRemaining - Math.min(now, cameraDeadline) + cameraStartedAt);
            cameraStartedAt = 0;
            cameraRevoke = true;
          }
          if (args.p_action === "ack") {
            cameraRevoke = false;
            cameraLease = null;
          }
          if (["start", "renew"].includes(args.p_action) && cameraRemaining > 0 && !cameraRevoke) {
            cameraStartedAt ||= now;
            cameraDeadline = Math.min(cameraStartedAt + cameraRemaining, now + 80_000);
            cameraLease = args.p_lease;
            decision = "active";
          }
          response.end(JSON.stringify({
            decision, revoke: cameraRevoke, leaseId: cameraLease, canExtend: false,
            remainingMs: Math.max(0, cameraRemaining - (cameraStartedAt ? now - cameraStartedAt : 0)),
            leaseMs: cameraStartedAt ? Math.max(0, cameraDeadline - now) : 0,
          }));
        });
      } else if (url.pathname === "/rest/v1/rooms") {
        response.end(JSON.stringify([room]));
      } else if (url.pathname === "/rest/v1/participants") {
        const participant = url.searchParams.get("user_id") === `eq.${hostId}`
          ? { role: "creator", restriction: null }
          : listenerMember;
        response.end(JSON.stringify([participant]));
      } else {
        response.end("[]");
      }
    });
    const server = testSupabase;
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(mockPort, "127.0.0.1", resolve);
    });
    testLiveKit = new RoomServiceClient("http://127.0.0.1:7880", "video_lab", "local-video-lab-only-0123456789abcdef");
    await testLiveKit.createRoom({ name: mediaRoomName });
  }

  function publishRoomUpdate() {
    for (const [socket, { joinRef, id }] of subscribers) {
      socket.send(JSON.stringify([joinRef, null, topic, "postgres_changes", {
        ids: [id],
        data: {
          schema: "public",
          table: "rooms",
          type: "UPDATE",
          columns: [
            { name: "bible_projection", type: "jsonb" },
            { name: "bible_projection_revision", type: "int4" },
          ],
          record: room,
          old_record: {},
        },
      }]));
    }
  }

  const inviteNotification = {
    id: "55555555-5555-4555-8555-555555555555",
    sender_id: hostId,
    type: "room_invite",
    title: "Convite para a Sala de Guerra",
    content: "Você foi convidado para a Sala de teste.",
    metadata: { room_id: roomId },
    is_read: false,
  };

  function publishInvite() {
    for (const [socket, { joinRef, id }] of inviteSubscribers) {
      socket.send(JSON.stringify([joinRef, null, inviteTopic, "postgres_changes", {
        ids: [id],
        data: {
          schema: "public",
          table: "notifications",
          type: "INSERT",
          columns: [{ name: "metadata", type: "jsonb" }],
          record: inviteNotification,
        },
      }]));
    }
  }

  async function openRoom(tab: Page, userId: string) {
    const fullName = interactivePreview ? (userId === hostId ? "Organizador de teste" : "Participante de teste") : "Pessoa de Teste";
    const profile = {
      id: userId, username: "projection_test", full_name: fullName, accepted_terms: true, is_verified: false,
    };
    if (interactivePreview) {
      const cdp = await tab.context().newCDPSession(tab);
      try {
        const { windowId } = await cdp.send("Browser.getWindowForTarget");
        const workArea = await tab.evaluate(() => {
          const screen = window.screen as Screen & { availLeft?: number; availTop?: number };
          return {
            left: screen.availLeft ?? 0, top: screen.availTop ?? 0,
            width: screen.availWidth, height: screen.availHeight,
          };
        });
        const width = Math.min(500, Math.floor((workArea.width - 24) / 2));
        const offset = Math.max(0, Math.floor((workArea.width - 2 * width - 8) / 2));
        await cdp.send("Browser.setWindowBounds", { windowId, bounds: { windowState: "normal" } });
        await cdp.send("Browser.setWindowBounds", {
          windowId,
          bounds: {
            left: workArea.left + offset + (userId === hostId ? 0 : width + 8),
            top: workArea.top + 4,
            width,
            height: workArea.height - 8,
          },
        });
        await tab.waitForFunction(height => window.outerHeight <= height, workArea.height);
        if (mobilePreview) {
          const height = await tab.evaluate(() => window.innerHeight);
          await cdp.send("Emulation.setDeviceMetricsOverride", { mobile: true, width: mobileWidth, height, deviceScaleFactor: 1 });
          await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
        }
      } finally {
        if (!mobilePreview) await cdp.detach();
      }
    } else {
      await tab.setViewportSize({ width: 375, height: 812 });
    }
    await tab.addInitScript(account => {
      localStorage.setItem("feconecta_onboard_v1_seen", "true");
      localStorage.setItem("fc-auth-token", JSON.stringify({
        access_token: `test-room-token-${account.id}`,
        refresh_token: "test-refresh-token",
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        user: account,
      }));
    }, profile);
    await tab.route("**/auth/v1/user", route => route.fulfill({ json: profile }));
    if (!mediaIntegration) {
      await tab.route("**/api/livekit/token?*", route => route.fulfill({ json: { token: "test-livekit-token" } }));
      await tab.routeWebSocket(/\/rtc(?:\?|\/|$)/, socket => { socket.close(); });
      await tab.route("**/rtc/validate**", route => route.fulfill({ status: 401 }));
    }
    await tab.route("**/api/livekit/moderate", async route => {
      expect(userId).toBe(hostId);
      const action = route.request().postDataJSON();
      expect(action).toMatchObject({ roomId, userId: listenerId });
      if (action.action === "approve" || action.action === "deny") {
        expect(action.requestId).toBe(speechRequest?.id);
        if (speechRequest) speechRequest.status = action.action === "approve" ? "approved" : "denied";
      }
      switch (action.action) {
        case "approve": listenerMember.role = "speaker"; break;
        case "revoke": listenerMember.role = "listener"; break;
        case "block": listenerMember.role = "listener"; listenerMember.restriction = "blocked"; break;
        case "unblock": listenerMember.restriction = null; break;
        case "ban": listenerMember.role = "listener"; listenerMember.restriction = "banned"; break;
        case "deny": break;
        default: throw new Error("Ação de moderação desconhecida.");
      }
      if (testLiveKit) {
        if (listenerMember.restriction === "banned") {
          await testLiveKit.removeParticipant(mediaRoomName, listenerId);
        } else {
          const canSpeak = listenerMember.role === "speaker" && !listenerMember.restriction;
          await testLiveKit.updateParticipant(mediaRoomName, listenerId, { permission: warRoomMediaPermissions(canSpeak) });
        }
      }
      for (const [socket, { joinRef }] of subscribers) {
        socket.send(JSON.stringify([joinRef, null, topic, "postgres_changes", {
          ids: [2],
          data: { schema: "public", table: "participants", type: "UPDATE", columns: [], record: listenerMember },
        }]));
        if (action.action === "approve" || action.action === "deny") {
          socket.send(JSON.stringify([joinRef, null, topic, "postgres_changes", {
            ids: [3],
            data: { schema: "public", table: "requests", type: "UPDATE", columns: [], record: speechRequest },
          }]));
        }
      }
      await route.fulfill({ json: { success: true } });
    });
    if (!interactivePreview) {
      await tab.route("**/bible/nvi.json", route => route.fulfill({
        json: [{ abbrev: "gn", chapters: [[verse, nextVerse], ["Assim foram acabados os céus e a terra."]] }, { abbrev: "ex", chapters: [["São estes os nomes dos filhos de Israel."]] }],
      }));
      await tab.route("**/bible/acf.json", route => route.fulfill({
        json: [{ abbrev: "ex", chapters: [["Estes, pois, são os nomes."]] }],
      }));
    }
    await tab.route("**/rest/v1/**", route => {
      const request = route.request();
      const url = new URL(request.url());
      const table = url.pathname.split("/").pop();
      const single = request.headers().accept?.includes("vnd.pgrst.object");
      if (table === "profiles" && url.searchParams.has("username")) {
        return route.fulfill({ json: [{ id: inviteeId, username: "pessoa_convidada", avatar_url: null }] });
      }
      if (table === "profiles") return route.fulfill({ json: single ? profile : [profile] });
      if (table === "notifications" && url.searchParams.has("id")) {
        return route.fulfill({ json: single ? inviteNotification : [inviteNotification] });
      }
      if (table === "participants") {
        const members = [{ id: "host-member", user_id: hostId, role: "creator", restriction: null, profiles: profile }, listenerMember];
        if (sentInvites > 0) {
          members.push({ id: "invited-member", user_id: inviteeId, role: "listener", restriction: null, profiles: { full_name: "Pessoa convidada" } });
        }
        const userFilter = url.searchParams.get("user_id");
        const matchingMembers = userFilter ? members.filter(member => userFilter === `eq.${member.user_id}`) : members;
        return route.fulfill({ json: single ? matchingMembers[0] ?? null : matchingMembers });
      }
      if (table === "invite_war_room_participants") {
        expect(request.postDataJSON()).toEqual({ p_room_id: roomId, p_user_ids: [inviteeId] });
        sentInvites++;
        publishInvite();
        return route.fulfill({ json: 1 });
      }
      if (table === "messages" && request.method() === "POST") {
        chatAttempts++;
        if (!interactivePreview && chatAttempts === 1) return route.fulfill({ status: 400, json: { message: "Falha simulada" } });
        const record = { ...request.postDataJSON(), id: `message-${chatAttempts}`, created_at: new Date().toISOString(), profiles: profile };
        for (const [socket, { joinRef, id }] of chatSubscribers) {
          socket.send(JSON.stringify([joinRef, null, chatTopic, "postgres_changes", {
            ids: [id],
            data: { schema: "public", table: "messages", type: "INSERT", columns: [], record },
          }]));
        }
        return route.fulfill({
          status: 201,
          json: record,
        });
      }
      if (table === "requests") {
        if (request.method() === "POST") {
          speechRequest = { id: "speech-request", user_id: listenerId, status: "pending", profiles: { full_name: "Ouvinte de teste" } };
          for (const [socket, { joinRef }] of subscribers) {
            socket.send(JSON.stringify([joinRef, null, topic, "postgres_changes", {
              ids: [3],
              data: { schema: "public", table: "requests", type: "INSERT", columns: [], record: speechRequest },
            }]));
          }
          return route.fulfill({ status: 201 });
        }
        return route.fulfill({ json: speechRequest?.status === "pending" ? [speechRequest] : [] });
      }
      if (table === "rooms") {
        if (interactivePreview && !previewStarted && userId === hostId && request.method() === "GET") {
          previewStarted = true;
          room.created_at = new Date().toISOString();
        }
        if (request.method() === "PATCH") {
          expect(userId).toBe(hostId);
          const update = request.postDataJSON();
          if (update.status === "ended") {
            room.status = "ended";
            publishRoomUpdate();
            return route.fulfill({ json: { id: roomId } });
          }
          if (mediaIntegration && !interactivePreview && ++projectionAttempts === 1) {
            return route.fulfill({ status: 400, json: { message: "Falha simulada da projeção" } });
          }
          room.bible_projection = update.bible_projection;
          room.bible_projection_revision++;
          publishRoomUpdate();
        }
        return route.fulfill({ json: single ? room : [room] });
      }
      return route.fulfill({ json: [] });
    });
    await tab.routeWebSocket(/\/realtime\/v1\/websocket/, socket => {
      socket.onMessage(message => {
        const [joinRef, ref, channel, event, payload] = JSON.parse(message.toString());
        if (event === "access_token") return;
        const bindings = (payload?.config?.postgres_changes ?? []).map((filter: object, index: number) => ({
          ...filter, id: index + 1,
        }));
        if (channel === topic && event === "phx_join") {
          subscribers.set(socket, { joinRef, id: bindings[0].id });
        }
        if (channel === inviteTopic && event === "phx_join") {
          inviteSubscribers.set(socket, { joinRef, id: bindings[0].id });
        }
        if (channel === chatTopic && event === "phx_join") chatSubscribers.set(socket, { joinRef, id: bindings[0].id });
        if (channel === chatTopic && event === "phx_leave") chatSubscribers.delete(socket);
        if (channel === topic && event === "phx_leave") subscribers.delete(socket);
        if (channel === inviteTopic && event === "phx_leave") inviteSubscribers.delete(socket);
        socket.send(JSON.stringify([joinRef, ref, channel, "phx_reply", {
          status: "ok", response: event === "phx_join" ? { postgres_changes: bindings } : {},
        }]));
      });
      socket.onClose(() => {
        subscribers.delete(socket);
        inviteSubscribers.delete(socket);
        chatSubscribers.delete(socket);
      });
    });
    if (mediaIntegration && !interactivePreview && userId === hostId) {
      // The production list only allows secure backends. Admit the loopback fixtures for this test document.
      await tab.route(url => url.origin === baseURL && url.pathname === "/room", async route => {
        if (route.request().resourceType() !== "document") return route.fallback();
        const response = await route.fetch();
        const headers = response.headers();
        headers["content-security-policy"] = headers["content-security-policy"]
          .replace("connect-src 'self'", `connect-src 'self' http://127.0.0.1:${mockPort} ws://127.0.0.1:${mockPort} http://127.0.0.1:7880 ws://127.0.0.1:7880`)
          .replace("upgrade-insecure-requests;", "");
        await route.fulfill({ response, headers });
      });
      // Populate the list cache so closing the room must remove a previously visible entry.
      await tab.goto("/room", { waitUntil: "domcontentloaded" });
      await tab.getByRole("button", { name: /Entrar na sala Sala de teste/ }).click({ timeout: 15_000 });
    } else {
      await tab.goto(`/room/${roomId}`, { waitUntil: "domcontentloaded" });
    }
    await expect(tab.getByRole("heading", { name: "Sala de teste" })).toBeVisible({ timeout: 30000 });
  }

  const listener = await browser.newPage(interactivePreview ? { baseURL, viewport: null } : { baseURL });
  if (mediaIntegration && !interactivePreview) await page.addInitScript(() => {
    const capture = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async options => {
      if (options?.audio) {
        const counts = document.documentElement.dataset;
        counts.microphoneCaptures = String(Number(counts.microphoneCaptures ?? 0) + 1);
        if (typeof options.audio === "object") counts.microphoneFilters = JSON.stringify({
          autoGainControl: options.audio.autoGainControl,
          echoCancellation: options.audio.echoCancellation,
          noiseSuppression: options.audio.noiseSuppression,
        });
      }
      return capture(options);
    };
    class TestCaptureController {
      focusBehavior?: string;

      setFocusBehavior(behavior: string) {
        this.focusBehavior = behavior;
      }
    }
    Object.defineProperty(window, "CaptureController", { configurable: true, value: TestCaptureController });
    navigator.mediaDevices.getDisplayMedia = async options => {
      if (document.documentElement.dataset.screenShareTest !== "enabled") {
        throw new Error("A projeção de arquivos não deve capturar a tela.");
      }
      if (options?.audio || !options?.video) throw new Error("Capture apenas o vídeo.");
      const { controller } = options as DisplayMediaStreamOptions & { controller?: TestCaptureController };
      if (controller?.focusBehavior !== "no-focus-change") throw new Error("Mantenha o foco na Sala de Guerra.");
      const canvas = document.createElement("canvas");
      canvas.width = 640;
      canvas.height = 360;
      const context = canvas.getContext("2d")!;
      function paint() {
        context.fillStyle = "#0070c0";
        context.fillRect(0, 0, canvas.width, canvas.height);
      }
      paint();
      const stream = canvas.captureStream(8);
      const [track] = stream.getVideoTracks();
      const timer = setInterval(() => {
        if (track.readyState === "ended") clearInterval(timer);
        else paint();
      }, 50);
      document.addEventListener("feconecta-test-stop-screen", () => {
        track.stop();
        track.dispatchEvent(new Event("ended"));
      }, { once: true });
      return stream;
    };
  });
  if (!mediaIntegration) await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      document.documentElement.dataset.microphoneRequested = "true";
      throw new DOMException("Microfone bloqueado para o teste.", "NotAllowedError");
    };
  });
  await openRoom(page, hostId);
  await openRoom(listener, listenerId);
  await expect.poll(() => subscribers.size).toBe(2);
  const hostControls = page.getByRole("group", { name: "Controles da sala" });
  const listenerControls = listener.getByRole("group", { name: "Controles da sala" });
  const roomHeader = page.getByRole("banner");
  const hostImage = page.getByRole("group", { name: "Imagem do anfitrião" });
  const listenerImage = listener.getByRole("group", { name: "Imagem do anfitrião" });
  const video = listenerImage.getByRole("region", { name: "Vídeo do organizador" }).locator("video");

  async function checkOrganizerCamera() {
    await expect(hostImage.getByRole("img", { name: "Foto do anfitrião" })).toBeInViewport();
    await expect(listenerImage.getByRole("img", { name: "Foto do anfitrião" })).toBeInViewport();
    const photoPosition = await listenerImage.boundingBox();
    await hostControls.getByRole("button", { name: "Ligar câmera" }).click({ timeout: 30000 });
    for (const image of [hostImage, listenerImage]) {
      const camera = image.getByRole("region", { name: "Vídeo do organizador" }).locator("video");
      await expect(camera).toBeInViewport({ ratio: 0.9 });
      await expect.poll(() => camera.evaluate((element: HTMLVideoElement) => element.videoWidth)).toBeGreaterThan(0);
      await expect(image.getByRole("img", { name: "Foto do anfitrião" })).toHaveCount(0);
    }
    const videoPosition = await listenerImage.boundingBox();
    expect(videoPosition?.width ?? 0).toBeGreaterThan((photoPosition?.width ?? 112) * 1.8);
    expect((videoPosition?.width ?? 0) / (videoPosition?.height ?? 1)).toBeCloseTo(16 / 9, 1);
  }

  async function chooseProjection(name: string) {
    await hostControls.getByRole("button", { name: "Projetar", exact: true }).click();
    await page.getByRole("menu", { name: "Projetar" }).getByRole("menuitem", { name, exact: true }).click();
  }

  async function checkToolbar() {
    await expect(hostControls.getByRole("button", { name: "Ativar microfone" })).toBeInViewport();
    await expect(listenerControls.getByRole("button", { name: "Pedir a palavra" })).toBeInViewport();
    await expect(listenerControls.getByRole("button", { name: "Abrir conversa da sala" })).toBeInViewport();
    await expect(listenerControls.getByRole("button", { name: "Projetar", exact: true })).toHaveCount(0);
    const bounds = await hostControls.boundingBox();
    expect(bounds?.width).toBeGreaterThan(270);
    expect(bounds?.height).toBeLessThan(80);
    const more = hostControls.getByRole("button", { name: "Mais", exact: true });
    await more.click();
    const utilities = page.getByRole("menu", { name: "Mais" });
    for (const name of ["Participantes", "Compartilhar convite", "Testar áudio"]) {
      await expect(utilities.getByRole("menuitem", { name, exact: true })).toBeVisible();
    }
    await page.keyboard.press("Escape");
    await expect(utilities).toHaveCount(0);
    await expect(more).toBeFocused();
    const project = hostControls.getByRole("button", { name: "Projetar", exact: true });
    await project.click();
    const projections = page.getByRole("menu", { name: "Projetar" });
    await expect(projections.getByRole("menuitem", { name: "Projetar Bíblia", exact: true })).toBeVisible();
    if (mediaIntegration) {
      await expect(projections.getByRole("menuitem", { name: "Abrir apresentações", exact: true })).toBeEnabled({ timeout: 30000 });
      await expect(projections.getByRole("menuitem", { name: "Compartilhar tela", exact: true })).toBeVisible();
    }
    await page.keyboard.press("Escape");
    await expect(projections).toHaveCount(0);
  }

  async function checkSlides() {
    const slidesDialog = page.getByRole("dialog", { name: "Apresentações" });
    const hostSlides = page.getByRole("region", { name: "Projeção de slides" });
    const listenerSlides = listener.getByRole("region", { name: "Projeção de slides" });
    const receivedVideo = listenerSlides.locator("video");

    async function expectPixel(x: number, rgb: number[]) {
      await expect.poll(() => receivedVideo.evaluate((video: HTMLVideoElement, fraction) => {
        if (!video.videoWidth || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return null;
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 1;
        const context = canvas.getContext("2d")!;
        context.drawImage(video, Math.floor(video.videoWidth * fraction), video.videoHeight / 2, 1, 1, 0, 0, 1, 1);
        return Array.from(context.getImageData(0, 0, 1, 1).data.slice(0, 3));
      }, x).then(pixel => pixel?.every((channel, index) => Math.abs(channel - rgb[index]) < 38)), {
        timeout: 20000,
      }).toBe(true);
    }

    await chooseProjection("Abrir apresentações");
    await expect(slidesDialog.getByText("1920 × 1080 px (16:9)", { exact: true })).toBeVisible();
    await slidesDialog.getByLabel("Arquivos da apresentação").setInputFiles({
      name: "Discipulado.pdf", mimeType: "application/pdf", buffer: twoPagePdf(),
    });
    await slidesDialog.getByRole("button", { name: "Projetar", exact: true }).click();
    await expect(slidesDialog).toHaveCount(0, { timeout: 30000 });
    await expect(hostSlides.getByText("Slide 1 de 2")).toBeVisible();
    await expect.poll(() => hostSlides.locator("video").evaluate((video: HTMLVideoElement) => video.videoWidth)).toBeGreaterThan(0);
    for (const [tab, projection] of [[page, hostSlides], [listener, listenerSlides]] as const) {
      const avatar = tab.getByRole("group", { name: "Imagem do anfitrião" });
      await expect.poll(async () => {
        const [photo, slide] = await Promise.all([avatar.boundingBox(), projection.boundingBox()]);
        return photo && slide ? slide.y - (photo.y + photo.height) : -1;
      }).toBeGreaterThanOrEqual(0);
    }
    await expect(page.getByRole("region", { name: "Projeção bíblica" })).toHaveCount(0);
    await expect(listener.getByRole("region", { name: "Projeção bíblica" })).toHaveCount(0);
    await expect(listenerSlides.getByRole("button", { name: "Próximo slide" })).toHaveCount(0);
    await expectPixel(0.5, [255, 0, 0]);
    const slideFrame = await receivedVideo.boundingBox();
    expect((slideFrame?.width ?? 0) / (slideFrame?.height ?? 1)).toBeCloseTo(16 / 9, 1);
    await hostSlides.getByRole("button", { name: "Próximo slide" }).click();
    await expect(hostSlides.getByText("Slide 2 de 2")).toBeVisible();
    await expectPixel(0.5, [0, 0, 255]);
    await expectPixel(0.05, [0, 0, 0]);
    await page.evaluate(() => { document.documentElement.dataset.screenShareTest = "enabled"; });
    await chooseProjection("Compartilhar tela");
    const sharedScreen = listener.getByRole("region", { name: "Tela compartilhada" });
    await expect(sharedScreen).toBeVisible();
    await expect(hostSlides).toHaveCount(0);
    await expect(listenerSlides).toHaveCount(0);

    await chooseProjection("Projetar Bíblia");
    const picker = page.getByRole("dialog", { name: "Projetar Bíblia (NVI)" });
    await picker.getByRole("searchbox", { name: "Buscar livro" }).fill("genesis");
    await picker.getByRole("button", { name: "Gênesis", exact: true }).click();
    await picker.getByRole("button", { name: "Capítulo 1", exact: true }).click();
    await picker.getByRole("button", { name: new RegExp(verse) }).click();
    const bible = page.getByRole("region", { name: "Projeção bíblica" });
    await expect(listener.getByRole("region", { name: "Projeção bíblica" })).toBeVisible();
    await expect(sharedScreen).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Parar compartilhamento" })).toHaveCount(0);
    await bible.getByRole("button", { name: "Fechar projeção" }).click();

    await chooseProjection("Abrir apresentações");
    await expect(slidesDialog.getByRole("button", { name: "Projetar", exact: true })).toBeDisabled();
    await slidesDialog.getByLabel("Arquivos da apresentação")
      .setInputFiles(join(dirname(test.info().file), "fixtures", "war-room-slides.pptx"));
    await slidesDialog.getByRole("button", { name: "Projetar", exact: true }).click();
    await expect(slidesDialog).toHaveCount(0, { timeout: 30000 });
    await expectPixel(0.5, [0, 200, 0]);
    await hostSlides.getByRole("button", { name: "Fechar slides" }).click();
    await expect(listenerSlides).toHaveCount(0);

    await chooseProjection("Abrir apresentações");
    const yellowImage = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 160;
      canvas.height = 90;
      const context = canvas.getContext("2d")!;
      context.fillStyle = "#ffdd00";
      context.fillRect(0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/png").split(",")[1];
    });
    await slidesDialog.getByLabel("Arquivos da apresentação").setInputFiles({
      name: "Aula.png", mimeType: "image/png", buffer: Buffer.from(yellowImage, "base64"),
    });
    await slidesDialog.getByRole("button", { name: "Projetar", exact: true }).click();
    await expect(slidesDialog).toHaveCount(0, { timeout: 30000 });
    await expectPixel(0.5, [255, 221, 0]);
    await hostSlides.getByRole("button", { name: "Fechar slides" }).click();
    await expect(listenerSlides).toHaveCount(0);
  }

  async function checkScreenShare() {
    const screen = listener.getByRole("region", { name: "Tela compartilhada" });
    const video = screen.locator("video");
    const stop = page.getByRole("button", { name: "Parar compartilhamento" });

    await page.evaluate(() => { document.documentElement.dataset.screenShareTest = "enabled"; });
    await chooseProjection("Compartilhar tela");
    await expect(stop).toBeInViewport();
    await expect(screen).toBeVisible();
    await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.videoWidth)).toBeGreaterThan(0);
    await expect(listener.getByRole("button", { name: "Parar compartilhamento" })).toHaveCount(0);

    await stop.click();
    await expect(screen).toHaveCount(0);
    await expect(stop).toHaveCount(0);

    await chooseProjection("Compartilhar tela");
    await expect(screen).toBeVisible();
    await page.evaluate(() => document.dispatchEvent(new Event("feconecta-test-stop-screen")));
    await expect(screen).toHaveCount(0);
    await expect(stop).toHaveCount(0);
  }

  await checkToolbar();

  if (interactivePreview) {
    for (const [tab, controls, profile] of [[page, hostControls, "organizador"], [listener, listenerControls, "participante"]] as const) {
      await expect(controls).toBeInViewport({ ratio: 1 });
      const viewport = await tab.evaluate(() => ({
        width: window.innerWidth, height: window.innerHeight, touch: navigator.maxTouchPoints,
      }));
      if (mobilePreview) {
        expect(viewport.width).toBe(mobileWidth);
        expect(viewport.touch).toBeGreaterThan(0);
      }
      await tab.screenshot({ path: test.info().outputPath(`${profile}.png`) });
      console.info(`Controles do ${profile} visíveis na área de ${viewport.width} × ${viewport.height} px.`);
    }
    await expect(hostControls.getByRole("button", { name: "Ligar câmera" })).toBeEnabled({ timeout: 30000 });
    await expect(listener.getByRole("banner").getByRole("button", { name: "2 online" })).toBeVisible({ timeout: 30000 });
    await expect(page.getByRole("banner").getByText("Privada", { exact: true })).toBeVisible();
    await expect.poll(async () => (await testLiveKit?.getParticipant(mediaRoomName, listenerId))?.permission?.canPublish).toBe(false);
    console.info("Sala privada pronta. Conta gratuita: 15 minutos. O participante começa com a publicação de áudio bloqueada.");
    await Promise.all([
      page.evaluate(mobile => { document.title = `Sala de Guerra${mobile ? " Mobile" : ""} · Organizador`; }, mobilePreview),
      listener.evaluate(mobile => { document.title = `Sala de Guerra${mobile ? " Mobile" : ""} · Participante`; }, mobilePreview),
    ]);
    const cameraAvailable = await page.evaluate(async () =>
      (await navigator.mediaDevices.enumerateDevices()).some(device => device.kind === "videoinput"),
    );
    console.info(`Preview real aberto nas duas janelas. Câmera detectada pelo navegador: ${cameraAvailable ? "sim" : "não"}.`);
    void Promise.all([page, listener].map(tab => tab.waitForFunction(() => {
      const camera = document.querySelector<HTMLVideoElement>('[aria-label="Vídeo do organizador"] video');
      return camera && camera.videoWidth > 0 && camera.currentTime > 0;
    }, undefined, { timeout: 0 }))).then(() => {
      console.info("Imagem da câmera recebida nas duas janelas.");
    }).catch(() => {});
    test.setTimeout(0);
    await Promise.all([page, listener].map(tab => tab.isClosed() ? undefined : tab.waitForEvent("close", { timeout: 0 })));
    return;
  }
  if (mediaIntegration) {
    const hasLiveAudio = () => listener.locator("audio").evaluateAll(elements => elements.some(element =>
      element instanceof HTMLAudioElement && element.srcObject instanceof MediaStream
      && element.srcObject.getAudioTracks().some(track => track.readyState === "live"),
    ));
    await expect(listenerControls.getByRole("button", { name: "Ligar câmera" })).toHaveCount(0);
    await expect(video).toHaveCount(0);
    await checkOrganizerCamera();
    await page.getByRole("region", { name: "Aviso do microfone do anfitrião" }).getByRole("button", { name: "Ligar microfone" }).click();
    await expect.poll(hasLiveAudio).toBe(true);
    const microphoneCaptures = await page.locator("html").getAttribute("data-microphone-captures");
    expect(Number(microphoneCaptures)).toBeGreaterThan(0);
    const more = hostControls.getByRole("button", { name: "Mais" });
    await more.click();
    await page.getByRole("menuitem", { name: "Testar áudio" }).click();
    const audioTest = page.getByRole("dialog", { name: "Calibrando Voz" });
    await audioTest.getByRole("button", { name: "Gravar teste" }).click();
    await audioTest.getByRole("button", { name: "Ouvir gravação" }).click();
    await expect.poll(() => audioTest.locator("audio").evaluate((audio: HTMLAudioElement) => audio.currentTime)).toBeGreaterThan(0);
    await expect(page.locator("html")).toHaveAttribute("data-microphone-captures", microphoneCaptures!);
    const restart = audioTest.getByRole("button", { name: "Reiniciar microfone sem filtros" });
    await restart.click();
    await expect(page.locator("html")).toHaveAttribute("data-microphone-captures", String(Number(microphoneCaptures) + 1));
    await expect(page.locator("html")).toHaveAttribute("data-microphone-filters", JSON.stringify({
      autoGainControl: false, echoCancellation: false, noiseSuppression: false,
    }));
    await expect(restart).toBeEnabled();
    await audioTest.getByRole("button", { name: "Fechar teste" }).click();
    await expect.poll(hasLiveAudio).toBe(true);
    await chooseProjection("Projetar Bíblia");
    const picker = page.getByRole("dialog", { name: "Projetar Bíblia (NVI)" });
    await picker.getByRole("searchbox", { name: "Buscar livro" }).fill("genesis");
    await expect(picker.getByRole("button", { name: "Êxodo", exact: true })).toHaveCount(0);
    await picker.getByRole("button", { name: "Gênesis" }).click();
    await picker.getByRole("button", { name: "Capítulo 1", exact: true }).click();
    const firstVerseButton = picker.getByRole("button", { name: new RegExp(verse) });
    await firstVerseButton.click();
    await expect(page.getByText("Não foi possível projetar a passagem. Tente novamente.")).toBeVisible();
    await expect(picker).toBeVisible();
    await firstVerseButton.click();
    await expect(picker).toHaveCount(0);
    const viewerProjection = listener.getByRole("region", { name: "Projeção bíblica" });
    await expect(viewerProjection.locator("blockquote")).toContainText(verse);
    await expect(viewerProjection.getByRole("navigation")).toHaveCount(0);
    const hostProjection = page.getByRole("region", { name: "Projeção bíblica" });
    const nextVerseButton = hostProjection.getByRole("button", { name: "Próximo versículo" });
    expect((await nextVerseButton.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    await nextVerseButton.click();
    await expect(viewerProjection.locator("blockquote")).toContainText(nextVerse);
    await hostProjection.getByRole("button", { name: "Versículo anterior" }).click();
    await expect(viewerProjection.locator("blockquote")).toContainText(verse);
    await expect.poll(() => chatSubscribers.size).toBe(2);
    const composer = page.getByRole("textbox", { name: "Mensagem para a sala" });
    const send = page.getByRole("button", { name: "Enviar mensagem" });
    const notice = listener.getByRole("button", { name: "Abrir nova mensagem do chat" });
    await composer.fill("Oração com vídeo");
    await send.click();
    await expect(page.getByText("Não foi possível enviar sua mensagem. Tente novamente.")).toBeVisible();
    await expect(notice).toHaveCount(0);
    await send.click();
    await expect(listener.getByRole("log", { name: "Mensagens recentes" }).getByText("Oração com vídeo", { exact: true })).toHaveCount(1);
    await expect(notice).toBeInViewport();
    const noticeBounds = await notice.boundingBox();
    const controlsBounds = await listenerControls.boundingBox();
    expect(noticeBounds).not.toBeNull();
    expect(controlsBounds).not.toBeNull();
    expect(noticeBounds!.y + noticeBounds!.height).toBeLessThan(controlsBounds!.y);
    await expect(notice).toContainText("Pessoa de Teste");
    await expect(notice).toContainText("Oração com vídeo");
    await expect(page.getByRole("button", { name: "Abrir nova mensagem do chat" })).toHaveCount(0);
    await expect(notice).toHaveCount(0, { timeout: 9000 });

    await composer.fill("Mensagem para abrir a conversa");
    await send.click();
    await expect(notice).toContainText("Mensagem para abrir a conversa");
    await notice.click();
    const listenerConversation = listener.getByRole("dialog", { name: "Mensagens da sala" });
    await expect(listenerConversation).toBeVisible();
    await expect(notice).toHaveCount(0);
    await composer.fill("Mensagem com a conversa aberta");
    await send.click();
    await expect(listenerConversation.getByText("Mensagem com a conversa aberta", { exact: true })).toBeVisible();
    await listenerConversation.getByRole("button", { name: "Fechar mensagens" }).click();
    await expect(notice).toHaveCount(0);
    await hostControls.getByRole("button", { name: "Desligar câmera" }).click();
    await expect(video).toHaveCount(0);
    await expect(hostImage.getByRole("img", { name: "Foto do anfitrião" })).toBeVisible();
    await expect(listenerImage.getByRole("img", { name: "Foto do anfitrião" })).toBeVisible();
    await expect(viewerProjection.locator("blockquote")).toContainText(verse);
    await expect(hostProjection.getByRole("button", { name: "Fechar projeção" })).toBeVisible();
    await expect(viewerProjection.getByRole("button", { name: "Fechar projeção" })).toHaveCount(0);
    await checkSlides();
    await checkScreenShare();
    await expect.poll(hasLiveAudio).toBe(true);
    cameraRemaining = 9000;
    await hostControls.getByRole("button", { name: "Ligar câmera" }).click();
    await expect(video).toBeVisible();
    await expect(page.getByText(/Faltam até 2 minutos de câmera/)).toBeVisible();
    await expect(video).toHaveCount(0, { timeout: 15000 });
    await expect(hostControls.getByRole("timer")).toHaveText("0:00");
    await expect.poll(hasLiveAudio).toBe(true);
    const ended = page.waitForResponse(response => new URL(response.url()).pathname === "/api/livekit/end-room");
    await page.getByRole("button", { name: "Encerrar sala", exact: true }).click();
    await page.getByRole("button", { name: "Encerrar para Todos", exact: true }).click();
    expect((await ended).ok()).toBe(true);
    await expect(page.getByRole("heading", { name: "Salas de Guerra", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: /Entrar na sala Sala de teste/ })).toHaveCount(0);
    await expect(video).toHaveCount(0);
    await expect.poll(hasLiveAudio).toBe(false);
    await listener.close();
    return;
  }
  await expect(roomHeader.getByText("Ao Vivo")).toBeVisible();
  await expect(roomHeader.getByText("Privada")).toBeVisible();
  const onlineCounter = roomHeader.getByRole("button", { name: "0 online" });
  await expect(onlineCounter).toHaveText("0");
  await expect(onlineCounter).toBeInViewport();
  const microphoneNotice = page.getByRole("region", { name: "Aviso do microfone do anfitrião" });
  await expect(microphoneNotice.getByRole("status")).toHaveText("Seu microfone está desligado.");
  const turnOnMic = microphoneNotice.getByRole("button", { name: "Ligar microfone" });
  await expect(turnOnMic).toBeInViewport();
  await expect(listener.getByRole("region", { name: "Aviso do microfone do anfitrião" })).toHaveCount(0);
  await expect(turnOnMic).toBeDisabled();
  expect(await page.locator("html").getAttribute("data-microphone-requested")).toBeNull();
  await expect(hostControls.getByRole("button", { name: "Ativar microfone" })).toBeVisible();
  await expect(listenerControls.getByRole("button", { name: "Ativar microfone" })).toHaveCount(0);
  await expect(listener.getByRole("button", { name: "Sair da sala", exact: true })).toHaveCount(1);
  await listenerControls.getByRole("button", { name: "Pedir a palavra" }).click();
  await expect(listenerControls.getByRole("button", { name: "Pedido enviado" })).toBeDisabled();
  await expect(page.getByRole("img", { name: "Sem fala no momento" })).toBeVisible();
  await expect(page.getByRole("img", { name: "FéConecta", exact: true })).toBeVisible();
  await expect(page.getByText("1 pedido de fala pendente", { exact: true })).toBeVisible();
  await expect(listener.getByRole("button", { name: "Ver pedidos" })).toHaveCount(0);
  await page.getByRole("button", { name: "Ver pedidos" }).click();
  const approvalDialog = page.getByRole("dialog", { name: "Participantes" });
  await expect(approvalDialog.getByText("Ouvinte de teste")).toBeVisible();
  await approvalDialog.getByRole("button", { name: "Aprovar pedido" }).click();
  const muteMicrophone = approvalDialog.getByRole("button", { name: "Mutar microfone" });
  await expect(muteMicrophone).toBeInViewport();
  await expect(listenerControls.getByRole("button", { name: "Ativar microfone" })).toBeVisible();
  await muteMicrophone.click();
  await expect(muteMicrophone).toHaveCount(0);
  await expect(listenerControls.getByRole("button", { name: "Pedir a palavra" })).toBeEnabled();
  await expect(listener.getByRole("textbox", { name: "Mensagem para a sala" })).toBeEnabled();
  await page.getByRole("button", { name: "Fechar participantes" }).click();

  await expect.poll(() => inviteSubscribers.size).toBe(1);
  await onlineCounter.click();
  const participants = page.getByRole("dialog", { name: "Participantes" });
  await participants.getByRole("button", { name: "Convidar", exact: true }).click();
  await participants.getByRole("textbox", { name: "Pesquisar usuário" }).fill("pessoa");
  await participants.getByRole("button", { name: "Pesquisar", exact: true }).click();
  await participants.getByRole("button", { name: "Enviar convite para pessoa_convidada" }).click();
  await expect(participants.getByRole("status")).toHaveText("Convite enviado");
  await expect(participants.getByRole("button", { name: "Enviar convite para pessoa_convidada" })).toHaveCount(0);
  await expect(listener.getByText("Um membro convidou você para uma Sala de Guerra.", { exact: true })).toBeVisible();
  await expect(listener.getByRole("button", { name: "Ver", exact: true })).toBeVisible();
  expect(sentInvites).toBe(1);
  await participants.getByRole("button", { name: "Fechar participantes" }).click();

  const composer = page.getByRole("textbox", { name: "Mensagem para a sala" });
  expect(await composer.evaluate(input => window.innerHeight - input.getBoundingClientRect().bottom)).toBeGreaterThanOrEqual(24);
  await page.getByRole("button", { name: "Abrir conversa da sala" }).click();
  const chat = page.getByRole("dialog", { name: "Mensagens da sala" });
  const chatComposer = chat.getByRole("textbox", { name: "Mensagem para a sala" });
  expect(await chatComposer.evaluate(input => window.innerHeight - input.getBoundingClientRect().bottom)).toBeGreaterThanOrEqual(24);
  await chatComposer.fill("Orando pela sala");
  await chat.getByRole("button", { name: "Enviar mensagem" }).click();
  await expect(page.getByText("Não foi possível enviar sua mensagem. Tente novamente.")).toBeVisible();
  await expect(chatComposer).toHaveValue("Orando pela sala");
  await chat.getByRole("button", { name: "Enviar mensagem" }).click();
  await expect(chatComposer).toHaveValue("");
  await chat.getByRole("button", { name: "Fechar mensagens" }).click();
  await expect.poll(() => chatSubscribers.size).toBe(2);
  await page.getByRole("button", { name: "Fogo", exact: true }).click();
  await Promise.all([
    expect(page.locator('[data-room-reaction="🔥"]')).toBeVisible(),
    expect(listener.locator('[data-room-reaction="🔥"]')).toBeVisible(),
  ]);
  await expect(listener.locator('[data-room-reaction="🔥"]')).toHaveCount(0);
  const listenerChat = listener.getByRole("log", { name: "Mensagens recentes" });
  await expect(listenerChat.getByText("🔥", { exact: true })).toHaveCount(1);
  await expect(listenerChat.getByText("Pessoa de Teste", { exact: true }).first()).toBeVisible();

  async function selectChapter(button: string) {
    await chooseProjection(button);
    const picker = page.getByRole("dialog", { name: "Projetar Bíblia (NVI)" });
    await picker.getByRole("button", { name: "Gênesis" }).click();
    await picker.getByRole("button", { name: "Capítulo 1", exact: true }).click();
    return picker;
  }

  const picker = await selectChapter("Projetar Bíblia");
  await picker.getByRole("button", { name: new RegExp(verse) }).click();
  await expect(picker).toHaveCount(0);
  const projected = listener.getByRole("region", { name: "Projeção bíblica" });
  await expect(projected).toContainText("Gênesis 1:1 · NVI");
  await expect(projected).toContainText(verse);
  await chooseProjection("Trocar passagem");
  await expect(picker.getByText("Em projeção: Gênesis 1:1")).toBeVisible();
  await picker.getByRole("button", { name: "Próximo versículo" }).click();
  await expect(projected).toContainText("Gênesis 1:2 · NVI");
  await expect(projected).toContainText(nextVerse);
  await picker.getByRole("button", { name: "Versículo anterior" }).click();
  await expect(projected).toContainText("Gênesis 1:1 · NVI");
  await picker.getByRole("button", { name: "Fechar Bíblia" }).click();

  const lateListener = await browser.newPage({ baseURL });
  await openRoom(lateListener, inviteeId);
  await expect(lateListener.getByRole("region", { name: "Projeção bíblica" })).toContainText(verse);

  const panel = page.getByRole("region", { name: "Projeção bíblica" });
  const navigation = panel.getByRole("navigation", { name: "Navegação da projeção" });
  await expect(projected.getByRole("navigation")).toHaveCount(0);
  await panel.getByRole("button", { name: "Próximo versículo" }).click();
  await expect(projected).toContainText("Gênesis 1:2 · NVI");
  await expect(projected).not.toContainText(verse);
  await panel.getByRole("button", { name: "Próximo versículo" }).click();
  await expect(projected).toContainText("Gênesis 2:1 · NVI");
  await panel.getByRole("button", { name: "Versículo anterior" }).click();
  await expect(projected).toContainText("Gênesis 1:2 · NVI");

  await expect(projected.locator("blockquote sup")).toHaveText("2");
  await navigation.getByRole("combobox", { name: "Capítulo" }).selectOption("2");
  await navigation.getByRole("combobox", { name: "Versículo" }).selectOption("1");
  await expect(projected).toContainText("Gênesis 2:1 · NVI");
  await navigation.getByRole("combobox", { name: "Livro" }).selectOption({ label: "Êxodo" });
  await navigation.getByRole("combobox", { name: "Versículo" }).selectOption("1");
  await expect(projected).toContainText("Êxodo 1:1 · NVI");
  await expect(projected.locator("blockquote sup")).toHaveText("1");
  await navigation.getByRole("combobox", { name: "Versão" }).selectOption("ACF");
  await expect(projected).toContainText("Êxodo 1:1 · ACF");
  await expect(projected).toContainText("Estes, pois, são os nomes.");
  await page.getByRole("button", { name: "Fechar projeção" }).click();
  await expect(projected).toHaveCount(0);
  await expect(lateListener.getByRole("region", { name: "Projeção bíblica" })).toHaveCount(0);

  await listenerControls.getByRole("button", { name: "Mais", exact: true }).click();
  await listener.getByRole("menu", { name: "Mais" }).getByRole("menuitem", { name: "Participantes" }).click();
  const listenerParticipants = listener.getByRole("dialog", { name: "Participantes" });
  const leaveConfirmation = listener.getByRole("alertdialog", { name: "Sair da sala?" });
  await expect(listenerParticipants).toBeVisible();
  await listener.goBack();
  await expect(listenerParticipants).toHaveCount(0);
  await expect(leaveConfirmation).toHaveCount(0);
  await expect(listener).toHaveURL(new RegExp(`/room/${roomId}$`));

  await listener.goBack();
  await expect(leaveConfirmation.getByRole("button", { name: "Continuar na sala" })).toBeFocused();
  await leaveConfirmation.getByRole("button", { name: "Continuar na sala" }).click();
  await expect(leaveConfirmation).toHaveCount(0);
  await expect(listener).toHaveURL(new RegExp(`/room/${roomId}$`));

  await listener.getByRole("button", { name: "Sair da sala", exact: true }).click();
  await leaveConfirmation.getByRole("button", { name: "Confirmar saída" }).click();
  await expect(listener).toHaveURL(/\/room$/, { timeout: 30000 });
  await listener.close();
  await lateListener.close();
});
