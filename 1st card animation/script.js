'use strict';

// ── DOM ──────────────────────────────────────────────────────────────
const deck      = document.getElementById('deck');
const cardWrap  = document.getElementById('cardWrap');
const cardInner = document.getElementById('cardInner');
const closeBtn  = document.getElementById('closeBtn');

// ── EASING FUNCTIONS ─────────────────────────────────────────────────
// t is always 0→1
const ease = {
  // fast out, slow in — perfect for a spinning card decelerating
  outQuart:  t => 1 - Math.pow(1 - t, 4),
  // smooth decelerate for position
  outCubic:  t => 1 - Math.pow(1 - t, 3),
  // ease-in for return (accelerate away)
  inCubic:   t => t * t * t,
  // tiny spring overshoot for the final settle
  outBack:   t => { const c = 1.70158; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); },
  linear:    t => t,
};

// ── STATE ─────────────────────────────────────────────────────────────
let raf = null;
let phase = 'idle'; // idle | drawing | settled | returning

// ── DRAW ANIMATION ────────────────────────────────────────────────────
// Phase 1: Card pops up from deck with 3 full Y-axis spins
// Spins are LINEAR (constant speed), position uses outCubic
// Final approach (last 15%): spin decelerates to 0 with outQuart

const DRAW_DURATION = 900;  // ms — total draw animation
const SPINS = 3;            // full 360° rotations

function startDraw() {
  if (phase !== 'idle') return;
  phase = 'drawing';

  // Show card wrap, hide deck cursor temporarily
  deck.style.pointerEvents = 'none';
  cardWrap.style.pointerEvents = 'all';

  const startTime = performance.now();

  // Starting position: exactly on top of deck (scale 1, translateY 0)
  // End position: risen up — translateY of ~-60px, scale 1
  const RISE = -55; // px above deck

  function frame(now) {
    const elapsed = now - startTime;
    const rawT = Math.min(elapsed / DRAW_DURATION, 1);

    // ── POSITION (Y rise + scale in) ──
    // Scale: 0.85 → 1.0 with outCubic
    const posT  = ease.outCubic(rawT);
    const scale = 0.85 + 0.15 * posT;
    const ty    = RISE * posT;

    // ── SPIN ──
    // First 85%: spin at full speed (linear), doing 3 full rotations
    // Last 15%: decelerate the final approach to land on front face
    let rotY;
    const SPIN_END = 0.82; // point where decel spin starts

    if (rawT <= SPIN_END) {
      // Linear spin through 3 full rotations
      const spinT = rawT / SPIN_END; // 0→1 over the spin phase
      rotY = spinT * SPINS * 360;
    } else {
      // Decelerate: ease from current spin speed to final 1080°
      const decelT = (rawT - SPIN_END) / (1 - SPIN_END); // 0→1
      const easedDecel = ease.outQuart(decelT);
      const spinAtBreak = SPINS * 360; // where we were at SPIN_END
      // We want to land at exactly SPINS*360 (front face = 0 mod 360)
      rotY = spinAtBreak + (SPINS * 360 - spinAtBreak) * easedDecel;
      // Actually just lock to final value — no extra rotation needed
      rotY = SPINS * 360;
      // Interpolate between spin-break angle and final angle
      const angleAtBreak = (SPIN_END / SPIN_END) * SPINS * 360; // = SPINS*360
      rotY = SPINS * 360; // front face
    }

    // ── OPACITY ──
    const opacity = Math.min(rawT * 8, 1); // fade in very fast

    // ── APPLY ──
    // Only set transform — GPU handles this with zero layout impact
    cardWrap.style.opacity   = opacity;
    cardWrap.style.transform = `scale(${scale}) translateY(${ty}px)`;
    cardInner.style.transform = `rotateY(${rotY}deg)`;

    if (rawT < 1) {
      raf = requestAnimationFrame(frame);
    } else {
      // Snap to exact final state
      cardWrap.style.opacity   = '1';
      cardWrap.style.transform = `scale(1) translateY(${RISE}px)`;
      cardInner.style.transform = `rotateY(${SPINS * 360}deg)`;
      onDrawComplete();
    }
  }

  raf = requestAnimationFrame(frame);
}

function onDrawComplete() {
  phase = 'settled';
  closeBtn.classList.add('show');

  // Add subtle floating idle animation via rAF
  startFloat();
}

// ── FLOAT IDLE ────────────────────────────────────────────────────────
// Tiny continuous bob while card is settled — runs silently
let floatStart = null;
const FLOAT_AMP = 4;    // px
const FLOAT_PERIOD = 2200; // ms
const RISE = -55;

function startFloat() {
  floatStart = performance.now();

  function floatFrame(now) {
    if (phase !== 'settled') return;
    const t = (now - floatStart) / FLOAT_PERIOD;
    const bob = Math.sin(t * Math.PI * 2) * FLOAT_AMP;
    cardWrap.style.transform = `scale(1) translateY(${RISE + bob}px)`;
    raf = requestAnimationFrame(floatFrame);
  }
  raf = requestAnimationFrame(floatFrame);
}

// ── RETURN ANIMATION ──────────────────────────────────────────────────
const RETURN_DURATION = 380; // ms — quick snap back

function startReturn() {
  if (phase !== 'settled') return;
  phase = 'returning';

  cancelAnimationFrame(raf);
  closeBtn.classList.remove('show');

  // Read current Y from the floating position
  const currentTransform = cardWrap.style.transform;
  const match = currentTransform.match(/translateY\(([-\d.]+)px\)/);
  const startY = match ? parseFloat(match[1]) : RISE;
  const startScale = 1;

  const startTime = performance.now();

  function frame(now) {
    const elapsed = now - startTime;
    const rawT = Math.min(elapsed / RETURN_DURATION, 1);
    const t = ease.inCubic(rawT);

    // Drop back down to deck (translateY: startY → 0) and shrink
    const ty    = startY * (1 - t);
    const scale = startScale - 0.15 * t;
    const opacity = 1 - ease.outCubic(rawT);

    cardWrap.style.opacity   = opacity;
    cardWrap.style.transform = `scale(${scale}) translateY(${ty}px)`;
    // Also spin back slightly for flair
    const spinBack = (SPINS * 360) * (1 - t * 0.08);
    cardInner.style.transform = `rotateY(${spinBack}deg)`;

    if (rawT < 1) {
      raf = requestAnimationFrame(frame);
    } else {
      onReturnComplete();
    }
  }

  raf = requestAnimationFrame(frame);
}

function onReturnComplete() {
  // Reset card to hidden state
  cardWrap.style.opacity   = '0';
  cardWrap.style.transform = 'scale(0)';
  cardInner.style.transform = 'rotateY(0deg)';
  cardWrap.style.pointerEvents = 'none';
  deck.style.pointerEvents = 'all';
  phase = 'idle';
}

// ── EVENTS ────────────────────────────────────────────────────────────
deck.addEventListener('click', startDraw);
closeBtn.addEventListener('click', startReturn);