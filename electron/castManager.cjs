const util = require('node:util');
const mdnsFactory = require('multicast-dns');
const { Client, Application, JsonController } = require('castv2-client');

const TV90_APP_ID = '51F1CFC5';
const TV90_NAMESPACE = 'urn:x-cast:br.com.tv90';

function Tv90CastApp(client, session) {
  Application.call(this, client, session);
  this.tv90 = this.createController(JsonController, TV90_NAMESPACE);
  this.tv90.on('message', (data) => {
    this.emit('tv90Message', data);
  });
}

util.inherits(Tv90CastApp, Application);
Tv90CastApp.APP_ID = TV90_APP_ID;

Tv90CastApp.prototype.sendCmd = function sendCmd(cmd, arg) {
  const payload = arg !== undefined && arg !== null ? { cmd, arg: String(arg) } : { cmd };
  this.tv90.send(payload);
};

function parseTxtRecords(dataList) {
  const map = {};
  for (const item of dataList || []) {
    const str = Buffer.isBuffer(item) ? item.toString('utf8') : String(item);
    const eq = str.indexOf('=');
    if (eq > 0) {
      map[str.slice(0, eq)] = str.slice(eq + 1);
    }
  }
  return map;
}

function discoverCastDevices(timeoutMs = 2500) {
  return new Promise((resolve) => {
    const mdns = mdnsFactory();
    const srvByName = new Map();
    const ipByHost = new Map();
    const txtByName = new Map();

    const finish = () => {
      try {
        mdns.destroy();
      } catch {
        // ignore
      }
      const devices = new Map();
      for (const [serviceName, srv] of srvByName.entries()) {
        const host = ipByHost.get(srv.target) || srv.target;
        if (!host) continue;
        const txt = txtByName.get(serviceName) || {};
        const friendly = txt.fn || serviceName.replace(/\._googlecast\._tcp\.local\.?$/, '');
        const id = txt.id || `${host}:${srv.port}`;
        devices.set(id, {
          id,
          name: friendly,
          model: txt.md || 'Chromecast / Google TV',
          host,
          port: srv.port || 8009,
        });
      }
      resolve(Array.from(devices.values()));
    };

    mdns.on('response', (packet) => {
      const records = [...(packet.answers || []), ...(packet.additionals || [])];
      for (const rec of records) {
        if (rec.type === 'SRV' && rec.name.includes('_googlecast._tcp')) {
          srvByName.set(rec.name, rec.data);
        } else if (rec.type === 'TXT' && rec.name.includes('_googlecast._tcp')) {
          txtByName.set(rec.name, parseTxtRecords(rec.data));
        } else if (rec.type === 'A' && rec.data) {
          ipByHost.set(rec.name, rec.data);
        }
      }
    });

    mdns.query({
      questions: [{ name: '_googlecast._tcp.local', type: 'PTR' }],
    });

    setTimeout(finish, timeoutMs);
  });
}

class CastSessionManager {
  constructor(emitEvent) {
    this.emitEvent = emitEvent;
    this.client = null;
    this.app = null;
    this.device = null;
  }

  async connect(device, syncContext) {
    this.disconnect();

    return new Promise((resolve, reject) => {
      const client = new Client();
      this.client = client;
      this.device = device;
      let settled = false;

      const fail = (err) => {
        if (settled) return;
        settled = true;
        this.disconnect();
        this.emitEvent({ status: 'error', error: err.message || String(err) });
        reject(err);
      };

      client.on('error', (err) => {
        this.emitEvent({ status: 'error', error: err.message || String(err) });
        if (!settled) fail(err);
      });

      this.emitEvent({ status: 'connecting', device });

      client.connect({ host: device.host, port: device.port || 8009 }, () => {
        client.launch(Tv90CastApp, (err, app) => {
          if (err || !app) {
            fail(err || new Error('Falha ao iniciar receptor TV 90 no Chromecast'));
            return;
          }
          this.app = app;
          app.on('tv90Message', (msg) => {
            if (msg && msg.state) {
              this.emitEvent({ status: 'connected', device, state: msg.state });
            }
          });
          app.on('close', () => {
            this.app = null;
            this.emitEvent({ status: 'idle' });
          });

          settled = true;
          this.emitEvent({ status: 'connected', device });
          app.sendCmd('hello');

          if (syncContext && syncContext.mode) {
            const modeMap = {
              PADRAO: 'mode-padrao',
              AOVIVO: 'mode-aovivo',
              KIDS: 'mode-kids',
              MUSICA: 'mode-musica',
            };
            const shortcut = modeMap[syncContext.mode];
            if (shortcut) {
              setTimeout(() => {
                try {
                  this.app && this.app.sendCmd('shortcut', shortcut);
                } catch {
                  // ignore
                }
              }, 900);
            }
          }

          if (syncContext && syncContext.channelNumber) {
            const digits = String(syncContext.channelNumber).split('');
            digits.forEach((d, idx) => {
              setTimeout(() => {
                try {
                  this.app && this.app.sendCmd('digit', d);
                } catch {
                  // ignore
                }
              }, 1400 + idx * 180);
            });
          }

          resolve({ ok: true, device });
        });
      });
    });
  }

  sendCommand(cmd, arg) {
    if (!this.app) {
      throw new Error('Nenhuma transmissão ativa no momento.');
    }
    this.app.sendCmd(cmd, arg);
    return { ok: true };
  }

  disconnect() {
    if (this.client && this.app) {
      try {
        this.client.stop(this.app, () => {});
      } catch {
        // ignore
      }
    }
    if (this.client) {
      try {
        this.client.close();
      } catch {
        // ignore
      }
    }
    this.app = null;
    this.client = null;
    this.device = null;
    this.emitEvent({ status: 'idle' });
  }
}

module.exports = {
  discoverCastDevices,
  CastSessionManager,
};
