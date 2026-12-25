import { clamp, formatNumber, paletteAt } from './format.js';
import { Effects } from './effects.js';

const VISIBLE_METERS = 250;

function hashNoise(value) {
  const v = Math.sin(value * 12.9898) * 43758.5453;
  return v - Math.floor(v);
}

export class Scene {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.effects = new Effects();
    this.zones = [];
    this.width = 360;
    this.height = 640;
    this.dpr = 1;
    this.ppm = 2.56;
    this.anchorY = 384;
    this.cameraAlt = 0;
    this.displayAlt = 0;
    this.prevAltitude = 0;
    this.target = 3000;
    this.phase = 'idle';
    this.gravityActive = false;
    this.time = 0;
    this.animT = 0;
    this.climbing = false;
    this.hop = 0;
    this.quality = 'high';
    this.fps = 60;
    this.fpsAccumulator = 0;
    this.fpsFrames = 0;
    this.stars = [];
    this.clouds = [];

    this.buildStars();
    this.buildClouds();
    this.resize = this.resize.bind(this);
    this.resizeObserver = new ResizeObserver(this.resize);
    this.resizeObserver.observe(canvas);
    window.addEventListener('orientationchange', () => setTimeout(this.resize, 260));
    this.resize();
  }

  setConfig(config) {
    this.zones = config?.zones ?? [];
    this.target = config?.limits?.defaultTarget ?? 3000;
    this.resize();
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    this.width = Math.max(1, Math.round(rect.width || 360));
    this.height = Math.max(1, Math.round(rect.height || 640));
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.ppm = this.height / VISIBLE_METERS;
    this.anchorY = this.height * 0.6;
    this.buildStars();
    this.buildClouds();
  }

  buildStars() {
    this.stars = [];
    for (let i = 0; i < 85; i += 1) {
      this.stars.push({
        x: hashNoise(i * 3.1),
        y: hashNoise(i * 7.7) * 0.55,
        size: 0.6 + hashNoise(i * 1.3) * 1.7,
        phase: hashNoise(i * 5.9) * Math.PI * 2,
      });
    }
  }

  buildClouds() {
    this.clouds = [];
    for (let i = 0; i < 7; i += 1) {
      this.clouds.push({
        worldAlt: 480 + i * 360 + hashNoise(i * 2.3) * 180,
        x: hashNoise(i * 4.1) * 0.8 + 0.1,
        scale: 0.6 + hashNoise(i * 6.2) * 0.9,
        speed: 4 + hashNoise(i * 8.4) * 8,
      });
    }
  }

  setTarget(target) {
    this.target = Math.max(100, Number(target) || 3000);
  }

  resetRound() {
    this.displayAlt = 0;
    this.cameraAlt = 0;
    this.prevAltitude = 0;
    this.animT = 0;
    this.hop = 0;
    this.effects.reset();
  }

  handleEvent(event) {
    if (!event) return;
    if (event.kind === 'like') {
      const hearts = clamp(2 + Math.round((event.count ?? 1) / 3), 2, 14);
      this.effects.hearts(hearts);
    } else if (event.kind === 'comment') {
      this.hop = 1;
      this.effects.addBubble({ name: event.user?.name, text: event.text, keyword: Boolean(event.keyword) });
      this.effects.sparkle(event.keyword ? 10 : 5, event.keyword ? '#ffd166' : '#7fd6ff');
    } else if (event.kind === 'follow') {
      this.hop = 1;
      this.effects.aura = 2.2;
      this.effects.sparkle(16, '#ffd166');
      this.effects.hearts(4);
    } else if (event.kind === 'gift') {
      this.effects.handleGift(event.effect);
    } else if (event.kind === 'win') {
      this.effects.startFireworks(event.finishMs ?? 6000);
    } else if (event.kind === 'round:start') {
      this.resetRound();
    }
  }

  update(dt, state) {
    if (!state) return;
    this.time += dt;
    this.phase = state.phase;
    this.gravityActive = Boolean(state.gravity?.active);
    if (state.target && state.target !== this.target) this.setTarget(state.target);

    const delta = state.altitude - this.displayAlt;
    this.displayAlt += delta * clamp(dt * 7, 0, 1);
    if (Math.abs(delta) < 0.05) this.displayAlt = state.altitude;

    this.climbing = state.altitude > this.prevAltitude + 0.02;
    this.prevAltitude = state.altitude;

    const climbingSpeed = this.climbing ? 7 : this.gravityActive ? 2.4 : 1.6;
    this.animT += dt * climbingSpeed;
    this.hop = Math.max(0, this.hop - dt * 2.4);
    this.cameraAlt = this.displayAlt + Math.sin(this.time * 1.4) * 0.9;

    this.effects.update(dt, {
      x: this.climberX(),
      y: this.anchorY,
      altitude: this.displayAlt,
      phase: state.phase,
      width: this.width,
      height: this.height,
    });

    this.trackFps(dt);
  }

  trackFps(dt) {
    this.fpsAccumulator += dt;
    this.fpsFrames += 1;
    if (this.fpsAccumulator < 1.2) return;
    this.fps = this.fpsFrames / this.fpsAccumulator;
    this.fpsAccumulator = 0;
    this.fpsFrames = 0;
    const nextQuality = this.fps < 45 ? 'low' : 'high';
    if (nextQuality !== this.quality) {
      this.quality = nextQuality;
      this.effects.setQuality(nextQuality);
    }
  }

  climberX() {
    const sway = Math.sin(this.time * 1.7) * (this.climbing ? 3.2 : 1.2);
    return this.width * 0.5 + sway;
  }

  screenY(worldAlt) {
    return this.anchorY - (worldAlt - this.cameraAlt) * this.ppm;
  }

  render(state) {
    if (this.zones.length === 0) return;
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const palette = paletteAt(this.zones, this.displayAlt);
    const shake = this.effects.getShakeOffset();

    ctx.save();
    ctx.translate(shake.x, shake.y);
    this.drawSky(ctx, palette);
    this.drawStars(ctx);
    this.drawSunMoon(ctx);
    this.drawRidges(ctx, palette);
    this.drawClouds(ctx, palette);
    this.drawCliffs(ctx, palette);
    this.drawLedges(ctx, palette);
    this.drawProps(ctx, palette);
    this.drawSummit(ctx, palette);
    this.drawMarkers(ctx, palette);
    this.effects.drawBack(ctx, this.width);
    this.drawClimber(ctx, palette);
    this.effects.drawFront(ctx, this.width, this.height);
    if (this.quality === 'low') this.drawQualityBadge(ctx);
    ctx.restore();
  }

  drawSky(ctx, palette) {
    const gradient = ctx.createLinearGradient(0, 0, 0, this.height);
    gradient.addColorStop(0, palette.skyTop);
    gradient.addColorStop(1, palette.skyBottom);
    ctx.fillStyle = gradient;
    ctx.fillRect(-20, -20, this.width + 40, this.height + 40);
  }

  drawStars(ctx) {
    const alpha = clamp((this.displayAlt - 2000) / 900, 0, 0.95);
    if (alpha <= 0.02) return;
    ctx.save();
    for (const star of this.stars) {
      const twinkle = 0.65 + Math.sin(this.time * 2.2 + star.phase) * 0.35;
      ctx.globalAlpha = alpha * twinkle;
      ctx.fillStyle = '#fdf6e3';
      ctx.beginPath();
      ctx.arc(star.x * this.width, star.y * this.height, star.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawSunMoon(ctx) {
    const sunAlpha = 1 - clamp((this.displayAlt - 1500) / 1200, 0, 1);
    if (sunAlpha > 0.02) {
      const x = this.width * 0.78;
      const y = this.height * 0.14;
      const radius = this.width * 0.085;
      const glow = ctx.createRadialGradient(x, y, radius * 0.2, x, y, radius * 2.6);
      glow.addColorStop(0, `rgba(255, 243, 196, ${0.85 * sunAlpha})`);
      glow.addColorStop(1, 'rgba(255, 210, 120, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, radius * 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = sunAlpha;
      ctx.fillStyle = '#fff4c9';
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    const moonAlpha = clamp((this.displayAlt - 2100) / 700, 0, 1);
    if (moonAlpha > 0.02) {
      const x = this.width * 0.2;
      const y = this.height * 0.12;
      const radius = this.width * 0.06;
      ctx.globalAlpha = moonAlpha;
      ctx.fillStyle = '#eef4ff';
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(150, 170, 205, 0.5)';
      ctx.beginPath();
      ctx.arc(x - radius * 0.28, y - radius * 0.2, radius * 0.22, 0, Math.PI * 2);
      ctx.arc(x + radius * 0.3, y + radius * 0.25, radius * 0.16, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  drawRidges(ctx, palette) {
    this.drawRidgeLayer(ctx, palette.far, 0.5, 0.47, 0.16, 0.0016);
    this.drawRidgeLayer(ctx, palette.mid, 0.72, 0.63, 0.2, 0.0026);
  }

  drawRidgeLayer(ctx, color, alpha, base, amplitude, frequency) {
    const phase = this.cameraAlt * frequency;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-20, this.height + 20);
    const step = Math.max(12, this.width / 26);
    for (let x = -20; x <= this.width + 20; x += step) {
      const y =
        this.height * base +
        Math.sin(x * 0.011 + phase) * this.height * amplitude +
        Math.sin(x * 0.029 - phase * 1.6) * this.height * amplitude * 0.42;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(this.width + 20, this.height + 20);
    ctx.closePath();
    ctx.fill();

    ctx.globalAlpha = alpha * 0.75;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    let started = false;
    for (let x = -20; x <= this.width + 20; x += step) {
      const y =
        this.height * base +
        Math.sin(x * 0.011 + phase) * this.height * amplitude +
        Math.sin(x * 0.029 - phase * 1.6) * this.height * amplitude * 0.42;
      if (!started) {
        ctx.moveTo(x, y);
        started = true;
      } else {
        ctx.lineTo(x, y);
      }
    }
    ctx.stroke();
    ctx.restore();
  }

  drawClouds(ctx, palette) {
    ctx.save();
    for (const cloud of this.clouds) {
      const y = this.screenY(cloud.worldAlt * 0.55 + 260);
      if (y < -80 || y > this.height + 80) continue;
      const x = ((cloud.x * this.width + this.time * cloud.speed) % (this.width + 260)) - 130;
      const scale = cloud.scale * this.width * 0.12;
      ctx.globalAlpha = 0.16 + 0.1 * Math.sin(this.time * 0.6 + cloud.worldAlt);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(x, y, scale, scale * 0.34, 0, 0, Math.PI * 2);
      ctx.ellipse(x + scale * 0.7, y + scale * 0.1, scale * 0.7, scale * 0.28, 0, 0, Math.PI * 2);
      ctx.ellipse(x - scale * 0.8, y + scale * 0.12, scale * 0.55, scale * 0.24, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawCliffs(ctx, palette) {
    this.drawCliffSide(ctx, palette, -1);
    this.drawCliffSide(ctx, palette, 1);
  }

  drawCliffSide(ctx, palette, side) {
    const w = this.width;
    const h = this.height;
    const steps = 22;
    const inner = side < 0 ? w * 0.15 : w * 0.85;
    ctx.beginPath();
    ctx.moveTo(side < 0 ? -10 : w + 10, -20);
    for (let i = 0; i <= steps; i += 1) {
      const y = (i / steps) * (h + 40) - 20;
      const worldAlt = this.cameraAlt + (this.anchorY - y) / this.ppm;
      const noise = hashNoise(worldAlt * 0.42 + (side < 0 ? 0 : 57));
      const offset = (noise - 0.5) * w * 0.07;
      ctx.lineTo(inner + (side < 0 ? offset : -offset), y);
    }
    ctx.lineTo(side < 0 ? -10 : w + 10, h + 20);
    ctx.closePath();
    const gradient = ctx.createLinearGradient(side < 0 ? 0 : w, 0, inner, 0);
    gradient.addColorStop(0, palette.near);
    gradient.addColorStop(1, palette.mid);
    ctx.fillStyle = gradient;
    ctx.fill();

    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1;
    const startAlt = Math.floor((this.cameraAlt - 60) / 9) * 9;
    for (let alt = startAlt; alt < this.cameraAlt + VISIBLE_METERS; alt += 9) {
      const y = this.screenY(alt);
      if (y < -10 || y > h + 10) continue;
      const jitter = hashNoise(alt * 0.77 + side) * w * 0.03;
      ctx.beginPath();
      ctx.moveTo(side < 0 ? 0 : w, y);
      ctx.lineTo(inner + (side < 0 ? jitter : -jitter) * 0.5, y + 3);
      ctx.stroke();
    }
    ctx.restore();

    if (this.displayAlt > 2100) {
      ctx.save();
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = '#f2f8ff';
      for (let alt = Math.floor((this.cameraAlt - 40) / 26) * 26; alt < this.cameraAlt + VISIBLE_METERS; alt += 26) {
        const y = this.screenY(alt);
        if (y < -10 || y > h + 10) continue;
        const size = 8 + hashNoise(alt) * 16;
        ctx.beginPath();
        ctx.ellipse(inner + (side < 0 ? size * 0.4 : -size * 0.4), y, size, size * 0.35, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  drawLedges(ctx, palette) {
    const startAlt = Math.floor((this.cameraAlt - 60) / 24) * 24;
    for (let alt = startAlt; alt < this.cameraAlt + VISIBLE_METERS; alt += 24) {
      const y = this.screenY(alt);
      if (y < -20 || y > this.height + 20) continue;
      const side = Math.abs(Math.round(alt / 24)) % 2 === 0 ? -1 : 1;
      const noise = hashNoise(alt * 0.31);
      const width = this.width * (0.05 + noise * 0.06);
      const x = side < 0 ? this.width * (0.03 + noise * 0.04) : this.width * (0.97 - width - noise * 0.04);
      ctx.fillStyle = palette.mid;
      this.roundRect(ctx, x, y, width, 5, 2);
      ctx.fill();
      if (alt > 2150) {
        ctx.fillStyle = 'rgba(245, 250, 255, 0.85)';
        this.roundRect(ctx, x, y - 3, width, 4, 2);
        ctx.fill();
      }
    }
  }

  drawProps(ctx, palette) {
    const startAlt = Math.floor((this.cameraAlt - 80) / 38) * 38;
    for (let alt = startAlt; alt < this.cameraAlt + VISIBLE_METERS; alt += 38) {
      if (alt < 0) continue;
      const y = this.screenY(alt);
      if (y < -50 || y > this.height + 50) continue;
      const side = hashNoise(alt * 2.1) > 0.5 ? 1 : -1;
      const x = side < 0 ? this.width * (0.03 + hashNoise(alt * 3.3) * 0.06) : this.width * (0.91 + hashNoise(alt * 3.7) * 0.06);
      const shelfWidth = this.width * 0.085;
      ctx.fillStyle = palette.mid;
      ctx.fillRect(side < 0 ? 0 : this.width - shelfWidth, y, shelfWidth, 4);

      if (alt < 140) {
        this.drawTent(ctx, x, y, side);
      } else if (alt < 500) {
        this.drawPine(ctx, x, y, palette, 0.6);
      } else if (alt < 1500) {
        this.drawPine(ctx, x, y, palette, 0.8 + hashNoise(alt) * 0.5);
      } else if (alt < 2200) {
        this.drawBoulder(ctx, x, y, palette);
      }
    }
  }

  drawTent(ctx, x, y, side) {
    const size = this.width * 0.045;
    ctx.save();
    ctx.fillStyle = '#e76f51';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (side < 0 ? size : -size), y + size * 0.9);
    ctx.lineTo(x + (side < 0 ? -size : size) * 0.2, y + size * 0.9);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 240, 200, 0.75)';
    ctx.fillRect(x - 1, y + size * 0.55, 3, size * 0.35);
    ctx.restore();
  }

  drawPine(ctx, x, y, palette, scale) {
    const height = this.width * 0.07 * scale;
    const width = height * 0.46;
    ctx.save();
    ctx.fillStyle = '#3d5a3a';
    ctx.fillRect(x - 1.5, y, 3, height * 0.22);
    ctx.fillStyle = palette.near;
    for (let i = 0; i < 3; i += 1) {
      const top = y - height * (0.18 + i * 0.24);
      const w = width * (1 - i * 0.22);
      ctx.beginPath();
      ctx.moveTo(x, top - height * 0.3);
      ctx.lineTo(x - w, top);
      ctx.lineTo(x + w, top);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  drawBoulder(ctx, x, y, palette) {
    const size = this.width * 0.035;
    ctx.save();
    ctx.fillStyle = '#6d6a63';
    ctx.beginPath();
    ctx.moveTo(x - size, y);
    ctx.lineTo(x - size * 0.5, y - size * 0.8);
    ctx.lineTo(x + size * 0.6, y - size * 0.65);
    ctx.lineTo(x + size, y);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.beginPath();
    ctx.ellipse(x, y - size * 0.6, size * 0.5, size * 0.16, -0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawSummit(ctx, palette) {
    const y = this.screenY(this.target);
    if (y < -160 || y > this.height + 40) return;
    const x = this.width * 0.5;
    const poleHeight = this.width * 0.2;
    const reached = this.phase === 'finish' || this.displayAlt >= this.target - 6;

    ctx.save();
    const glow = ctx.createRadialGradient(x, y, 4, x, y, this.width * 0.35);
    glow.addColorStop(0, `rgba(255, 214, 102, ${reached ? 0.5 : 0.22})`);
    glow.addColorStop(1, 'rgba(255, 214, 102, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, this.width * 0.35, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#e9e2d0';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y - poleHeight);
    ctx.stroke();

    const wave = Math.sin(this.time * 4) * 6;
    ctx.fillStyle = reached ? '#ffd166' : '#f2f2f2';
    ctx.beginPath();
    ctx.moveTo(x, y - poleHeight);
    ctx.quadraticCurveTo(x + this.width * 0.13, y - poleHeight + wave, x + this.width * 0.2, y - poleHeight + 6);
    ctx.lineTo(x + this.width * 0.2, y - poleHeight + 16);
    ctx.quadraticCurveTo(x + this.width * 0.1, y - poleHeight + 14 + wave, x, y - poleHeight + 14);
    ctx.closePath();
    ctx.fill();

    ctx.font = `700 ${clamp(this.width * 0.036, 11, 16)}px system-ui, sans-serif`;
    ctx.fillStyle = '#fff4d6';
    ctx.textAlign = 'center';
    ctx.fillText(`${formatNumber(this.target)} m`, x, y - poleHeight - 10);
    ctx.restore();
  }

  drawMarkers(ctx, palette) {
    const step = 500;
    ctx.save();
    ctx.font = `600 ${clamp(this.width * 0.028, 9, 12)}px system-ui, sans-serif`;
    ctx.textAlign = 'right';
    for (let alt = step; alt < this.target; alt += step) {
      const y = this.screenY(alt);
      if (y < 40 || y > this.height - 20) continue;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 1;
      ctx.setLineDash([5, 9]);
      ctx.beginPath();
      ctx.moveTo(this.width * 0.22, y);
      ctx.lineTo(this.width * 0.9, y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.fillText(`${formatNumber(alt)} m`, this.width * 0.9, y - 5);
    }
    ctx.restore();
  }

  drawClimber(ctx, palette) {
    const x = this.climberX();
    const y = this.anchorY;
    const u = clamp(this.width * 0.062, 17, 29);
    const hit = this.effects.isHit;
    const jet = this.effects.isJetpacking;
    const angle = hit ? Math.sin(this.time * 32) * 0.3 : this.climbing ? Math.sin(this.animT) * 0.04 : 0;
    const hopLift = this.hop > 0 ? Math.sin((1 - this.hop) * Math.PI) * u * 0.75 : 0;
    const lift = (jet ? -10 : 0) - hopLift;
    const ropeSwing = Math.sin(this.time * 1.2) * 4;

    ctx.save();
    ctx.strokeStyle = 'rgba(240, 232, 210, 0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + ropeSwing * 2, y - u * 3.4);
    ctx.quadraticCurveTo(x + 10 + ropeSwing, y - u * 2.4, x, y - u * 1.6);
    ctx.stroke();

    ctx.translate(x, y + lift);
    ctx.rotate(angle);

    const step = Math.sin(this.animT * 1.4);
    ctx.strokeStyle = '#2b3a4a';
    ctx.lineWidth = u * 0.14;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -u * 0.3);
    ctx.lineTo(-u * 0.32, u * 0.35 + step * u * 0.18);
    ctx.moveTo(0, -u * 0.3);
    ctx.lineTo(u * 0.32, u * 0.35 - step * u * 0.18);
    ctx.stroke();

    ctx.fillStyle = '#2f6f8f';
    this.roundRect(ctx, -u * 0.62, -u * 1.45, u * 0.45, u * 0.95, u * 0.15);
    ctx.fill();

    ctx.fillStyle = '#ff8a3d';
    this.roundRect(ctx, -u * 0.48, -u * 1.5, u * 0.96, u * 1.25, u * 0.24);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    this.roundRect(ctx, -u * 0.3, -u * 1.36, u * 0.18, u * 0.9, u * 0.09);
    ctx.fill();

    ctx.strokeStyle = '#ff8a3d';
    ctx.lineWidth = u * 0.13;
    const armSwing = Math.sin(this.animT * 1.4 + Math.PI) * 0.5;
    ctx.beginPath();
    ctx.moveTo(-u * 0.42, -u * 1.3);
    ctx.lineTo(-u * 0.78, -u * 0.95 + armSwing * u * 0.35);
    ctx.moveTo(u * 0.42, -u * 1.3);
    ctx.lineTo(u * 0.78, -u * 1.05 - armSwing * u * 0.35);
    ctx.stroke();

    ctx.fillStyle = '#f2c49b';
    ctx.beginPath();
    ctx.arc(0, -u * 1.76, u * 0.33, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.arc(0, -u * 1.82, u * 0.37, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(-u * 0.46, -u * 1.84, u * 0.92, u * 0.09);

    ctx.fillStyle = '#1d2b3a';
    ctx.beginPath();
    ctx.arc(-u * 0.1, -u * 1.74, u * 0.06, 0, Math.PI * 2);
    ctx.arc(u * 0.12, -u * 1.74, u * 0.06, 0, Math.PI * 2);
    ctx.fill();

    if (hit) {
      ctx.fillStyle = '#fff';
      for (let i = 0; i < 3; i += 1) {
        const a = this.time * 6 + i * 2.1;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * u * 0.7, -u * 2.2 + Math.sin(a) * u * 0.22, u * 0.09, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (jet) {
      ctx.fillStyle = '#9aa7b5';
      this.roundRect(ctx, -u * 0.42, -u * 1.18, u * 0.15, u * 0.7, u * 0.06);
      ctx.fill();
      this.roundRect(ctx, u * 0.27, -u * 1.18, u * 0.15, u * 0.7, u * 0.06);
      ctx.fill();
      ctx.fillStyle = '#ffd166';
      ctx.beginPath();
      ctx.ellipse(-u * 0.34, -u * 0.42, u * 0.11, u * 0.3, 0, 0, Math.PI * 2);
      ctx.ellipse(u * 0.34, -u * 0.42, u * 0.11, u * 0.3, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  drawQualityBadge(ctx) {
    ctx.save();
    ctx.font = '600 10px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.textAlign = 'left';
    ctx.fillText(`mode hemat · ${Math.round(this.fps)} fps`, 10, this.height * 0.735);
    ctx.restore();
  }

  roundRect(ctx, x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + width, y, x + width, y + height, r);
    ctx.arcTo(x + width, y + height, x, y + height, r);
    ctx.arcTo(x, y + height, x, y, r);
    ctx.arcTo(x, y, x + width, y, r);
    ctx.closePath();
  }
}
