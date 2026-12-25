import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';

const here = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(here, '..', 'public');

export function publicConfig(config) {
  return {
    version: config.version,
    points: config.points,
    gravity: config.gravity,
    limits: config.limits,
    round: config.round,
    tick: config.tick,
    zones: config.zones,
    mountains: config.mountains,
    commentKeywords: config.commentKeywords,
    giftRules: config.giftRules,
    giftFallback: config.giftFallback,
    audio: config.audio,
  };
}

export function createHttpApp({ engine, live, config, startedAt = Date.now() }) {
  const app = express();
  app.disable('x-powered-by');

  app.get('/health', (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({
      ok: true,
      version: config.version,
      uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
      phase: engine.phase,
      altitude: engine.altitude,
      target: engine.target,
      live: live.state.status,
    });
  });

  app.get('/api/config', (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(publicConfig(config));
  });

  app.use(
    express.static(publicDir, {
      extensions: ['html'],
      etag: true,
      maxAge: process.env.NODE_ENV === 'production' ? '1h' : 0,
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache');
      },
    }),
  );

  app.use((req, res) => {
    res.status(404).json({ ok: false, error: 'not-found' });
  });

  return app;
}
