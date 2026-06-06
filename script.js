/**
 * CATCH MY HEART ❤️ — script.js
 * A romantic falling-hearts catcher game
 * Vanilla JS · Canvas 2D API · No external dependencies
 */

'use strict';

/* ══════════════════════════════════════════
   CONSTANTS & CONFIG
══════════════════════════════════════════ */
const CONFIG = {
  GAME_DURATION:      30,     // seconds
  STARTING_LIVES:     3,
  BASKET_WIDTH:       90,
  BASKET_HEIGHT:      46,
  BASKET_SPEED:       7.5,    // px per frame on desktop
  HEART_BASE_SPEED:   4.0,    // px per frame
  HEART_SPEED_INC:    0.5,    // added every 10s
  SPAWN_BASE_INTERVAL:1600,   // ms
  SPAWN_MIN_INTERVAL: 500,    // ms (fastest)
  GOLDEN_CHANCE:      0.10,   // 10 %
  BROKEN_CHANCE:      0.08,   // 8 %
  HEART_SIZE:         32,     // base radius in px
  CATCH_TOLERANCE:    14,     // extra px on each side
};

/* ══════════════════════════════════════════
   DOM REFERENCES
══════════════════════════════════════════ */
const canvas          = document.getElementById('gameCanvas');
const ctx             = canvas.getContext('2d');

const startScreen     = document.getElementById('startScreen');
const howScreen       = document.getElementById('howScreen');
const gameScreen      = document.getElementById('gameScreen');
const gameOverModal   = document.getElementById('gameOverModal');

const scoreDisplay    = document.getElementById('scoreDisplay');
const livesDisplay    = document.getElementById('livesDisplay');
const timerDisplay    = document.getElementById('timerDisplay');

const finalScore      = document.getElementById('finalScore');
const heartsCaught    = document.getElementById('heartsCaught');
const secretMessage   = document.getElementById('secretMessage');
const modalTitle      = document.getElementById('modalTitle');

const btnStart        = document.getElementById('btnStart');
const btnHow          = document.getElementById('btnHow');
const btnBackFromHow  = document.getElementById('btnBackFromHow');
const btnRestart      = document.getElementById('btnRestart');
const btnHome         = document.getElementById('btnHome');
const btnLeft         = document.getElementById('btnLeft');
const btnRight        = document.getElementById('btnRight');

const confettiContainer = document.getElementById('confettiContainer');
const bgHeartsEl      = document.getElementById('bgHearts');

/* ══════════════════════════════════════════
   GAME STATE
══════════════════════════════════════════ */
let state = {
  running:        false,
  score:          0,
  lives:          CONFIG.STARTING_LIVES,
  timeLeft:       CONFIG.GAME_DURATION,
  heartsCaught:   0,
  hearts:         [],
  particles:      [],
  basket:         { x: 0, y: 0, vx: 0 },
  keys:           { left: false, right: false },
  lastTime:       0,
  spawnTimer:     0,
  spawnInterval:  CONFIG.SPAWN_BASE_INTERVAL,
  difficultyTick: 0,
  animId:         null,
  gameTimerInterval: null,
};

/* ══════════════════════════════════════════
   AUDIO (simple Web Audio tones, optional)
══════════════════════════════════════════ */
let audioCtx = null;

function getAudioCtx() {
  if (!audioCtx) {
    try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); }
    catch (e) { /* silent */ }
  }
  return audioCtx;
}

function playTone(freq, duration = 0.12, type = 'sine', vol = 0.18) {
  try {
    const ac  = getAudioCtx();
    if (!ac) return;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ac.currentTime);
    gain.gain.setValueAtTime(vol, ac.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + duration);
    osc.start(ac.currentTime);
    osc.stop(ac.currentTime + duration);
  } catch (e) { /* silent */ }
}

function playCatchSound(type) {
  if (type === 'golden') {
    playTone(880, 0.1, 'sine', 0.2);
    setTimeout(() => playTone(1100, 0.12, 'sine', 0.15), 60);
    setTimeout(() => playTone(1320, 0.15, 'sine', 0.12), 130);
  } else if (type === 'broken') {
    playTone(220, 0.25, 'sawtooth', 0.12);
  } else {
    playTone(660, 0.08, 'sine', 0.15);
    setTimeout(() => playTone(880, 0.1, 'sine', 0.1), 50);
  }
}

function playMissSound() {
  playTone(180, 0.2, 'triangle', 0.1);
}

/* ══════════════════════════════════════════
   BACKGROUND HEARTS (DOM, decorative)
══════════════════════════════════════════ */
function spawnBgHeart() {
  const el = document.createElement('span');
  el.className = 'bg-heart';
  const emojis = ['❤️', '💕', '💗', '💖', '💓', '🌸', '✿'];
  el.textContent = emojis[Math.floor(Math.random() * emojis.length)];
  el.style.left    = Math.random() * 98 + '%';
  const dur  = 10 + Math.random() * 14;
  const delay = Math.random() * -18;
  el.style.animationDuration = dur + 's';
  el.style.animationDelay   = delay + 's';
  bgHeartsEl.appendChild(el);
  // Remove after a while to avoid DOM bloat
  setTimeout(() => el.remove(), (dur + Math.abs(delay) + 5) * 1000);
}

// Background hearts disabled

/* ══════════════════════════════════════════
   CANVAS RESIZE
══════════════════════════════════════════ */
function resizeCanvas() {
  canvas.width  = window.innerWidth;
  canvas.height = window.innerHeight;
  // Keep basket within bounds after resize
  if (state.basket.x + CONFIG.BASKET_WIDTH / 2 > canvas.width) {
    state.basket.x = canvas.width - CONFIG.BASKET_WIDTH / 2;
  }
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

/* ══════════════════════════════════════════
   HEART SPAWNING
══════════════════════════════════════════ */
function randomHeartType() {
  const r = Math.random();
  if (r < CONFIG.GOLDEN_CHANCE)                          return 'golden';
  if (r < CONFIG.GOLDEN_CHANCE + CONFIG.BROKEN_CHANCE)   return 'broken';
  return 'normal';
}

function spawnHeart() {
  const type  = randomHeartType();
  const size  = CONFIG.HEART_SIZE * (0.85 + Math.random() * 0.35);
  const speed = (CONFIG.HEART_BASE_SPEED + state.difficultyTick * CONFIG.HEART_SPEED_INC)
                * (0.75 + Math.random() * 0.5);
  const wobbleAmp   = 20 + Math.random() * 30;
  const wobbleSpeed = 1 + Math.random() * 2;
  const wobbleOff   = Math.random() * Math.PI * 2;
  const margin = size + 10;

  state.hearts.push({
    type,
    x:   margin + Math.random() * (canvas.width - 2 * margin),
    y:   -size - 10,
    vy:  speed,
    size,
    wobbleAmp,
    wobbleSpeed,
    wobbleOff,
    rotation: 0,
    rotSpeed: (Math.random() - 0.5) * 0.04,
    opacity:  1,
    t: 0,  // age in seconds
    glowPhase: Math.random() * Math.PI * 2,
  });
}

/* ══════════════════════════════════════════
   PARTICLE SYSTEM
══════════════════════════════════════════ */
function spawnParticles(x, y, type) {
  const count = type === 'golden' ? 20 : 12;
  const colors = type === 'golden'
    ? ['#fcd34d', '#f59e0b', '#fde68a', '#fff', '#ffb347']
    : type === 'broken'
    ? ['#9b2335', '#6b3a4a', '#c0392b', '#e74c3c']
    : ['#ff4d94', '#ff80b5', '#ffb3d1', '#d4a8ff', '#fff'];

  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i / count) + (Math.random() - 0.5) * 0.6;
    const speed = 2 + Math.random() * 5;
    state.particles.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 2,
      size: 3 + Math.random() * 6,
      color: colors[Math.floor(Math.random() * colors.length)],
      life: 1,
      decay: 0.025 + Math.random() * 0.03,
      gravity: 0.15,
    });
  }
}

/* ══════════════════════════════════════════
   DRAWING HELPERS
══════════════════════════════════════════ */

/** Draw a heart shape centred at (0,0) with given size */
function drawHeartShape(ctx, size) {
  const s = size * 0.95;
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.3);
  ctx.bezierCurveTo( s * 0.9, -s * 1.1,  s * 1.4,  s * 0.4,  0,  s);
  ctx.bezierCurveTo(-s * 1.4,  s * 0.4, -s * 0.9, -s * 1.1,  0, -s * 0.3);
  ctx.closePath();
}

/** Colour configuration per heart type */
function heartColors(type, glowPhase) {
  if (type === 'golden') {
    const pulse = 0.5 + 0.5 * Math.sin(glowPhase);
    return {
      fill:   `hsl(42, 100%, ${52 + pulse * 14}%)`,
      stroke: '#fff7c0',
      glow:   `rgba(255, 210, 50, ${0.5 + pulse * 0.35})`,
      glowSize: 18 + pulse * 10,
    };
  }
  if (type === 'broken') {
    return {
      fill:   '#7a1f30',
      stroke: '#c0392b',
      glow:   'rgba(155, 35, 53, 0.4)',
      glowSize: 12,
    };
  }
  // normal
  const hue = 330 + Math.sin(glowPhase * 0.5) * 20;
  return {
    fill:   `hsl(${hue}, 90%, 62%)`,
    stroke: 'rgba(255,255,255,0.5)',
    glow:   'rgba(255, 80, 150, 0.35)',
    glowSize: 10,
  };
}

function drawHeart(heart) {
  const { x, y, size, type, rotation, opacity, glowPhase, t } = heart;
  const colors = heartColors(type, glowPhase + t * 3);

  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.translate(x, y);
  ctx.rotate(rotation);

  // Glow
  ctx.shadowColor = colors.glow;
  ctx.shadowBlur  = colors.glowSize;

  // Fill
  const grad = ctx.createRadialGradient(-size * 0.2, -size * 0.3, size * 0.1,
                                          0,            0,            size * 1.2);
  grad.addColorStop(0, lighten(colors.fill, 30));
  grad.addColorStop(1, colors.fill);

  drawHeartShape(ctx, size);
  ctx.fillStyle = grad;
  ctx.fill();

  // Stroke
  ctx.strokeStyle = colors.stroke;
  ctx.lineWidth   = 1.5;
  ctx.stroke();

  // Broken heart crack mark
  if (type === 'broken') {
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -size * 0.6);
    ctx.lineTo(-size * 0.1, -size * 0.05);
    ctx.lineTo(size * 0.15, size * 0.1);
    ctx.lineTo(0, size * 0.55);
    ctx.stroke();
  }

  // Golden sparkle marks
  if (type === 'golden') {
    ctx.strokeStyle = 'rgba(255,255,220,0.7)';
    ctx.lineWidth   = 1;
    ctx.beginPath();
    ctx.moveTo(-size * 0.3, -size * 0.5);
    ctx.lineTo(-size * 0.35, -size * 0.15);
    ctx.stroke();
  }

  ctx.restore();
}

function lighten(hslStr, amount) {
  // Quick hack: if it's HSL string, bump lightness
  const m = hslStr.match(/hsl\((\d+),\s*(\d+)%,\s*(\d+)%\)/);
  if (!m) return hslStr;
  return `hsl(${m[1]}, ${m[2]}%, ${Math.min(100, +m[3] + amount)}%)`;
}

/** Draw the basket */
function drawBasket(bx, by) {
  const W = CONFIG.BASKET_WIDTH;
  const H = CONFIG.BASKET_HEIGHT;
  const x = bx - W / 2;
  const y = by - H / 2;
  const r = 14;

  ctx.save();

  // Outer glow
  ctx.shadowColor = 'rgba(255, 100, 180, 0.55)';
  ctx.shadowBlur  = 18;

  // Body gradient
  const grad = ctx.createLinearGradient(x, y, x, y + H);
  grad.addColorStop(0, 'rgba(255,255,255,0.38)');
  grad.addColorStop(1, 'rgba(255, 100, 180, 0.45)');

  // Rounded rect
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + W - r, y);
  ctx.quadraticCurveTo(x + W, y, x + W, y + r);
  ctx.lineTo(x + W, y + H - r);
  ctx.quadraticCurveTo(x + W, y + H, x + W - r, y + H);
  ctx.lineTo(x + r, y + H);
  ctx.quadraticCurveTo(x, y + H, x, y + H - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();

  ctx.fillStyle = grad;
  ctx.fill();

  ctx.strokeStyle = 'rgba(255, 200, 230, 0.7)';
  ctx.lineWidth   = 2;
  ctx.stroke();

  // Interior highlight
  ctx.shadowBlur = 0;
  ctx.beginPath();
  ctx.moveTo(x + r + 4, y + 5);
  ctx.lineTo(x + W - r - 4, y + 5);
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth   = 2;
  ctx.stroke();

  // Basket weave lines
  ctx.globalAlpha = 0.18;
  for (let i = 1; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(x + 10, y + (H / 4) * i);
    ctx.lineTo(x + W - 10, y + (H / 4) * i);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Heart emoji on basket
  ctx.globalAlpha = 0.75;
  ctx.shadowBlur  = 0;
  ctx.font        = `${Math.round(H * 0.55)}px serif`;
  ctx.textAlign   = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('🧺', bx, by + 2);

  ctx.restore();
}

/** Draw particles */
function drawParticles() {
  state.particles.forEach(p => {
    ctx.save();
    ctx.globalAlpha = p.life;
    ctx.fillStyle   = p.color;
    ctx.shadowColor = p.color;
    ctx.shadowBlur  = 4;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });
}

/* ══════════════════════════════════════════
   SCORE POP-UP
══════════════════════════════════════════ */
function showScorePopup(x, y, text, color) {
  const el = document.createElement('div');
  el.className   = 'score-popup';
  el.textContent = text;
  el.style.left  = `${x}px`;
  el.style.top   = `${y - 10}px`;
  el.style.color = color;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 950);
}

/* ══════════════════════════════════════════
   SCREEN SHAKE
══════════════════════════════════════════ */
function shakeScreen() {
  gameScreen.classList.remove('shake');
  void gameScreen.offsetWidth; // reflow
  gameScreen.classList.add('shake');
  gameScreen.addEventListener('animationend', () => {
    gameScreen.classList.remove('shake');
  }, { once: true });
}

/* ══════════════════════════════════════════
   UPDATE LOGIC
══════════════════════════════════════════ */
function update(dt) {
  const W = canvas.width;
  const H = canvas.height;
  const halfBW = CONFIG.BASKET_WIDTH / 2;

  // ── Basket movement ──
  if (state.keys.left)  state.basket.vx = -CONFIG.BASKET_SPEED;
  else if (state.keys.right) state.basket.vx = CONFIG.BASKET_SPEED;
  else state.basket.vx *= 0.78; // friction

  state.basket.x = Math.max(halfBW,
                     Math.min(W - halfBW, state.basket.x + state.basket.vx));

  // ── Spawn hearts ──
  state.spawnTimer += dt * 1000;
  if (state.spawnTimer >= state.spawnInterval) {
    state.spawnTimer = 0;
    spawnHeart();
    // Gradually reduce spawn interval
    state.spawnInterval = Math.max(
      CONFIG.SPAWN_MIN_INTERVAL,
      CONFIG.SPAWN_BASE_INTERVAL - (CONFIG.GAME_DURATION - state.timeLeft) * 16
    );
  }

  // ── Update hearts ──
  const basketTop = state.basket.y - CONFIG.BASKET_HEIGHT / 2;
  const catchTol  = CONFIG.CATCH_TOLERANCE;

  state.hearts = state.hearts.filter(heart => {
    heart.t  += dt;
    heart.glowPhase += dt * 3;
    heart.y  += heart.vy;
    heart.x  += Math.sin(heart.t * heart.wobbleSpeed + heart.wobbleOff)
                * heart.wobbleAmp * dt * 0.9;
    heart.rotation += heart.rotSpeed;

    // Clamp x
    if (heart.x < heart.size) heart.x = heart.size;
    if (heart.x > W - heart.size) heart.x = W - heart.size;

    // Catch check
    if (
      heart.y + heart.size >= basketTop - 6 &&
      heart.y - heart.size <= basketTop + CONFIG.BASKET_HEIGHT * 0.5 &&
      heart.x >= state.basket.x - halfBW - catchTol &&
      heart.x <= state.basket.x + halfBW + catchTol
    ) {
      // Caught!
      spawnParticles(heart.x, heart.y, heart.type);
      playCatchSound(heart.type);

      if (heart.type === 'golden') {
        state.score += 5;
        state.heartsCaught++;
        showScorePopup(heart.x, heart.y, '+5 💛', '#fcd34d');
      } else if (heart.type === 'broken') {
        state.lives--;
        shakeScreen();
        playMissSound();
        showScorePopup(heart.x, heart.y, '💔 -1', '#ff4d4d');
        updateHUD();
        if (state.lives <= 0) { endGame(); return false; }
      } else {
        state.score++;
        state.heartsCaught++;
        showScorePopup(heart.x, heart.y, '+1 ❤️', '#ff80b5');
      }
      updateHUD();
      return false; // remove
    }

    // Miss check (fell off bottom)
    if (heart.y - heart.size > H) {
      if (heart.type !== 'broken') {
        // Missing a normal/golden heart costs a life
        state.lives--;
        playMissSound();
        updateHUD();
        if (state.lives <= 0) { endGame(); }
      }
      return false;
    }

    return true;
  });

  // ── Update particles ──
  state.particles = state.particles.filter(p => {
    p.x  += p.vx;
    p.y  += p.vy;
    p.vy += p.gravity;
    p.vx *= 0.96;
    p.life -= p.decay;
    return p.life > 0;
  });
}

/* ══════════════════════════════════════════
   RENDER
══════════════════════════════════════════ */
function render() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Draw hearts
  state.hearts.forEach(drawHeart);

  // Draw particles
  drawParticles();

  // Draw basket
  drawBasket(state.basket.x, state.basket.y);
}

/* ══════════════════════════════════════════
   GAME LOOP
══════════════════════════════════════════ */
function gameLoop(timestamp) {
  if (!state.running) return;

  const dt = Math.min((timestamp - state.lastTime) / 1000, 0.05);
  state.lastTime = timestamp;

  update(dt);
  render();

  state.animId = requestAnimationFrame(gameLoop);
}

/* ══════════════════════════════════════════
   HUD UPDATE
══════════════════════════════════════════ */
function updateHUD() {
  scoreDisplay.textContent = state.score;
  timerDisplay.textContent  = state.timeLeft + 's';
  livesDisplay.textContent  = '❤️'.repeat(Math.max(0, state.lives));
}

/* ══════════════════════════════════════════
   START / END GAME
══════════════════════════════════════════ */
function startGame() {
  resizeCanvas();

  // Reset state
  state.running        = true;
  state.score          = 0;
  state.lives          = CONFIG.STARTING_LIVES;
  state.timeLeft       = CONFIG.GAME_DURATION;
  state.heartsCaught   = 0;
  state.hearts         = [];
  state.particles      = [];
  state.spawnTimer     = 0;
  state.spawnInterval  = CONFIG.SPAWN_BASE_INTERVAL;
  state.difficultyTick = 0;
  state.lastTime       = performance.now();

  // Basket starting position
  state.basket.x = canvas.width / 2;
  state.basket.y = canvas.height - 70;
  state.basket.vx = 0;

  updateHUD();

  // Show game screen
  showScreen(gameScreen);
  gameOverModal.classList.add('hidden');

  // Start countdown timer
  clearInterval(state.gameTimerInterval);
  state.gameTimerInterval = setInterval(() => {
    if (!state.running) return;
    state.timeLeft--;

    // Every 10 seconds, increase difficulty
    if (state.timeLeft % 10 === 0) {
      state.difficultyTick++;
    }

    updateHUD();
    if (state.timeLeft <= 0) endGame();
  }, 1000);

  // Kick off the loop
  cancelAnimationFrame(state.animId);
  state.animId = requestAnimationFrame(ts => {
    state.lastTime = ts;
    gameLoop(ts);
  });
}

function endGame() {
  state.running = false;
  clearInterval(state.gameTimerInterval);
  cancelAnimationFrame(state.animId);

  // Reveal modal
  const won = state.lives > 0;
  modalTitle.textContent = won ? 'Lerng Ach' : 'Ach Sot';
  finalScore.textContent  = state.score;
  heartsCaught.textContent = state.heartsCaught;
  secretMessage.textContent = getSecretMessage(state.score);
  gameOverModal.classList.remove('hidden');

  // Confetti if score > 40
  if (state.score >= 25) launchConfetti();
}

function getSecretMessage(score) {
  if (score >= 25) return 'Lmom move on hx pm 🫂';
  if (score >= 18) return 'Muk ng sl ke mnek eng mg';
  if (score >= 12) return 'Kak jg ban ke ot sl';
  if (score >= 6)  return 'Ster nas ha';
  return 'Ban hx kmas ke nas';
}

/* ══════════════════════════════════════════
   CONFETTI
══════════════════════════════════════════ */
function launchConfetti() {
  confettiContainer.innerHTML = '';
  const colors = [
    '#ff4d94', '#ffb3d1', '#fcd34d', '#d4a8ff',
    '#ff80b5', '#fff', '#f59e0b', '#a78bfa'
  ];
  const count = 140;

  for (let i = 0; i < count; i++) {
    const el = document.createElement('div');
    el.className = 'confetti-piece';
    el.style.left         = Math.random() * 100 + '%';
    el.style.background   = colors[Math.floor(Math.random() * colors.length)];
    el.style.width        = (6 + Math.random() * 8) + 'px';
    el.style.height       = (6 + Math.random() * 8) + 'px';
    el.style.borderRadius = Math.random() > 0.5 ? '50%' : '2px';
    const dur   = 1.8 + Math.random() * 2;
    const delay = Math.random() * 1.5;
    el.style.animationDuration = dur + 's';
    el.style.animationDelay   = delay + 's';
    confettiContainer.appendChild(el);
  }

  setTimeout(() => { confettiContainer.innerHTML = ''; }, 6000);
}

/* ══════════════════════════════════════════
   SCREEN MANAGEMENT
══════════════════════════════════════════ */
function showScreen(screen) {
  [startScreen, howScreen, gameScreen].forEach(s => {
    s.classList.add('hidden');
  });
  screen.classList.remove('hidden');
}

/* ══════════════════════════════════════════
   INPUT HANDLING
══════════════════════════════════════════ */

// Keyboard
window.addEventListener('keydown', e => {
  if (e.key === 'ArrowLeft'  || e.key === 'a' || e.key === 'A') state.keys.left  = true;
  if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') state.keys.right = true;
  e.key === ' ' && e.preventDefault(); // prevent spacebar scroll
});

window.addEventListener('keyup', e => {
  if (e.key === 'ArrowLeft'  || e.key === 'a' || e.key === 'A') state.keys.left  = false;
  if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') state.keys.right = false;
});

// Mobile buttons — hold to move
function holdStart(dir) {
  state.keys[dir] = true;
}
function holdEnd(dir) {
  state.keys[dir] = false;
}

['touchstart', 'mousedown'].forEach(evt => {
  btnLeft.addEventListener(evt,  e => { e.preventDefault(); holdStart('left');  }, { passive: false });
  btnRight.addEventListener(evt, e => { e.preventDefault(); holdStart('right'); }, { passive: false });
});

['touchend', 'touchcancel', 'mouseup', 'mouseleave'].forEach(evt => {
  btnLeft.addEventListener(evt,  () => holdEnd('left'));
  btnRight.addEventListener(evt, () => holdEnd('right'));
});

// Swipe / drag on canvas for mobile
let touchStartX = null;
canvas.addEventListener('touchstart', e => {
  touchStartX = e.touches[0].clientX;
}, { passive: true });

canvas.addEventListener('touchmove', e => {
  if (touchStartX === null) return;
  const dx = e.touches[0].clientX - touchStartX;
  state.basket.x = Math.max(CONFIG.BASKET_WIDTH / 2,
    Math.min(canvas.width - CONFIG.BASKET_WIDTH / 2,
      state.basket.x + dx * 1.1));
  touchStartX = e.touches[0].clientX;
}, { passive: true });

canvas.addEventListener('touchend', () => { touchStartX = null; }, { passive: true });

/* ══════════════════════════════════════════
   BUTTON EVENT LISTENERS
══════════════════════════════════════════ */
btnStart.addEventListener('click', () => {
  // Resume AudioContext on first user gesture
  try { getAudioCtx()?.resume(); } catch (e) { /* silent */ }
  startGame();
});

btnHow.addEventListener('click', () => {
  showScreen(howScreen);
  startScreen.classList.add('hidden');
  howScreen.classList.remove('hidden');
  // Ensure they stack properly
  gameScreen.classList.add('hidden');
});

btnBackFromHow.addEventListener('click', () => {
  showScreen(startScreen);
});

btnRestart.addEventListener('click', () => {
  gameOverModal.classList.add('hidden');
  confettiContainer.innerHTML = '';
  startGame();
});

btnHome.addEventListener('click', () => {
  state.running = false;
  clearInterval(state.gameTimerInterval);
  cancelAnimationFrame(state.animId);
  gameOverModal.classList.add('hidden');
  confettiContainer.innerHTML = '';
  showScreen(startScreen);
});

/* ══════════════════════════════════════════
   INIT
══════════════════════════════════════════ */
// Start on start screen
showScreen(startScreen);