# TV 90 — Cliente Multiplataforma

Cliente multiplataforma (Web/PWA, Desktop via Electron e Mobile via Capacitor) para a **TV 90** (`https://tv90.com.br/`), mantendo os créditos originais ao criador **Danilo Nogy (Canal 90)**, ao **My90sTV** de Joey Cato e aos mais de 360 acervos colaboradores listados em `/creditos.php`.

## Estratégias implementadas no mesmo app

1. **Estratégia A — Nativo APIs (`NativePlayerApp`)**
   - Consome `GET /videos-lista.php` (`TV90_LISTA`, `TV90_C90`, `TV90_AR`, `TV90_CURTOS`, `TV90_REMOVIDOS`) e `GET /creditos.php`.
   - Implementa os 4 modos oficiais (`PADRAO`, `AOVIVO`, `KIDS`, `MUSICA`), proporção de tela (`orig`, `zoom`, `estica`), filtro CRT, legendas desativadas por padrão (com botão `CC`), tela limpa sem marcas externas, busca de créditos e pareamento com controle remoto oficial via WebSocket (`/ponte/create` + `/ponte/ws`).
2. **Estratégia B — Wrapper Oficial (`WrapperShell`)**
   - Carrega o site oficial com os perfis `Modo TV (?modo=tv&app=1)` e `Modo Site (TV90Cel/)` em `<webview>` segura no Electron (com `TV90Cel.orient` e despacho para `window.tv90AppKey` / `window.tv90AppBack`) ou iframe na Web.
3. **Transmissão para TV (Clique Direito / Botão Transmitir)**
   - **Chromecast / Google TV na rede local**: descoberta automática via mDNS (`_googlecast._tcp.local`) usando `multicast-dns` + `castv2-client` (`APP_ID = 51F1CFC5`, namespace `urn:x-cast:br.com.tv90`).
   - **Smart TV pelo código (`tv90.com.br/tv`)**: conexão direta por PIN de 4 dígitos via `/ponte/join` + WebSocket.
4. **Ícones Retrô (`public/icons/`)**
   - Inclui o ícone oficial inspirado na TV com antenas de Bombril (`tv90-canal90`) e 5 modelos alternativos (`tv90-1` a `tv90-5`).

## Comandos

```bash
# Comando único (Desktop Electron: build automático se necessário + abre o app)
/home/marcos/tv90-app/iniciar.sh

# Comando único em modo desenvolvimento (Vite + Electron juntos)
/home/marcos/tv90-app/iniciar.sh dev

# Modo apenas Web/PWA (http://localhost:5173)
/home/marcos/tv90-app/iniciar.sh web

# Testes unitários do núcleo de APIs e programação
npm test
```

### Empacotamento Mobile (Capacitor)

```bash
npm run build
npx cap add android   # ou ios
npx cap sync
```
