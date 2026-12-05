# Lives de vídeo em laboratório

O laboratório usa o LiveKit Server open source para transmitir vídeo e áudio entre um anfitrião e espectadores. A página e a sinalização rodam em `127.0.0.1`, em modo de desenvolvimento. A mídia WebRTC usa uma interface IPv4 privada da máquina. Os convites funcionam em navegadores no mesmo computador.

## Executar localmente

Instale as dependências do repositório com `npm ci` no Git Bash, que executa o script `postinstall` do projeto. Use o [LiveKit Server 1.13.11](https://github.com/livekit/livekit/releases/tag/v1.13.11). Na raiz do repositório, execute em dois terminais PowerShell.

```powershell
# Terminal 1. Credenciais de exemplo exclusivas deste ambiente local.
$env:LIVEKIT_KEYS = 'video_lab: local-video-lab-only-0123456789abcdef'
livekit-server --config docs/video-live-lab/livekit.local.yaml
```

```powershell
# Terminal 2. Use este checkout sem arquivos .env de produção.
$env:FECONECTA_VIDEO_LIVES = '1'
$env:VIDEO_LAB_LIVEKIT_KEY = 'video_lab'
$env:VIDEO_LAB_LIVEKIT_SECRET = 'local-video-lab-only-0123456789abcdef'
$env:NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:54321'
$env:NEXT_PUBLIC_SUPABASE_ANON_KEY = 'local-video-lab'
npm exec -w @feconecta/admin -- next dev --hostname 127.0.0.1 --port 3015
```

Abra `http://127.0.0.1:3015/laboratorio/lives`, crie uma live e ligue a câmera e o microfone. Abra o link do espectador em uma janela privativa. Ao encerrar a live, verifique que a janela privativa é desconectada e que o convite deixa de funcionar.

Com os dois servidores ativos, rode a suíte com mídia simulada em dois contextos Chromium e viewport de 375 px.

```powershell
$env:FECONECTA_VIDEO_LIVES = '1'
npm exec -w @feconecta/admin -- playwright install chromium
npm run test:e2e -w @feconecta/admin -- --config playwright.video-live.config.ts
```

## Teste de integração com a Sala de Guerra

Mantenha o LiveKit local do primeiro terminal ativo. Rode o cenário integrado em um terceiro terminal. O Playwright inicia o app na porta 3018 e simula o Supabase com duas identidades de teste. A API de credenciais do FéConecta e o servidor de mídia são reais nesse teste.

```powershell
$env:FECONECTA_WAR_ROOM_VIDEO = '1'
npm run test:e2e -w @feconecta/admin -- --config playwright.war-room-video.config.ts
```

O cenário verifica câmera exclusiva do organizador, vídeo e áudio no navegador do participante, chat, projeção bíblica e desconexão no encerramento. A flag habilita vídeo somente com o Next em modo de desenvolvimento.

Para abrir o preview interativo com duas janelas Chromium, adicione `$env:FECONECTA_WAR_ROOM_PREVIEW = '1'` antes de executar o mesmo comando. As duas janelas usam perfis descartáveis. No Organizador, clique em **Ligar câmera** e permita o uso da câmera do computador. O vídeo ocupa o lugar da foto nas duas janelas. Feche as duas janelas para finalizar a sessão. A mídia simulada é usada na execução automatizada.

## Homologação em VPS

Use uma instância separada com LiveKit Server, domínio com certificado TLS, chaves exclusivas e portas de mídia configuradas para WebRTC. Valide UDP e fallback por TURN a partir de redes externas antes de integrar o acesso às contas do FéConecta. Esta configuração local fica restrita ao loopback. Consulte a [documentação de implantação em VM](https://docs.livekit.io/transport/self-hosting/vm/).

## Ativar o limite de câmera

A sala acumula até 15 minutos de câmera. Pausar a câmera preserva o saldo da sala. O áudio e a projeção têm permissões próprias. Uma extensão de 15 minutos pode ser usada por um anfitrião verificado se houver capacidade configurada e nenhuma outra sala estiver esperando por uma vaga de câmera.

Antes de ativar em produção, configure um LiveKit acessível externamente por WSS e valide UDP e TURN. Aplique primeiro as migrações do saldo de câmera e do serviço de expiração. O Supabase deve disponibilizar as extensões pg_cron, pg_net e Vault para instalar a tarefa de expiração.

- Configure os segredos `war_room_camera_watchdog_url` (URL HTTPS completa terminada em `/api/cron/war-room-camera`) e `war_room_camera_watchdog_secret` no Vault. Configure o mesmo segredo como `WAR_ROOM_CAMERA_CRON_SECRET` no app.
- A tarefa `feconecta-war-room-camera-expiry` é instalada desativada. Após configurar os segredos, ative-a no SQL do Supabase e verifique em homologação que uma câmera expirada é encerrada mesmo sem solicitações do navegador.

  ```sql
  SELECT cron.alter_job(jobid, active := true)
  FROM cron.job
  WHERE jobname = 'feconecta-war-room-camera-expiry';
  ```
- Configure `FECONECTA_WAR_ROOM_VIDEO=1` e `FECONECTA_WAR_ROOM_VIDEO_PRODUCTION=1` somente após essa validação.
- Defina `war_room_camera_settings.max_active_cameras` com um valor medido para liberar extensões. O valor inicial nulo desabilita a extensão.

Para desativar a câmera em produção, remova `FECONECTA_WAR_ROOM_VIDEO_PRODUCTION` e reaplique a configuração do app. Mantenha a tarefa de expiração até as permissões de câmera em andamento serem revogadas.
