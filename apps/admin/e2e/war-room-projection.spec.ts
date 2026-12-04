import { expect, test, type Page, type WebSocketRoute } from "@playwright/test";
import { createServer, type Server } from "node:http";
import { RoomServiceClient } from "livekit-server-sdk";

const roomId = "11111111-1111-4111-8111-111111111111";
const hostId = "22222222-2222-4222-8222-222222222222";
const listenerId = "33333333-3333-4333-8333-333333333333";
const inviteeId = "44444444-4444-4444-8444-444444444444";
const topic = `realtime:war-room-control-${roomId}`;
const inviteTopic = `realtime:internal-notifications-${listenerId}`;
const verse = "No princípio, Deus criou os céus e a terra.";
const nextVerse = "A terra era sem forma e vazia.";
const mediaIntegration = process.env.FECONECTA_WAR_ROOM_VIDEO === "1";
const interactivePreview = mediaIntegration && process.env.FECONECTA_WAR_ROOM_PREVIEW === "1";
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
  let sentInvites = 0;
  let speechRequest: { id: string; user_id: string; status: string; profiles: { full_name: string } } | undefined;
  const listenerMember = {
    id: "listener-member",
    user_id: listenerId,
    role: "listener",
    restriction: null,
    profiles: { full_name: "Ouvinte de teste" },
  };
  const room = {
    id: roomId,
    name: "Sala de teste",
    creator_id: hostId,
    visibility: "private",
    status: "active",
    created_at: new Date().toISOString(),
    duration_minutes: 60,
    bible_projection: null as { reference: string; text: string } | null,
    bible_projection_revision: 0,
  };

  if (mediaIntegration) {
    testSupabase = createServer((request, response) => {
      const url = new URL(request.url || "/", "http://127.0.0.1:54328");
      const userId = request.headers.authorization?.replace("Bearer test-room-token-", "");
      response.setHeader("Content-Type", "application/json");
      if (url.pathname === "/auth/v1/user" && [hostId, listenerId].includes(userId || "")) {
        response.end(JSON.stringify({ id: userId, app_metadata: {}, user_metadata: {} }));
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
      server.listen(54328, "127.0.0.1", resolve);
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
    const profile = { id: userId, username: "projection_test", full_name: fullName, accepted_terms: true };
    await tab.setViewportSize({ width: 375, height: 812 });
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
      if (action.action === "approve") {
        expect(action.requestId).toBe(speechRequest?.id);
        if (speechRequest) speechRequest.status = "approved";
        listenerMember.role = "speaker";
      } else {
        expect(action.action).toBe("revoke");
        listenerMember.role = "listener";
      }
      for (const [socket, { joinRef }] of subscribers) {
        socket.send(JSON.stringify([joinRef, null, topic, "postgres_changes", {
          ids: [2],
          data: { schema: "public", table: "participants", type: "UPDATE", columns: [], record: listenerMember },
        }]));
        if (action.action === "approve") {
          socket.send(JSON.stringify([joinRef, null, topic, "postgres_changes", {
            ids: [3],
            data: { schema: "public", table: "requests", type: "UPDATE", columns: [], record: speechRequest },
          }]));
        }
      }
      await route.fulfill({ json: { success: true } });
    });
    await tab.route("**/bible/nvi.json", route => route.fulfill({
      json: [{ abbrev: "gn", chapters: [[verse, nextVerse], ["Assim foram acabados os céus e a terra."]] }, { abbrev: "ex", chapters: [["São estes os nomes dos filhos de Israel."]] }],
    }));
    await tab.route("**/bible/acf.json", route => route.fulfill({
      json: [{ abbrev: "ex", chapters: [["Estes, pois, são os nomes."]] }],
    }));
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
        if (request.method() === "PATCH") {
          expect(userId).toBe(hostId);
          const update = request.postDataJSON();
          if (update.status === "ended") {
            room.status = "ended";
            return route.fulfill({ json: { id: roomId } });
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
    await tab.goto(`/room/${roomId}`, { waitUntil: "domcontentloaded" });
    await expect(tab.getByRole("heading", { name: "Sala de teste" })).toBeVisible({ timeout: 30000 });
  }

  const listener = await browser.newPage({ baseURL });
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

  if (interactivePreview) {
    await expect(hostControls.getByRole("button", { name: "Ligar câmera" })).toBeEnabled({ timeout: 30000 });
    await expect(listener.getByRole("banner").getByRole("button", { name: "2 online" })).toBeVisible({ timeout: 30000 });
    await Promise.all([
      page.evaluate(() => { document.title = "Sala de Guerra · Organizador"; }),
      listener.evaluate(() => { document.title = "Sala de Guerra · Participante"; }),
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
    await hostControls.getByRole("button", { name: "Projetar Bíblia" }).click();
    const picker = page.getByRole("dialog", { name: "Projetar Bíblia (NVI)" });
    await picker.getByRole("button", { name: "Gênesis" }).click();
    await picker.getByRole("button", { name: "Capítulo 1", exact: true }).click();
    await picker.getByRole("button", { name: new RegExp(verse) }).click();
    await expect(listener.getByRole("region", { name: "Projeção bíblica" })).toContainText(verse);
    await picker.getByRole("button", { name: "Fechar Bíblia" }).click();
    await expect.poll(() => chatSubscribers.size).toBe(2);
    const composer = page.getByRole("textbox", { name: "Mensagem para a sala" });
    const send = page.getByRole("button", { name: "Enviar mensagem" });
    await composer.fill("Oração com vídeo");
    await send.click();
    await expect(page.getByText("Não foi possível enviar sua mensagem. Tente novamente.")).toBeVisible();
    await send.click();
    await expect(listener.getByRole("log", { name: "Mensagens recentes" }).getByText("Oração com vídeo", { exact: true })).toHaveCount(1);
    await hostControls.getByRole("button", { name: "Desligar câmera" }).click();
    await expect(video).toHaveCount(0);
    await expect(hostImage.getByRole("img", { name: "Foto do anfitrião" })).toBeVisible();
    await expect(listenerImage.getByRole("img", { name: "Foto do anfitrião" })).toBeVisible();
    await expect.poll(hasLiveAudio).toBe(true);
    await hostControls.getByRole("button", { name: "Ligar câmera" }).click();
    await expect(video).toBeVisible();
    const ended = page.waitForResponse(response => new URL(response.url()).pathname === "/api/livekit/end-room");
    await page.getByRole("button", { name: "Encerrar sala", exact: true }).click();
    await page.getByRole("button", { name: "Encerrar para Todos", exact: true }).click();
    expect((await ended).ok()).toBe(true);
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
  await expect(hostControls.getByRole("button", { name: "Testar áudio" })).toBeVisible();
  await expect(hostControls.getByRole("button", { name: "Participantes" })).toBeVisible();
  await expect(hostControls.getByRole("button", { name: "Compartilhar" })).toBeVisible();
  await expect(listenerControls.getByRole("button", { name: "Ativar microfone" })).toHaveCount(0);
  await expect(listenerControls.getByRole("button", { name: "Projetar Bíblia" })).toHaveCount(0);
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
  const rail = await hostControls.boundingBox();
  expect(rail?.x).toBeGreaterThan(187);
  expect(rail?.height).toBeGreaterThan(200);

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
    await hostControls.getByRole("button", { name: button }).click();
    const picker = page.getByRole("dialog", { name: "Projetar Bíblia (NVI)" });
    await picker.getByRole("button", { name: "Gênesis" }).click();
    await picker.getByRole("button", { name: "Capítulo 1", exact: true }).click();
    return picker;
  }

  const picker = await selectChapter("Projetar Bíblia");
  await picker.getByRole("button", { name: new RegExp(verse) }).click();
  const projected = listener.getByRole("region", { name: "Projeção bíblica" });
  await expect(projected).toContainText("Gênesis 1:1 · NVI");
  await expect(projected).toContainText(verse);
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
  await page.getByRole("button", { name: "Encerrar projeção" }).click();
  await expect(projected).toHaveCount(0);
  await expect(lateListener.getByRole("region", { name: "Projeção bíblica" })).toHaveCount(0);
  await listenerControls.getByRole("button", { name: "Participantes" }).click();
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
