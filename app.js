// app.js — логіка застосунку

/* ---------- Telegram WebApp ---------- */
const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
if (tg) {
  tg.ready();
  tg.expand();
  try {
    tg.setHeaderColor('#14112b');
    tg.setBackgroundColor('#14112b');
  } catch (e) {}
}
function haptic(kind) {
  if (!tg || !tg.HapticFeedback) return;
  try {
    if (kind === 'success' || kind === 'error' || kind === 'warning') {
      tg.HapticFeedback.notificationOccurred(kind);
    } else {
      tg.HapticFeedback.impactOccurred(kind || 'medium');
    }
  } catch (e) {}
}

/* ---------- Firebase ---------- */
let db = null;
let firebaseReady = false;
try {
  firebase.initializeApp(firebaseConfig);
  db = firebase.database();
  firebaseReady = true;
} catch (e) {
  console.error('Firebase init failed', e);
}

/* ---------- Background stars ---------- */
(function stars() {
  const wrap = document.getElementById('stars');
  for (let i = 0; i < 40; i++) {
    const s = document.createElement('div');
    s.className = 'star';
    s.style.left = Math.random() * 100 + '%';
    s.style.top = Math.random() * 100 + '%';
    s.style.animationDelay = (Math.random() * 3.5) + 's';
    wrap.appendChild(s);
  }
})();

/* ---------- State ---------- */
const clientId = Math.random().toString(36).slice(2, 10);
let roomCode = null;
let rollRef = null, presenceRefSelf = null, presenceRootRef = null;
let lastRollId = null;
let currentTopicIndex = null;
let reelPos = 0;
let wheelRotation = 0;
let animating = false;

const ITEM_H = 68;
const COPIES = 8;
const TARGET_COPY = 4;
const EXTRA_LOOPS = 3;
const COPY_H = TOPICS.length * ITEM_H;

/* ---------- Wheel segments (deterministic, same order on every client) ---------- */
function buildSegments() {
  const NONE_COUNT = 20;
  const segs = [];
  const pairs = Math.min(MODIFIERS.length, NONE_COUNT);
  for (let i = 0; i < pairs; i++) {
    segs.push({ type: 'mod', modIndex: i });
    segs.push({ type: 'none' });
  }
  for (let i = pairs; i < MODIFIERS.length; i++) segs.push({ type: 'mod', modIndex: i });
  for (let i = pairs; i < NONE_COUNT; i++) segs.push({ type: 'none' });
  return segs;
}
const SEGMENTS = buildSegments();
const SEG_ANGLE = 360 / SEGMENTS.length;

/* ---------- DOM refs ---------- */
const joinScreen = document.getElementById('join-screen');
const mainScreen = document.getElementById('main-screen');
const roomInput = document.getElementById('room-input');
const joinBtn = document.getElementById('join-btn');
const randomRoomBtn = document.getElementById('random-room-btn');
const leaveBtn = document.getElementById('leave-btn');
const roomLabel = document.getElementById('room-label');
const dot = document.getElementById('dot');
const reelWrap = document.getElementById('reel-wrap');
const reelList = document.getElementById('reel-list');
const spinBtn = document.getElementById('spin-btn');
const statusLine = document.getElementById('status-line');
const resultCard = document.getElementById('result-card');
const resultCat = document.getElementById('result-cat');
const resultTopic = document.getElementById('result-topic');
const resultModifier = document.getElementById('result-modifier');
const wheelPointer = document.getElementById('wheel-pointer');

/* ---------- Build reel DOM (once) ---------- */
function buildReelDOM() {
  const frag = document.createDocumentFragment();
  for (let c = 0; c < COPIES; c++) {
    TOPICS.forEach(t => {
      const div = document.createElement('div');
      div.className = 'reel-item';
      div.innerHTML = `<span class="cat">${t.cat}</span>${escapeHtml(t.text)}`;
      frag.appendChild(div);
    });
  }
  reelList.appendChild(frag);
  reelPos = -(TARGET_COPY * TOPICS.length + 0) * ITEM_H;
  reelList.style.transition = 'none';
  reelList.style.transform = `translateY(${reelPos}px)`;
}
function escapeHtml(s) {
  return s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}
buildReelDOM();
// placeholder text shown before the very first roll
(function initialPlaceholder() {
  const idx = TARGET_COPY * TOPICS.length;
  const el = reelList.children[idx];
  if (el) el.innerHTML = `<span class="cat">✨ Готові?</span>Натисни «Крутити», щоб дізнатись тему`;
})();

/* ---------- Build wheel SVG (once) ---------- */
function buildWheelSVG() {
  const svg = document.getElementById('wheel-svg');
  const cx = 100, cy = 100, rOuter = 96;
  const palette = ['#ff6f91', '#ffd166', '#4ecdc4', '#8c6fff'];
  const nonePalette = ['#241b3f', '#2c2350'];
  let html = '';
  SEGMENTS.forEach((seg, i) => {
    const start = i * SEG_ANGLE - 90;
    const end = start + SEG_ANGLE;
    const x1 = cx + rOuter * Math.cos(start * Math.PI / 180);
    const y1 = cy + rOuter * Math.sin(start * Math.PI / 180);
    const x2 = cx + rOuter * Math.cos(end * Math.PI / 180);
    const y2 = cy + rOuter * Math.sin(end * Math.PI / 180);
    const largeArc = SEG_ANGLE > 180 ? 1 : 0;
    const color = seg.type === 'mod' ? palette[i % palette.length] : nonePalette[i % nonePalette.length];
    html += `<path d="M${cx},${cy} L${x1.toFixed(2)},${y1.toFixed(2)} A${rOuter},${rOuter} 0 ${largeArc} 1 ${x2.toFixed(2)},${y2.toFixed(2)} Z" fill="${color}" stroke="#14112b" stroke-width="1"/>`;
    const mid = start + SEG_ANGLE / 2;
    const rLabel = 68;
    const lx = cx + rLabel * Math.cos(mid * Math.PI / 180);
    const ly = cy + rLabel * Math.sin(mid * Math.PI / 180);
    const label = seg.type === 'mod' ? MODIFIERS[seg.modIndex].emoji : '💬';
    html += `<text x="${lx.toFixed(2)}" y="${ly.toFixed(2)}" font-size="11" text-anchor="middle" dominant-baseline="middle">${label}</text>`;
  });
  svg.innerHTML = html;
  svg.style.transform = `rotate(0deg)`;
}
buildWheelSVG();

/* ---------- Confetti ---------- */
function confettiBurst() {
  const colors = ['#ff6f91', '#ffd166', '#4ecdc4', '#8c6fff', '#f5f0e8'];
  for (let i = 0; i < 26; i++) {
    const el = document.createElement('div');
    el.className = 'confetti';
    el.style.left = Math.random() * 100 + 'vw';
    el.style.background = colors[i % colors.length];
    el.style.animation = `fall ${1.6 + Math.random() * 1}s ease-in forwards`;
    el.style.animationDelay = (Math.random() * 0.3) + 's';
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 3200);
  }
}

/* ---------- Reel animation ---------- */
function spinReelTo(topicIndex, cb) {
  reelWrap.classList.add('spinning');
  const target = -(TARGET_COPY * TOPICS.length + topicIndex) * ITEM_H - EXTRA_LOOPS * COPY_H;
  reelList.style.transition = 'transform 2.1s cubic-bezier(.12,.84,.24,1)';
  requestAnimationFrame(() => {
    reelList.style.transform = `translateY(${target}px)`;
  });
  const onEnd = () => {
    reelList.removeEventListener('transitionend', onEnd);
    reelWrap.classList.remove('spinning');
    const finalPos = -(TARGET_COPY * TOPICS.length + topicIndex) * ITEM_H;
    reelList.style.transition = 'none';
    reelList.style.transform = `translateY(${finalPos}px)`;
    reelPos = finalPos;
    currentTopicIndex = topicIndex;
    if (cb) cb();
  };
  reelList.addEventListener('transitionend', onEnd);
}

/* ---------- Wheel animation ---------- */
function spinWheelTo(segIndex, cb) {
  const targetAngle = ((360 - (segIndex * SEG_ANGLE + SEG_ANGLE / 2)) % 360 + 360) % 360;
  const prevMod = ((wheelRotation % 360) + 360) % 360;
  let delta = targetAngle - prevMod;
  delta = ((delta % 360) + 360) % 360;
  const newRotation = wheelRotation + 5 * 360 + delta;
  const svg = document.getElementById('wheel-svg');
  svg.style.transition = 'transform 2.3s cubic-bezier(.1,.7,.15,1)';
  requestAnimationFrame(() => {
    svg.style.transform = `rotate(${newRotation}deg)`;
  });
  wheelPointer.classList.add('tick');
  const onEnd = () => {
    svg.removeEventListener('transitionend', onEnd);
    wheelRotation = newRotation;
    wheelPointer.classList.remove('tick');
    haptic('rigid');
    if (cb) cb();
  };
  svg.addEventListener('transitionend', onEnd);
}

/* ---------- Play a full roll (reel + wheel + reveal) ---------- */
function playRoll(data) {
  animating = true;
  spinBtn.disabled = true;
  resultCard.classList.remove('show');
  statusLine.textContent = 'Крутимо стрічку тем... 🎞️';
  haptic('light');
  spinReelTo(data.topicIndex, () => {
    statusLine.textContent = 'Крутимо колесо фортуни... 🎡';
    haptic('medium');
    spinWheelTo(data.segIndex, () => {
      showResult(data.topicIndex, data.segIndex);
      statusLine.textContent = 'Готово! Гарної розмови 💬';
      spinBtn.disabled = false;
      animating = false;
    });
  });
}

function showResult(topicIndex, segIndex) {
  const topic = TOPICS[topicIndex];
  const seg = SEGMENTS[segIndex];
  resultCat.textContent = topic.cat;
  resultTopic.textContent = topic.text;
  if (seg.type === 'mod') {
    const m = MODIFIERS[seg.modIndex];
    resultModifier.innerHTML = `<span class="modifier-badge">${m.emoji} ${escapeHtml(m.text)}</span>`;
    haptic('success');
  } else {
    resultModifier.innerHTML = `<span class="no-modifier">💬 Без модифікатора цього разу — говоріть як завжди</span>`;
  }
  requestAnimationFrame(() => resultCard.classList.add('show'));
  confettiBurst();
}

/* ---------- Trigger a new roll (writes to Firebase) ---------- */
function triggerRoll() {
  if (animating || !firebaseReady || !rollRef) return;
  const topicIndex = Math.floor(Math.random() * TOPICS.length);
  const segIndex = Math.floor(Math.random() * SEGMENTS.length);
  const id = Date.now() + '-' + clientId;
  rollRef.set({ id, topicIndex, segIndex, ts: firebase.database.ServerValue.TIMESTAMP, by: clientId });
}

/* ---------- Presence ---------- */
function setupPresence() {
  presenceRootRef = db.ref(`rooms/${roomCode}/presence`);
  presenceRefSelf = db.ref(`rooms/${roomCode}/presence/${clientId}`);
  presenceRefSelf.set(firebase.database.ServerValue.TIMESTAMP);
  presenceRefSelf.onDisconnect().remove();
  presenceRootRef.on('value', snap => {
    const val = snap.val() || {};
    const now = Date.now();
    const partnerOnline = Object.keys(val).some(k => k !== clientId && (now - val[k]) < 25000);
    dot.classList.toggle('online', partnerOnline);
    statusLine.textContent = partnerOnline
      ? 'Партнер(ка) на зв\'язку 💚 Можна крутити!'
      : 'Чекаємо, поки приєднається партнер(ка)...';
  });
  setInterval(() => {
    if (presenceRefSelf) presenceRefSelf.set(firebase.database.ServerValue.TIMESTAMP);
  }, 10000);
}

/* ---------- Room join / leave ---------- */
function joinRoom(code) {
  code = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  if (!code) return;
  roomCode = code;
  try { localStorage.setItem('flirtwheel_room', roomCode); } catch (e) {}
  roomLabel.textContent = roomCode;
  joinScreen.classList.add('hidden');
  mainScreen.classList.remove('hidden');

  if (!firebaseReady) {
    statusLine.textContent = 'Firebase не налаштовано — див. README.md';
    return;
  }
  rollRef = db.ref(`rooms/${roomCode}/roll`);
  rollRef.on('value', snap => {
    const data = snap.val();
    if (data && data.id !== lastRollId) {
      lastRollId = data.id;
      playRoll(data);
    }
  });
  setupPresence();
}

function leaveRoom() {
  if (presenceRefSelf) presenceRefSelf.remove();
  if (rollRef) rollRef.off();
  if (presenceRootRef) presenceRootRef.off();
  roomCode = null;
  lastRollId = null;
  currentTopicIndex = null;
  resultCard.classList.remove('show');
  mainScreen.classList.add('hidden');
  joinScreen.classList.remove('hidden');
}

/* ---------- Events ---------- */
joinBtn.addEventListener('click', () => joinRoom(roomInput.value));
roomInput.addEventListener('keydown', e => { if (e.key === 'Enter') joinRoom(roomInput.value); });
randomRoomBtn.addEventListener('click', () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 5; i++) s += chars[Math.floor(Math.random() * chars.length)];
  roomInput.value = s;
});
leaveBtn.addEventListener('click', leaveRoom);
spinBtn.addEventListener('click', () => { haptic('heavy'); triggerRoll(); });

/* ---------- Restore last room ---------- */
(function restore() {
  try {
    const saved = localStorage.getItem('flirtwheel_room');
    if (saved) roomInput.value = saved;
  } catch (e) {}
})();
