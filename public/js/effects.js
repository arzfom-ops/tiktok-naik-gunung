import { clamp } from './format.js';

const HEART_COLORS = ['#ff5d8f', '#ff8fab', '#ffb3c6', '#ff2d55'];
const SPARK_COLORS = ['#ffd166', '#ffe9a8', '#8be9fd', '#ff9f1c'];
const FIREWORK_COLORS = ['#ffd166', '#ff5d8f', '#68e1fd', '#b388ff', '#9dff8b', '#ffb347'];

function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

export class Effects {
  constructor() {
    this.particles = [];
    this.bubbles = [];
    this.quality = 'high';
    this.time = 0;
    this.shake = 0;
    this.flash = 0;
    this.flashColor = '255, 255, 255';
    this.anchor = { x: 0, y: 0 };
    this.altitude = 0;
    this.jetpack = 0;
    this.hit = 0;
    this.aura = 0;
    this.blizzard = 0;
    this.fireworksUntil = 0;
    this.nextFireworkAt = 0;
    this.snowAccumulator = 0;
    this.rock = null;
    this.phase = 'idle';
  }

  get cap() {
    return this.quality === 'low' ? 90 : 180;
  }

  get isJetpacking() {
    return this.jetpack > 0;
  }

  get isHit() {
    return this.hit > 0;
  }

  get blizzardIntensity() {
    return clamp(this.blizzard / 6, 0, 1);
  }

  reset() {
    this.particles = [];
    this.bubbles = [];
    this.shake = 0;
    this.flash = 0;
    this.jetpack = 0;
    this.hit = 0;
    this.aura = 0;
    this.blizzard = 0;
    this.fireworksUntil = 0;
    this.nextFireworkAt = 0;
    this.rock = null;
  }

  setQuality(quality) {
    this.quality = quality;
  }

  add(particle) {
    if (this.particles.length >= this.cap) this.particles.shift();
    this.particles.push(particle);
  }

  update(dt, { x, y, altitude, phase, width, height }) {
    this.time += dt;
    this.anchor.x = x;
    this.anchor.y = y;
    this.altitude = altitude;
    this.phase = phase;

    this.jetpack = Math.max(0, this.jetpack - dt);
    this.hit = Math.max(0, this.hit - dt);
    this.aura = Math.max(0, this.aura - dt);
    this.blizzard = Math.max(0, this.blizzard - dt);
    this.shake = Math.max(0, this.shake - dt * (this.shake * 5 + 6));
    this.flash = Math.max(0, this.flash - dt * 2.4);

    const snowing = altitude >= 2200 || this.blizzard > 0;
    const baseRate = altitude >= 2200 ? 12 : 0;
    const blizzardRate = this.blizzard > 0 ? 95 * this.blizzardIntensity : 0;
    this.snowAccumulator += (baseRate + blizzardRate) * dt;
    while (this.snowAccumulator >= 1) {
      this.snowAccumulator -= 1;
      this.add({
        type: 'snow',
        x: randomBetween(-40, width + 40),
        y: randomBetween(-60, -10),
        vx: this.blizzard > 0 ? randomBetween(-180, -60) : randomBetween(-18, 18),
        vy: this.blizzard > 0 ? randomBetween(220, 420) : randomBetween(28, 64),
        size: randomBetween(1.4, this.blizzard > 0 ? 4.2 : 3),
        life: 12,
        maxLife: 12,
        sway: randomBetween(0.6, 2.4),
      });
    }

    if (this.jetpack > 0) {
      for (let i = 0; i < 3; i += 1) {
        this.add({
          type: 'flame',
          x: x + randomBetween(-7, 7),
          y: y + 18,
          vx: randomBetween(-30, 30),
          vy: randomBetween(120, 260),
          size: randomBetween(4, 10),
          life: randomBetween(0.24, 0.5),
          maxLife: 0.5,
        });
      }
      if (Math.random() < 0.5) {
        this.add({
          type: 'smoke',
          x: x + randomBetween(-12, 12),
          y: y + 26,
          vx: randomBetween(-16, 16),
          vy: randomBetween(40, 90),
          size: randomBetween(8, 16),
          life: randomBetween(0.6, 1.2),
          maxLife: 1.2,
        });
      }
    }

    if (this.fireworksUntil > this.time && this.time >= this.nextFireworkAt) {
      this.nextFireworkAt = this.time + 0.28;
      this.burst(
        randomBetween(width * 0.16, width * 0.84),
        randomBetween(height * 0.08, height * 0.45),
        24,
      );
    }

    if (this.rock) {
      const rock = this.rock;
      rock.vy += 1250 * dt;
      rock.y += rock.vy * dt;
      rock.rot += rock.spin * dt;
      if (!rock.landed && rock.y >= y - 18) {
        rock.landed = true;
        rock.life = 0.75;
        this.shake = Math.max(this.shake, 16);
        this.flash = 0.7;
        this.flashColor = '255, 214, 170';
        for (let i = 0; i < 16; i += 1) {
          this.add({
            type: 'debris',
            x: x + randomBetween(-30, 30),
            y: y + randomBetween(-6, 18),
            vx: randomBetween(-220, 220),
            vy: randomBetween(-260, 40),
            size: randomBetween(3, 8),
            life: randomBetween(0.4, 0.9),
            maxLife: 0.9,
            rot: Math.random() * Math.PI,
            spin: randomBetween(-10, 10),
          });
        }
      }
      if (rock.landed) {
        rock.life -= dt;
        if (rock.life <= 0) this.rock = null;
      }
    }

    const gravityScale = this.quality === 'low' ? 420 : 760;
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.type === 'heart') {
        p.vy -= 26 * dt;
        p.x += Math.sin(this.time * 3 + p.seed) * 22 * dt;
      } else if (p.type === 'snow') {
        p.x += Math.sin(this.time * p.sway + p.y * 0.02) * 12 * dt;
      } else if (p.type === 'fw') {
        p.vy += gravityScale * dt * 0.55;
      } else if (p.type === 'flame' || p.type === 'smoke') {
        p.vy -= 40 * dt;
        p.size *= 1 + dt * 0.6;
      } else if (p.type === 'debris') {
        p.vy += gravityScale * dt;
        p.rot += p.spin * dt;
      }
      if (p.y > height + 80 || p.y < -160 || p.x < -80 || p.x > width + 80) {
        if (p.type !== 'snow' || p.life < 11.5) this.particles.splice(i, 1);
      }
    }

    for (let i = this.bubbles.length - 1; i >= 0; i -= 1) {
      this.bubbles[i].ttl -= dt;
      if (this.bubbles[i].ttl <= 0) this.bubbles.splice(i, 1);
    }
  }

  getShakeOffset() {
    if (this.shake <= 0.2) return { x: 0, y: 0 };
    return {
      x: randomBetween(-this.shake, this.shake),
      y: randomBetween(-this.shake, this.shake),
    };
  }

  hearts(count = 6, x = this.anchor.x, y = this.anchor.y) {
    for (let i = 0; i < count; i += 1) {
      this.add({
        type: 'heart',
        x: x + randomBetween(-26, 26),
        y: y - randomBetween(0, 30),
        vx: randomBetween(-46, 46),
        vy: randomBetween(-120, -55),
        size: randomBetween(5, 11),
        life: randomBetween(0.8, 1.5),
        maxLife: 1.5,
        color: HEART_COLORS[Math.floor(Math.random() * HEART_COLORS.length)],
        seed: randomBetween(0, 6),
      });
    }
  }

  sparkle(count = 8, color = null) {
    for (let i = 0; i < count; i += 1) {
      this.add({
        type: 'spark',
        x: this.anchor.x + randomBetween(-22, 22),
        y: this.anchor.y + randomBetween(-30, 20),
        vx: randomBetween(-90, 90),
        vy: randomBetween(-110, 30),
        size: randomBetween(2, 5),
        life: randomBetween(0.4, 0.9),
        maxLife: 0.9,
        color: color ?? SPARK_COLORS[Math.floor(Math.random() * SPARK_COLORS.length)],
      });
    }
  }

  burst(x, y, count) {
    const color = FIREWORK_COLORS[Math.floor(Math.random() * FIREWORK_COLORS.length)];
    for (let i = 0; i < count; i += 1) {
      const angle = (Math.PI * 2 * i) / count + randomBetween(-0.12, 0.12);
      const speed = randomBetween(70, 190);
      this.add({
        type: 'fw',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: randomBetween(2, 4.4),
        life: randomBetween(0.8, 1.5),
        maxLife: 1.5,
        color,
      });
    }
  }

  handleGift(effect) {
    if (effect === 'jetpack') {
      this.jetpack = 1.4;
      this.sparkle(14, '#ffd166');
      this.shake = Math.max(this.shake, 4);
    } else if (effect === 'rock') {
      this.rock = {
        x: this.anchor.x + randomBetween(-18, 18),
        y: this.anchor.y - 340,
        vy: 220,
        rot: randomBetween(0, 6),
        spin: randomBetween(-2.4, 2.4),
        size: randomBetween(48, 68),
        landed: false,
        life: 1,
        points: this.buildRockShape(),
      };
      this.shake = Math.max(this.shake, 12);
      this.hit = 1;
      this.flash = 0.55;
      this.flashColor = '255, 190, 120';
    } else if (effect === 'blizzard') {
      this.blizzard = 6;
      this.hit = 0.8;
      this.shake = Math.max(this.shake, 22);
      this.flash = 0.8;
      this.flashColor = '210, 235, 255';
    } else {
      this.sparkle(6);
      this.hearts(2);
    }
  }

  buildRockShape() {
    const points = [];
    const count = 9;
    for (let i = 0; i < count; i += 1) {
      const angle = (Math.PI * 2 * i) / count;
      const radius = randomBetween(0.72, 1);
      points.push([Math.cos(angle) * radius, Math.sin(angle) * radius]);
    }
    return points;
  }

  addBubble({ name, text, keyword = false }) {
    const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
    this.bubbles.push({
      name: String(name ?? 'Penonton').slice(0, 20),
      text: clean.length > 34 ? `${clean.slice(0, 33)}…` : clean,
      ttl: 4.2,
      max: 4.2,
      keyword,
    });
    while (this.bubbles.length > 3) this.bubbles.shift();
  }

  startFireworks(durationMs = 6000) {
    this.fireworksUntil = this.time + durationMs / 1000;
    this.nextFireworkAt = this.time;
    this.burst(this.anchor.x, this.anchor.y - 120, 30);
  }

  drawBack(ctx, width) {
    if (this.aura > 0 || this.phase === 'finish') {
      const pulse = 0.5 + Math.sin(this.time * 6) * 0.2;
      const radius = width * (0.16 + pulse * 0.02);
      const gradient = ctx.createRadialGradient(this.anchor.x, this.anchor.y, 2, this.anchor.x, this.anchor.y, radius);
      gradient.addColorStop(0, `rgba(255, 214, 102, ${0.42 * (this.aura > 0 ? 1 : 0.6)})`);
      gradient.addColorStop(1, 'rgba(255, 214, 102, 0)');
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(this.anchor.x, this.anchor.y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawFront(ctx, width, height) {
    ctx.save();
    for (const p of this.particles) {
      const alpha = clamp(p.life / Math.min(p.maxLife, 1), 0, 1);
      if (p.type === 'heart') this.drawHeart(ctx, p, alpha);
      else if (p.type === 'spark') this.drawSpark(ctx, p, alpha);
      else if (p.type === 'snow') this.drawSnow(ctx, p, alpha);
      else if (p.type === 'flame') this.drawFlame(ctx, p, alpha);
      else if (p.type === 'smoke') this.drawSmoke(ctx, p, alpha);
      else if (p.type === 'debris') this.drawDebris(ctx, p, alpha);
      else if (p.type === 'fw') this.drawFirework(ctx, p, alpha);
    }

    if (this.rock) this.drawRock(ctx, this.rock);
    ctx.restore();

    if (this.blizzard > 0) this.drawBlizzard(ctx, width, height);
    if (this.flash > 0) {
      ctx.fillStyle = `rgba(${this.flashColor}, ${this.flash * 0.4})`;
      ctx.fillRect(0, 0, width, height);
    }
    this.drawBubbles(ctx, width);
  }

  drawHeart(ctx, p, alpha) {
    const size = p.size;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color ?? '#ff5d8f';
    ctx.beginPath();
    ctx.moveTo(0, size * 0.35);
    ctx.bezierCurveTo(size, -size * 0.35, size * 0.45, -size, 0, -size * 0.42);
    ctx.bezierCurveTo(-size * 0.45, -size, -size, -size * 0.35, 0, size * 0.35);
    ctx.fill();
    ctx.restore();
  }

  drawSpark(ctx, p, alpha) {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  drawSnow(ctx, p, alpha) {
    ctx.globalAlpha = alpha * 0.85;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  drawFlame(ctx, p, alpha) {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.life > 0.18 ? '#ffd166' : '#ff8a3d';
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * 0.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  drawSmoke(ctx, p, alpha) {
    ctx.globalAlpha = alpha * 0.3;
    ctx.fillStyle = '#c9d2de';
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  drawDebris(ctx, p, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.fillStyle = '#5a4636';
    ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.8);
    ctx.restore();
  }

  drawFirework(ctx, p, alpha) {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = alpha * 0.35;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  drawRock(ctx, rock) {
    ctx.save();
    ctx.translate(rock.x, rock.y);
    ctx.rotate(rock.rot);
    const size = rock.size;
    ctx.fillStyle = '#4c4038';
    ctx.beginPath();
    rock.points.forEach(([px, py], index) => {
      const x = px * size;
      const y = py * size;
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.beginPath();
    ctx.moveTo(-size * 0.3, -size * 0.2);
    ctx.lineTo(size * 0.1, size * 0.25);
    ctx.stroke();
    if (!rock.landed) {
      ctx.globalAlpha = 0.25;
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.ellipse(0, size * 1.6, size * 0.7, size * 0.2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawBlizzard(ctx, width, height) {
    const strength = this.blizzardIntensity;
    const gradient = ctx.createLinearGradient(0, 0, width, 0);
    gradient.addColorStop(0, `rgba(214, 236, 255, ${0.2 * strength})`);
    gradient.addColorStop(0.5, `rgba(255, 255, 255, ${0.34 * strength})`);
    gradient.addColorStop(1, `rgba(188, 218, 248, ${0.2 * strength})`);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = `rgba(255, 255, 255, ${0.25 * strength})`;
    ctx.lineWidth = 2;
    for (let i = 0; i < 7; i += 1) {
      const y = ((this.time * 220 + i * height * 0.16) % (height + 80)) - 40;
      ctx.beginPath();
      ctx.moveTo(-20, y);
      ctx.bezierCurveTo(width * 0.3, y + 20, width * 0.6, y - 18, width + 20, y + 14);
      ctx.stroke();
    }
  }

  drawBubbles(ctx, width) {
    if (this.bubbles.length === 0) return;
    const fontSize = clamp(width * 0.037, 11, 15);
    const padding = fontSize * 0.7;
    let offsetY = 62;
    ctx.textBaseline = 'middle';
    for (let i = this.bubbles.length - 1; i >= 0; i -= 1) {
      const bubble = this.bubbles[i];
      const fade = clamp(Math.min(bubble.ttl, 0.8) / 0.8, 0, 1);
      const nameFont = `700 ${fontSize}px system-ui, -apple-system, sans-serif`;
      const bodyFont = `500 ${fontSize}px system-ui, -apple-system, sans-serif`;
      ctx.font = nameFont;
      const nameWidth = ctx.measureText(bubble.name).width;
      ctx.font = bodyFont;
      const textWidth = ctx.measureText(bubble.text).width;
      const boxWidth = Math.min(width * 0.86, Math.max(nameWidth, textWidth) + padding * 2);
      const boxHeight = fontSize * 2.6;
      const x = clamp(this.anchor.x - boxWidth / 2, 8, width - boxWidth - 8);
      const y = this.anchor.y - offsetY - boxHeight;

      ctx.globalAlpha = fade;
      ctx.fillStyle = 'rgba(11, 16, 27, 0.86)';
      this.roundRect(ctx, x, y, boxWidth, boxHeight, 10);
      ctx.fill();
      ctx.strokeStyle = bubble.keyword ? 'rgba(255, 209, 102, 0.9)' : 'rgba(120, 200, 255, 0.45)';
      ctx.lineWidth = 1.2;
      this.roundRect(ctx, x, y, boxWidth, boxHeight, 10);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(this.anchor.x - 6, y + boxHeight);
      ctx.lineTo(this.anchor.x + 6, y + boxHeight);
      ctx.lineTo(this.anchor.x, y + boxHeight + 8);
      ctx.closePath();
      ctx.fillStyle = 'rgba(11, 16, 27, 0.86)';
      ctx.fill();

      ctx.textAlign = 'left';
      ctx.font = nameFont;
      ctx.fillStyle = bubble.keyword ? '#ffd166' : '#7fd6ff';
      ctx.fillText(bubble.name, x + padding, y + boxHeight * 0.32, boxWidth - padding * 2);
      ctx.font = bodyFont;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.fillText(bubble.text, x + padding, y + boxHeight * 0.7, boxWidth - padding * 2);
      ctx.globalAlpha = 1;

      offsetY += boxHeight + 8;
    }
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
