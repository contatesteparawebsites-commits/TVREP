const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');
const util = require('node:util');
const { execFile } = require('node:child_process');
const mdnsFactory = require('multicast-dns');
const { Client, Application, DefaultMediaReceiver, JsonController } = require('castv2-client');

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

function findExecutable(candidates) {
  for (const p of candidates) {
    if (p && fs.existsSync(p)) return p;
  }
  return candidates[candidates.length - 1];
}

function getYtDlpPath() {
  return findExecutable([
    process.env.YTDLP_PATH,
    path.join(os.homedir(), '.local', 'bin', 'yt-dlp'),
    '/usr/local/bin/yt-dlp',
    '/usr/bin/yt-dlp',
    'yt-dlp',
  ]);
}

function getNodePath() {
  return findExecutable([
    process.env.NODE_PATH_BIN,
    '/usr/bin/node',
    '/usr/local/bin/node',
    path.join(os.homedir(), '.local', 'bin', 'node'),
    'node',
  ]);
}

function getLocalLanIp() {
  const ifaces = os.networkInterfaces();
  const candidates = [];
  for (const list of Object.values(ifaces)) {
    for (const info of list || []) {
      if (info.family === 'IPv4' && !info.internal) {
        candidates.push(info.address);
      }
    }
  }
  const preferred = candidates.find(
    (ip) => ip.startsWith('192.168.') || ip.startsWith('10.') || /^172\.(1[6-9]|2\d|3[0-1])\./.test(ip),
  );
  return preferred || candidates[0] || '127.0.0.1';
}

function extractDirectStream(videoId) {
  return new Promise((resolve, reject) => {
    const ytdlp = getYtDlpPath();
    const nodeBin = getNodePath();
    const args = [
      '--no-playlist',
      '--no-warnings',
      '--js-runtimes',
      `node:${nodeBin}`,
      '--extractor-args',
      'youtube:player_client=default,android',
      '-f',
      '18/best[ext=mp4][acodec!=none][vcodec!=none]/best[acodec!=none][vcodec!=none]',
      '-J',
      `https://www.youtube.com/watch?v=${videoId}`,
    ];

    execFile(ytdlp, args, { maxBuffer: 8 * 1024 * 1024, timeout: 25000 }, (err, stdout, stderr) => {
      if (err) {
        reject(new Error((stderr || err.message || 'Falha ao extrair stream do vídeo').trim()));
        return;
      }
      try {
        const info = JSON.parse(stdout);
        if (!info.url) {
          reject(new Error('URL direta de vídeo não encontrada pelo yt-dlp.'));
          return;
        }
        resolve({
          url: info.url,
          headers: info.http_headers || {},
          title: info.title || 'TV 90',
          duration: Number(info.duration || 0),
          ext: info.ext || 'mp4',
        });
      } catch (parseErr) {
        reject(new Error(`Erro ao ler saída do yt-dlp: ${parseErr.message}`));
      }
    });
  });
}

function proxyUpstreamRequest(targetUrl, upstreamHeaders, clientReq, clientRes, redirects = 0) {
  const parsed = new URL(targetUrl);
  const transport = parsed.protocol === 'https:' ? https : http;
  const reqHeaders = { ...upstreamHeaders };
  if (clientReq.headers.range) {
    reqHeaders.Range = clientReq.headers.range;
  }

  const upstreamReq = transport.request(
    parsed,
    {
      method: clientReq.method === 'HEAD' ? 'HEAD' : 'GET',
      headers: reqHeaders,
    },
    (upstreamRes) => {
      const status = upstreamRes.statusCode || 200;
      if ([301, 302, 303, 307, 308].includes(status) && upstreamRes.headers.location && redirects < 3) {
        upstreamRes.resume();
        proxyUpstreamRequest(upstreamRes.headers.location, upstreamHeaders, clientReq, clientRes, redirects + 1);
        return;
      }

      const outHeaders = {
        'Content-Type': upstreamRes.headers['content-type'] || 'video/mp4',
        'Accept-Ranges': upstreamRes.headers['accept-ranges'] || 'bytes',
        'Access-Control-Allow-Origin': '*',
      };
      if (upstreamRes.headers['content-length']) {
        outHeaders['Content-Length'] = upstreamRes.headers['content-length'];
      }
      if (upstreamRes.headers['content-range']) {
        outHeaders['Content-Range'] = upstreamRes.headers['content-range'];
      }

      clientRes.writeHead(status, outHeaders);
      if (clientReq.method === 'HEAD') {
        upstreamRes.resume();
        clientRes.end();
        return;
      }

      upstreamRes.pipe(clientRes);
      clientReq.on('close', () => {
        upstreamRes.destroy();
      });
    },
  );

  upstreamReq.on('error', () => {
    if (!clientRes.headersSent) {
      clientRes.writeHead(502);
    }
    clientRes.end();
  });

  upstreamReq.end();
}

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
    this.castType = null;
    this.mediaServer = null;
    this.mediaPort = 0;
    this.activeStreams = new Map();
    this.currentVolume = 0.8;
    this.currentMuted = false;
  }

  async ensureMediaServer() {
    if (this.mediaServer) return this.mediaPort;
    return new Promise((resolve, reject) => {
      const server = http.createServer((req, res) => {
        const cleanPath = (req.url || '/').split('?')[0];
        const m = /^\/cast-media\/([a-f0-9]+)\.mp4$/i.exec(cleanPath);
        const streamEntry = m ? this.activeStreams.get(m[1]) : null;
        if (!streamEntry) {
          res.writeHead(404);
          res.end();
          return;
        }
        proxyUpstreamRequest(streamEntry.url, streamEntry.headers, req, res);
      });
      server.on('error', reject);
      server.listen(0, '0.0.0.0', () => {
        this.mediaServer = server;
        this.mediaPort = server.address().port;
        resolve(this.mediaPort);
      });
    });
  }

  async connect(device, syncContext = {}) {
    this.disconnect();

    const castType = syncContext.castType === 'tv90_app' || !syncContext.videoId ? 'tv90_app' : 'exact';
    this.castType = castType;
    this.device = device;

    if (castType === 'exact') {
      return this.connectExactMedia(device, syncContext);
    }
    return this.connectTv90App(device, syncContext);
  }

  async connectExactMedia(device, syncContext) {
    this.emitEvent({ status: 'connecting', castType: 'exact', device });

    const stream = await extractDirectStream(syncContext.videoId);
    const port = await this.ensureMediaServer();
    const lanIp = getLocalLanIp();
    const token = crypto.randomBytes(12).toString('hex');
    this.activeStreams.clear();
    this.activeStreams.set(token, stream);

    const mediaUrl = `http://${lanIp}:${port}/cast-media/${token}.mp4`;
    const chNum = syncContext.channelNumber ? String(syncContext.channelNumber).padStart(2, '0') : '';
    const chLabel = chNum && syncContext.channelName ? `CH ${chNum} ${syncContext.channelName} • TV 90` : 'TV 90';

    return new Promise((resolve, reject) => {
      const client = new Client();
      this.client = client;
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

      client.connect({ host: device.host, port: device.port || 8009 }, () => {
        client.getVolume((_vErr, vol) => {
          if (vol && typeof vol.level === 'number') this.currentVolume = vol.level;
          if (vol && typeof vol.muted === 'boolean') this.currentMuted = vol.muted;
        });

        client.launch(DefaultMediaReceiver, (err, player) => {
          if (err || !player) {
            fail(err || new Error('Falha ao iniciar player no Chromecast'));
            return;
          }
          this.app = player;

          player.on('status', (status) => {
            this.emitEvent({
              status: 'connected',
              castType: 'exact',
              device,
              playerState: status.playerState,
              state: {
                ch: syncContext.channelNumber,
                name: syncContext.channelName,
                title: syncContext.title || stream.title,
                currentTime: status.currentTime,
                idleReason: status.idleReason,
              },
            });
          });

          player.on('close', () => {
            this.app = null;
            this.emitEvent({ status: 'idle' });
          });

          const media = {
            contentId: mediaUrl,
            contentType: 'video/mp4',
            streamType: 'BUFFERED',
            metadata: {
              type: 0,
              metadataType: 0,
              title: syncContext.title || stream.title,
              subtitle: chLabel,
            },
          };

          const startAt = Math.max(0, Math.floor(Number(syncContext.currentTime || 0)));
          player.load(media, { autoplay: true, currentTime: startAt }, (loadErr, status) => {
            if (loadErr) {
              fail(loadErr);
              return;
            }
            settled = true;
            this.emitEvent({
              status: 'connected',
              castType: 'exact',
              device,
              playerState: status?.playerState || 'BUFFERING',
              state: {
                ch: syncContext.channelNumber,
                name: syncContext.channelName,
                title: syncContext.title || stream.title,
                currentTime: startAt,
              },
            });
            resolve({ ok: true, device, castType: 'exact' });
          });
        });
      });
    });
  }

  connectTv90App(device, syncContext) {
    return new Promise((resolve, reject) => {
      const client = new Client();
      this.client = client;
      let settled = false;
      let synced = false;
      let powerSent = false;

      const fail = (err) => {
        if (settled) return;
        settled = true;
        this.disconnect();
        this.emitEvent({ status: 'error', error: err.message || String(err) });
        reject(err);
      };

      const applySync = (app) => {
        if (synced) return;
        synced = true;

        const modeMap = {
          PADRAO: 'mode-padrao',
          AOVIVO: 'mode-aovivo',
          KIDS: 'mode-kids',
          MUSICA: 'mode-musica',
        };
        const shortcut = syncContext.mode ? modeMap[syncContext.mode] : null;
        if (shortcut) {
          setTimeout(() => {
            try {
              app.sendCmd('shortcut', shortcut);
            } catch {
              // ignore
            }
          }, 200);
        }

        if (syncContext.channelNumber) {
          const digits = String(syncContext.channelNumber).split('');
          digits.forEach((d, idx) => {
            setTimeout(() => {
              try {
                app.sendCmd('digit', d);
              } catch {
                // ignore
              }
            }, 900 + idx * 180);
          });
        }
      };

      client.on('error', (err) => {
        this.emitEvent({ status: 'error', error: err.message || String(err) });
        if (!settled) fail(err);
      });

      this.emitEvent({ status: 'connecting', castType: 'tv90_app', device });

      client.connect({ host: device.host, port: device.port || 8009 }, () => {
        client.launch(Tv90CastApp, (err, app) => {
          if (err || !app) {
            fail(err || new Error('Falha ao iniciar receptor TV 90 no Chromecast'));
            return;
          }
          this.app = app;

          app.on('tv90Message', (msg) => {
            if (!msg || !msg.state) return;
            this.emitEvent({ status: 'connected', castType: 'tv90_app', device, state: msg.state });

            if (!msg.state.powered && !powerSent) {
              powerSent = true;
              setTimeout(() => {
                try {
                  app.sendCmd('power');
                } catch {
                  // ignore
                }
              }, 300);
              return;
            }

            if (msg.state.powered && !synced) {
              // Aguarda fim da intro (~3.8s) para os dígitos não serem ignorados
              setTimeout(() => applySync(app), 3800);
            }
          });

          app.on('close', () => {
            this.app = null;
            this.emitEvent({ status: 'idle' });
          });

          settled = true;
          this.emitEvent({ status: 'connected', castType: 'tv90_app', device });
          app.sendCmd('hello');

          // Fallback caso o receiver já esteja ligado ou demore a enviar state
          setTimeout(() => {
            if (!synced && this.app === app) applySync(app);
          }, 6500);

          resolve({ ok: true, device, castType: 'tv90_app' });
        });
      });
    });
  }

  sendCommand(cmd, arg) {
    if (!this.app) {
      throw new Error('Nenhuma transmissão ativa no momento.');
    }

    if (this.castType === 'exact') {
      switch (cmd) {
        case 'play':
          this.app.play(() => {});
          break;
        case 'pause':
          this.app.pause(() => {});
          break;
        case 'volup':
          this.currentMuted = false;
          this.currentVolume = Math.min(1, Number((this.currentVolume + 0.1).toFixed(2)));
          this.client?.setVolume({ level: this.currentVolume, muted: false }, () => {});
          break;
        case 'voldown':
          this.currentVolume = Math.max(0, Number((this.currentVolume - 0.1).toFixed(2)));
          this.client?.setVolume({ level: this.currentVolume }, () => {});
          break;
        case 'mute':
          this.currentMuted = !this.currentMuted;
          this.client?.setVolume({ muted: this.currentMuted }, () => {});
          break;
        case 'power':
          this.disconnect();
          break;
        default:
          break;
      }
      return { ok: true };
    }

    this.app.sendCmd(cmd, arg);
    return { ok: true };
  }

  disconnect() {
    this.activeStreams.clear();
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
    this.castType = null;
    this.emitEvent({ status: 'idle' });
  }

  shutdown() {
    this.disconnect();
    if (this.mediaServer) {
      try {
        this.mediaServer.close();
      } catch {
        // ignore
      }
      this.mediaServer = null;
    }
  }
}

module.exports = {
  discoverCastDevices,
  CastSessionManager,
};
