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

## Homologação em VPS

Use uma instância separada com LiveKit Server, domínio com certificado TLS, chaves exclusivas e portas de mídia configuradas para WebRTC. Valide UDP e fallback por TURN a partir de redes externas antes de integrar o acesso às contas do FéConecta. Esta configuração local fica restrita ao loopback. Consulte a [documentação de implantação em VM](https://docs.livekit.io/transport/self-hosting/vm/).
