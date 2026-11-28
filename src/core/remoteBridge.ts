import type { RemoteCommand } from './types';

export interface PonteSessionInfo {
  t: string;
  k: string;
  code: string;
  controlUrl: string;
}

export interface PonteHandlers {
  onPaired?: (session: PonteSessionInfo) => void;
  onClientCount?: (count: number) => void;
  onCommand?: (cmd: RemoteCommand, arg?: string) => void;
  onError?: (err: Error) => void;
}

/**
 * Conecta o cliente nativo (Estratégia A) ao serviço oficial /ponte da TV 90,
 * permitindo usar o próprio celular em https://tv90.com.br/qr como controle remoto.
 */
export class Tv90RemoteBridge {
  private ws: WebSocket | null = null;
  private pingTimer: number | null = null;
  private session: PonteSessionInfo | null = null;
  private closed = false;
  private readonly handlers: PonteHandlers;
  private readonly getState: () => Record<string, unknown>;

  constructor(getState: () => Record<string, unknown>, handlers: PonteHandlers) {
    this.getState = getState;
    this.handlers = handlers;
  }

  async start(): Promise<PonteSessionInfo | null> {
    this.closed = false;
    try {
      const endpoint =
        typeof window !== 'undefined' && import.meta.env.DEV
          ? '/tv90-api/ponte/create'
          : 'https://tv90.com.br/ponte/create';

      let data: { t?: string; k?: string; code?: string } | null = null;

      if (typeof window !== 'undefined' && window.tv90Desktop?.isElectron) {
        const res = await window.tv90Desktop.postJson('https://tv90.com.br/ponte/create', {}, 'application/json');
        if (res.ok) data = JSON.parse(res.text) as { t?: string; k?: string; code?: string };
      } else {
        const res = await fetch(endpoint, {
          method: 'POST',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: '{}',
        });
        if (res.ok) data = (await res.json()) as { t?: string; k?: string; code?: string };
      }

      if (!data?.t || !data?.k || !data?.code) {
        return null;
      }

      this.session = {
        t: data.t,
        k: data.k,
        code: data.code,
        controlUrl: `https://tv90.com.br/cast/controle.html?t=${data.t}`,
      };
      this.handlers.onPaired?.(this.session);
      this.connectWs();
      return this.session;
    } catch (err) {
      this.handlers.onError?.(err instanceof Error ? err : new Error(String(err)));
      return null;
    }
  }

  private connectWs(): void {
    if (this.closed || !this.session) return;
    const wsBase =
      typeof window !== 'undefined' && import.meta.env.DEV
        ? `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}/ponte`
        : 'wss://tv90.com.br/ponte';

    const ws = new WebSocket(`${wsBase}/ws?t=${this.session.t}&k=${this.session.k}`);
    this.ws = ws;

    ws.onopen = () => {
      this.pushState();
      this.pingTimer = window.setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send('ping');
        }
      }, 25000);
    };

    ws.onmessage = (ev) => {
      if (ev.data === 'pong') return;
      try {
        const msg = JSON.parse(String(ev.data)) as {
          n?: number;
          cmds?: Array<[RemoteCommand | 'hello', string?]>;
        };
        if (typeof msg.n === 'number') {
          this.handlers.onClientCount?.(msg.n);
        }
        if (Array.isArray(msg.cmds)) {
          for (const [cmd, arg] of msg.cmds) {
            if (cmd === 'hello') {
              this.pushState();
            } else {
              this.handlers.onCommand?.(cmd, arg);
            }
          }
        }
      } catch {
        // Ignora frame malformado
      }
    };

    ws.onclose = () => {
      if (this.pingTimer) {
        clearInterval(this.pingTimer);
        this.pingTimer = null;
      }
    };
  }

  pushState(): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ st: this.getState() }));
    }
  }

  stop(): void {
    this.closed = true;
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    this.ws?.close();
    this.ws = null;
  }
}

/**
 * Conecta como controle/transmissor a uma Smart TV que esteja aberta em https://tv90.com.br/tv
 * usando o PIN de 4 dígitos exibido na TV (/ponte/join + WSS /ponte/ws).
 */
export class Tv90SmartTvSender {
  private ws: WebSocket | null = null;
  private pingTimer: number | null = null;
  private token = '';
  private clientId = '';

  async connectByPin(
    pin: string,
    handlers: {
      onState?: (state: Record<string, unknown>) => void;
      onDisconnected?: () => void;
    },
  ): Promise<{ code: string }> {
    const cleanPin = pin.replace(/\D/g, '').slice(0, 4);
    if (cleanPin.length !== 4) {
      throw new Error('Digite os 4 números exibidos na tela da TV.');
    }

    let data: { t?: string; i?: string; code?: string; err?: string } | null = null;
    if (typeof window !== 'undefined' && window.tv90Desktop?.isElectron) {
      const res = await window.tv90Desktop.postJson(
        'https://tv90.com.br/ponte/join',
        { c: cleanPin },
        'application/json',
      );
      data = JSON.parse(res.text) as { t?: string; i?: string; code?: string; err?: string };
      if (!res.ok) throw new Error(data?.err || `Erro HTTP ${res.status}`);
    } else {
      const endpoint =
        typeof window !== 'undefined' && import.meta.env.DEV
          ? '/tv90-api/ponte/join'
          : 'https://tv90.com.br/ponte/join';
      const res = await fetch(endpoint, {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ c: cleanPin }),
      });
      data = (await res.json()) as { t?: string; i?: string; code?: string; err?: string };
      if (!res.ok) throw new Error(data?.err || `Erro HTTP ${res.status}`);
    }

    if (!data?.t || !data?.i) {
      throw new Error('Código inválido ou expirado na TV.');
    }

    this.token = data.t;
    this.clientId = data.i;

    const wsBase =
      typeof window !== 'undefined' && import.meta.env.DEV
        ? `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}/ponte`
        : 'wss://tv90.com.br/ponte';

    const ws = new WebSocket(`${wsBase}/ws?t=${this.token}&i=${this.clientId}`);
    this.ws = ws;

    ws.onopen = () => {
      this.pingTimer = window.setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) ws.send('ping');
      }, 25000);
    };

    ws.onmessage = (ev) => {
      if (ev.data === 'pong') return;
      try {
        const msg = JSON.parse(String(ev.data)) as { gone?: boolean; state?: Record<string, unknown> };
        if (msg.gone) {
          this.disconnect();
          handlers.onDisconnected?.();
          return;
        }
        if (msg.state) {
          handlers.onState?.(msg.state);
        }
      } catch {
        // ignore
      }
    };

    ws.onclose = () => {
      if (this.pingTimer) {
        clearInterval(this.pingTimer);
        this.pingTimer = null;
      }
    };

    return { code: data.code || cleanPin };
  }

  async sendCommand(cmd: RemoteCommand, arg?: string): Promise<void> {
    const g = arg ?? '';
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ c: cmd, g }));
      return;
    }
    if (!this.token) return;
    const body = { t: this.token, c: cmd, g };
    if (typeof window !== 'undefined' && window.tv90Desktop?.isElectron) {
      await window.tv90Desktop.postJson('https://tv90.com.br/ponte/send', body, 'application/json');
    } else {
      const endpoint =
        typeof window !== 'undefined' && import.meta.env.DEV
          ? '/tv90-api/ponte/send'
          : 'https://tv90.com.br/ponte/send';
      await fetch(endpoint, {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    }
  }

  disconnect(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    this.ws?.close();
    this.ws = null;
    this.token = '';
    this.clientId = '';
  }
}
