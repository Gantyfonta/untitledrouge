// --- API SYSTEM (Replacement for Firebase) ---
async function fetchHighscores() {
    try {
        const res = await fetch('/api/highscores');
        if (!res.ok) return [];
        return await res.json();
    } catch (e) {
        console.warn("Could not fetch highscores", e);
        return [];
    }
}

async function postScore(userName, time) {
    try {
        const res = await fetch('/api/highscores', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userName, time })
        });
        return await res.json();
    } catch (e) {
        console.error("Score submission failed", e);
        throw e;
    }
}

async function fetchAnnouncement() {
    try {
        const res = await fetch('/api/announcement');
        if (!res.ok) return null;
        return await res.json();
    } catch (e) {
        // Silently fail as announcements are non-critical
        return null;
    }
}

async function updateAnnouncement(message, active = true) {
    try {
        const res = await fetch('/api/announcement', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ message, active })
        });
        return await res.json();
    } catch (e) {
        console.error("Announcement update failed", e);
        throw e;
    }
}

async function removeScore(index) {
    try {
        await fetch(`/api/highscores/${index}`, { method: 'DELETE' });
    } catch (e) {
        console.error("Score deletion failed", e);
    }
}

// Initialize Announcement - REMOVED AS REQUESTED
// Admin Simulation
let isAdminUser = false;
function updateAdminUI() {
    const adminBtn = document.getElementById('admin-panel-btn');
    const loginLink = document.getElementById('admin-login-link');
    if (isAdminUser) {
        adminBtn.style.display = 'block';
        if (loginLink) loginLink.style.display = 'none';
    } else {
        adminBtn.style.display = 'none';
        if (loginLink) loginLink.style.display = 'block';
    }
}

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

canvas.width = 800;
canvas.height = 400;

const ARENA_FLOOR = 20;

// --- 1. SETTINGS & VARIABLES ---
let mobileMode = localStorage.getItem('platformer_mobile') === 'true';
let sfxEnabled = localStorage.getItem('platformer_sfx') !== 'false';
let selectedWeapon = 'GUN';
let DIFFICULTY_SCALING = 1.25; // Global difficulty modifier

// --- ACHIEVEMENT SYSTEM ---
const ACHIEVEMENTS = [
    { id: 'FIRST_BOSS', title: 'Giant Slayer', desc: 'Defeat your first boss.', icon: '🏆' },
    { id: 'STAT_MAX', title: 'Peak Performance', desc: 'Reach level 10 in any stat.', icon: '⚡' },
    { id: 'UPGRADE_HOARDER', title: 'Collector', desc: 'Have 5+ active upgrades at once.', icon: '📦' },
    { id: 'WAND_MASTER', title: 'Arcane Weaver', desc: 'Defeat a boss using the Magic Wand.', icon: '🪄' },
    { id: 'SPEED_DEMON', title: 'Sonic Spark', desc: 'Reach a movement speed of 800+.', icon: '👟' },
    { id: 'NO_HIT_BOSS', title: 'Ghost in the Machine', desc: 'Defeat a boss without taking damage.', icon: '👻' },
    { id: 'LUCKY_CRIT', title: 'Perfect Strike', desc: 'Deal a critical hit of 100+ damage.', icon: '🎯' },
    { id: 'INFINITE_WARRIOR', title: 'Beyond Limits', desc: 'Reach Wave 5 in Infinite Mode.', icon: '⏳' }
];

let unlockedAchievements = JSON.parse(localStorage.getItem('unlocked_achievements') || '[]');

function unlockAchievement(id) {
    if (unlockedAchievements.includes(id)) return;
    
    const achievement = ACHIEVEMENTS.find(a => a.id === id);
    if (!achievement) return;
    
    unlockedAchievements.push(id);
    localStorage.setItem('unlocked_achievements', JSON.stringify(unlockedAchievements));
    
    // Show popup
    const popup = document.getElementById('achievement-popup');
    const nameText = document.getElementById('achievement-popup-name');
    nameText.innerText = `${achievement.icon} ${achievement.title}`;
    
    popup.style.transform = 'translateX(0)';
    sfx.win(); // Play win sound
    
    setTimeout(() => {
        popup.style.transform = 'translateX(150%)';
    }, 4000);
}

function showAchievements() {
    const list = document.getElementById('achievement-list');
    list.innerHTML = '';
    
    ACHIEVEMENTS.forEach(ach => {
        const isUnlocked = unlockedAchievements.includes(ach.id);
        const achEl = document.createElement('div');
        achEl.style.cssText = `
            background: ${isUnlocked ? 'rgba(46, 204, 113, 0.1)' : 'rgba(0,0,0,0.3)'};
            border: 1px solid ${isUnlocked ? '#2ecc71' : '#555'};
            padding: 15px;
            border-radius: 8px;
            display: flex;
            align-items: center;
            gap: 15px;
            opacity: ${isUnlocked ? '1' : '0.5'};
            transition: all 0.3s ease;
        `;
        
        achEl.innerHTML = `
            <div style="font-size: 30px; filter: ${isUnlocked ? 'none' : 'grayscale(100%)'};">
                ${isUnlocked ? ach.icon : '❓'}
            </div>
            <div style="flex: 1;">
                <h4 style="margin: 0; color: ${isUnlocked ? '#2ecc71' : '#888'}; font-size: 18px;">${ach.title}</h4>
                <p style="margin: 5px 0 0; font-size: 13px; color: #aaa;">${ach.desc}</p>
            </div>
            ${isUnlocked ? '<div style="color: #2ecc71; font-size: 12px; font-weight: bold;">UNLOCKED</div>' : ''}
        `;
        list.appendChild(achEl);
    });
    
    document.getElementById('achievement-modal').style.display = 'flex';
}

function hideAchievements() {
    document.getElementById('achievement-modal').style.display = 'none';
}

window.showAchievements = showAchievements;
window.hideAchievements = hideAchievements;

// --- CHANNEL SYSTEM ---
let channelStates = {}; // Tracks activation state for lever/button channels
function toggleChannel(id) {
    if (!id && id !== 0) return;
    channelStates[id] = !channelStates[id];
    sfx.click(); // Trigger click sound
}

// --- AUDIO SYSTEM ---
class SoundEngine {
    constructor() {
        this.ctx = null;
    }
    init() {
        if (!this.ctx) {
            this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        }
        if (this.ctx.state === 'suspended') {
            this.ctx.resume();
        }
    }
    play(freq, duration, type = 'sine', volume = 0.1, ramp = true) {
        if (!sfxEnabled) return;
        this.init();
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
        if (ramp) {
            osc.frequency.exponentialRampToValueAtTime(freq * 0.01, this.ctx.currentTime + duration);
        }
        gain.gain.setValueAtTime(volume, this.ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start();
        osc.stop(this.ctx.currentTime + duration);
    }
    jump() { this.play(500, 0.15, 'sine', 0.12); }
    land() { this.play(100, 0.1, 'triangle', 0.1, false); }
    death() { this.play(200, 0.4, 'sawtooth', 0.1); }
    portal() { this.play(800, 0.2, 'square', 0.06); }
    click() { this.play(1000, 0.05, 'sine', 0.1, false); }
    shoot() { this.play(600, 0.08, 'sawtooth', 0.08); }
    heal() {
        const notes = [400, 600, 800, 1200];
        notes.forEach((f, i) => {
            setTimeout(() => this.play(f, 0.2, 'sine', 0.12), i * 80);
        });
    }
    win() {
        const notes = [523.25, 659.25, 783.99, 1046.50];
        notes.forEach((f, i) => {
            setTimeout(() => this.play(f, 0.3, 'sine', 0.1), i * 100);
        });
    }
    bossExplode() {
        this.play(120, 0.45, 'sawtooth', 0.2);
    }
}
const sfx = new SoundEngine();

const gravity = 2200;    
const friction = 0.001;  
const acceleration = 2500; 
const coyoteTime = 0.25;
let randomPlatformTimer = 0;

// --- BOSS FIGHT CONSTANTS ---
const PLAYER_MAX_HEALTH_DEFAULT = 10;
const BOSS_MAX_HEALTH = 350; // Nerfed boss health for balanced and fast-paced gameplay
let PLAYER_BULLET_SPEED = 800;
const INVULN_DURATION = 0.8; // Reduced invuln window from 1.2 for more challenge
const BOSS_HIT_RESONANCE = 0.2; // Slightly lower resonance for bullets

// --- BOSS ATTACK CONFIG ---
const ALPHA_PHASES = [
    { threshold: 1.0, attacks: ['BURST', 'CHARGE'] },
    { threshold: 0.5, attacks: ['BURST', 'CHARGE', 'TRIPLE_SHOT', 'SPIRAL'] }
];

const BETA_PHASES = [
    { threshold: 1.0, attacks: ['TRIPLE_SHOT', 'MINES'] },
    { threshold: 0.5, attacks: ['TRIPLE_SHOT', 'MINES', 'SPIRAL'] }
];

const GAMMA_PHASES = [
    { threshold: 1.0, attacks: ['BURST', 'TRIPLE_SHOT', 'SPIRAL'] },
    { threshold: 0.6, attacks: ['BEAM_PREP', 'SPIRAL', 'RING_SHOCK', 'METEOR_SHOWER'] }
];

const DELTA_PHASES = [
    { threshold: 1.0, attacks: ['CHARGE', 'TRIPLE_SHOT'] },
    { threshold: 0.5, attacks: ['CHARGE', 'TRIPLE_SHOT', 'BEAM_PREP'] }
];

const OMEGA_PHASES = [
    { threshold: 1.0, attacks: ['BURST', 'MINES', 'SPIRAL'] },
    { threshold: 0.7, attacks: ['BURST', 'MINES', 'SPIRAL', 'BEAM_PREP'] },
    { threshold: 0.4, attacks: ['BEAM_PREP', 'MINES', 'SPIRAL', 'CHARGE', 'WAVE'] }
];

const SIGMA_PHASES = [
    { threshold: 1.0, attacks: ['WAVE', 'MINES'] },
    { threshold: 0.5, attacks: ['WAVE', 'MINES', 'WALL_STRIKE'] }
];

const EPSILON_PHASES = [
    { threshold: 1.0, attacks: ['SPIRAL', 'BOUNCE'] },
    { threshold: 0.5, attacks: ['SPIRAL', 'BOUNCE', 'BEAM_PREP'] }
];

const RHO_PHASES = [
    { threshold: 1.0, attacks: ['TRIPLE_SHOT', 'SINE'] },
    { threshold: 0.5, attacks: ['TRIPLE_SHOT', 'SINE', 'BURST'] }
];

const ZETA_PHASES = [
    { threshold: 1.0, attacks: ['SLAM_PREP', 'BURST'] },
    { threshold: 0.5, attacks: ['SLAM_PREP', 'BURST', 'PHASE_SHIFT'] }
];

const KAPPA_PHASES = [
    { threshold: 1.0, attacks: ['SUMMON', 'TRIPLE_SHOT'] },
    { threshold: 0.5, attacks: ['SUMMON', 'TRIPLE_SHOT', 'SPIRAL'] }
];

const MU_PHASES = [
    { threshold: 1.0, attacks: ['LAVA_PREP', 'SINE'] },
    { threshold: 0.5, attacks: ['LAVA_PREP', 'SINE', 'BOUNCE'] }
];

// Combine into lookup
const BOSS_DATA = [
    { name: 'ALPHA CORE', color: '#ff4757', phases: ALPHA_PHASES, spawnX: 600 },
    { name: 'BETA CORE', color: '#2ecc71', phases: BETA_PHASES, spawnX: 200 },
    { name: 'GAMMA CORE', color: '#ff0055', phases: GAMMA_PHASES, spawnX: 400 },
    { name: 'SIGMA CORE', color: '#e67e22', phases: SIGMA_PHASES, spawnX: 700 },
    { name: 'DELTA CORE', color: '#3498db', phases: DELTA_PHASES, spawnX: 500 },
    { name: 'RHO CORE', color: '#1abc9c', phases: RHO_PHASES, spawnX: 100 },
    { name: 'ZETA CORE', color: '#a29bfe', phases: ZETA_PHASES, spawnX: 400 },
    { name: 'KAPPA CORE', color: '#55e6c1', phases: KAPPA_PHASES, spawnX: 250 },
    { name: 'MU CORE', color: '#e17055', phases: MU_PHASES, spawnX: 350 },
    { name: 'EPSILON CORE', color: '#f1c40f', phases: EPSILON_PHASES, spawnX: 300 },
    { name: 'OMEGA CORE', color: '#9b59b6', phases: OMEGA_PHASES, spawnX: 400 }
];

let rushIndex = 0; // Current boss in the rush (0 to BOSS_DATA.length-1)
let mouseX = 100;
let mouseY = 300;
let isMouseDown = false;
let isShootKeyDown = false;
let currentLevel = 1;
let currentXP = 0;
let bufferedXP = 0;

// --- JUICE & POLISH ---
let particles = [];
let xpOrbs = [];
let trails = [];
let screenShake = 0;
let shakeTime = 0;
let lavaTimer = 0;
let lavaFlash = 0;
let heatWaveTimer = 0;
let isHeatWaveActive = false;
let heatWaveDuration = 0;

function spawnParticles(x, y, color, count = 10) {
    for (let i = 0; i < count; i++) {
        particles.push({
            x, y,
            vx: (Math.random() - 0.5) * 400,
            vy: (Math.random() - 0.5) * 400,
            life: 0.5 + Math.random() * 0.5,
            color,
            size: 2 + Math.random() * 4
        });
    }
}

function addTrail(x, y, w, h, color) {
    trails.push({ x, y, w, h, color, life: 0.3 });
}

function setShake(amount, duration) {
    screenShake = amount;
    shakeTime = duration;
}

let explosions = [];
let orbitals = [];

function createCheeseLord(hpMod = 1.0, speedMod = 1.0) {
    const allAttacks = ['BURST', 'TRIPLE_SHOT', 'WAVE', 'SINE', 'BOUNCE', 'WALL_STRIKE', 'CHARGE', 'BEAM_PREP', 'MINES', 'SPIRAL', 'SLAM_PREP', 'SUMMON', 'LAVA_PREP', 'PHASE_SHIFT', 'ORBITAL_STRIKE', 'GRAVITY_WELL', 'RING_SHOCK', 'CROSS_BEAM', 'STALACTITE', 'SUMMON_MINION', 'METEOR_SHOWER', 'LASER_GRID'];
    const allTraits = ['HOMING', 'BOOMERANG', 'RAGE', 'DEPRESSED', 'TRIUMVIRATE', 'STONE', 'SHARP', 'HEAL', 'CHILL', 'BOUNCY', 'GHOST', 'REACTIVE', 'ORBITAL', 'TELEPORT', 'TITAN', 'STATIC'];

    const cheese = {
        name: "Cheese Lord: The King of Chanakh",
        color: "#f1c40f",
        width: 120, height: 120,
        x: canvas.width / 2 - 60, y: 180,
        spawnX: canvas.width / 2 - 60,
        velY: 0,
        health: Math.floor(BOSS_MAX_HEALTH * hpMod * 2), // beefier
        maxHealth: Math.floor(BOSS_MAX_HEALTH * hpMod * 2),
        speedMod: speedMod,
        state: 'IDLE',
        attackTimer: 2.0,
        projectiles: [],
        seekers: [],
        mines: [],
        hitResonance: 0,
        phases: [
            { threshold: 1.0, attacks: allAttacks }
        ],
        phase: 0,
        traits: allTraits,
        isCheeseLord: true,
        minions: []
    };

    // Sub-modules to run additional attacks simultaneously
    for(let i=0; i<2; i++) {
        cheese.minions.push({
            name: "Cheese Lord Sub",
            color: "transparent",
            width: 1, height: 1,
            x: cheese.x, y: cheese.y,
            spawnX: cheese.x,
            velY: 0,
            health: 999999, maxHealth: 999999,
            speedMod: speedMod,
            state: 'IDLE',
            attackTimer: 2.0 + Math.random() * 2,
            projectiles: [],
            seekers: [],
            mines: [],
            hitResonance: 0,
            phases: [ { threshold: 1.0, attacks: allAttacks } ],
            phase: 0,
            isInvulnerable: true, 
            isCheeseSub: true
        });
    }

    return cheese;
}

function createInfiniteBoss() {
    const colors = ['#f1c40f', '#e67e22', '#e74c3c', '#9b59b6', '#3498db', '#1abc9c', '#2ecc71', '#ff4757', '#a29bfe', '#ffa502'];
    const color = colors[Math.floor(Math.random() * colors.length)];
    const hpScale = 1 + (defeatedBossesCount * 0.15);
    
    // Choose 3 random attacks from the available pool
    const pool = ['BURST', 'TRIPLE_SHOT', 'WAVE', 'SINE', 'BOUNCE', 'WALL_STRIKE', 'CHARGE', 'BEAM_PREP', 'MINES', 'SPIRAL', 'SLAM_PREP', 'SUMMON', 'LAVA_PREP', 'PHASE_SHIFT', 'ORBITAL_STRIKE', 'GRAVITY_WELL', 'RING_SHOCK', 'CROSS_BEAM', 'STALACTITE', 'SUMMON_MINION'];
    const chosenAttacks = [];
    const poolCopy = [...pool];
    for (let i = 0; i < 3; i++) {
        const idx = Math.floor(Math.random() * poolCopy.length);
        chosenAttacks.push(poolCopy[idx]);
        poolCopy.splice(idx, 1);
    }

    const traits = getTraits();
    return {
        id: -1, // Use -1 or similar for procedural bosses
        x: 400,
        y: 150,
        spawnX: 400,
        width: 80,
        height: 80,
        health: BOSS_MAX_HEALTH * hpScale,
        maxHealth: BOSS_MAX_HEALTH * hpScale,
        speedMod: traits.includes('RAGE') ? 1.5 : 1.0,
        traits: traits,
        state: 'IDLE',
        attackTimer: 2.0,
        phase: 0,
        color: color,
        name: `RNG CORE ${defeatedBossesCount + 1}`,
        targetX: 400,
        targetY: 150,
        projectiles: [],
        mines: [],
        seekers: [],
        minions: [],
        beam: { active: false, x1: 0, y1: 0, x2: 0, y2: 0, width: 0, timer: 0 },
        lastSpiralTick: 0,
        hitResonance: 0,
        slowTimer: 0,
        phases: [{ threshold: 1.0, attacks: chosenAttacks }] // Infinite bosses use all attacks from start
    };
}

let lastTime = 0; 
let gameTime = 0; 
const keys = {}; 
const touchKeys = { left: false, right: false, jump: false };

// Speedrun Timer
let startTime = 0;
let elapsedTime = 0;
let timerRunning = false;
let timerFinished = false;
let dialogueActive = false;
let currentInteractable = null;
let isCustomMode = false;
let isInfiniteMode = false;
let isSandboxMode = false;
let sandboxAttacks = [];
let defeatedBossesCount = 0;
let customLevelData = null;

function formatTime(ms) {
    let minutes = Math.floor(ms / 60000);
    let seconds = Math.floor((ms % 60000) / 1000);
    let centiseconds = Math.floor((ms % 1000) / 10);
    return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}.${centiseconds.toString().padStart(2, '0')}`;
}

// --- HELPER FOR ROTATED COLLISION ---
function getRotatedOverlap(p, obj) {
    const angle = (obj.currentAngle || 0) * (Math.PI / 180);
    const cx = obj.currentX + obj.width / 2;
    const cy = obj.currentY + obj.height / 2;

    const pCorners = [
        { x: p.x, y: p.y },
        { x: p.x + p.width, y: p.y },
        { x: p.x, y: p.y + p.height },
        { x: p.x + p.width, y: p.y + p.height }
    ];

    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const hw = obj.width / 2;
    const hh = obj.height / 2;

    const oCorners = [
        { x: cx + (-hw) * cos - (-hh) * sin, y: cy + (-hw) * sin + (-hh) * cos },
        { x: cx + (hw) * cos - (-hh) * sin, y: cy + (hw) * sin + (-hh) * cos },
        { x: cx + (hw) * cos - (hh) * sin, y: cy + (hw) * sin + (hh) * cos },
        { x: cx + (-hw) * cos - (hh) * sin, y: cy + (-hw) * sin + (hh) * cos }
    ];

    const axes = [
        { x: 1, y: 0 }, { x: 0, y: 1 },
        { x: cos, y: sin }, { x: -sin, y: cos }
    ];

    let minOverlap = Infinity;
    let overlapAxis = { x: 0, y: 0 };

    for (const axis of axes) {
        let minP = Infinity, maxP = -Infinity;
        for (const pt of pCorners) {
            const proj = pt.x * axis.x + pt.y * axis.y;
            minP = Math.min(minP, proj);
            maxP = Math.max(maxP, proj);
        }
        let minO = Infinity, maxO = -Infinity;
        for (const pt of oCorners) {
            const proj = pt.x * axis.x + pt.y * axis.y;
            minO = Math.min(minO, proj);
            maxO = Math.max(maxO, proj);
        }
        const overlap = Math.min(maxP, maxO) - Math.max(minP, minO);
        if (overlap < 0) return null;
        if (overlap < minOverlap) {
            minOverlap = overlap;
            overlapAxis = axis;
        }
    }

    const centerDist = { x: (p.x + p.width / 2) - cx, y: (p.y + p.height / 2) - cy };
    if (centerDist.x * overlapAxis.x + centerDist.y * overlapAxis.y < 0) {
        overlapAxis.x = -overlapAxis.x;
        overlapAxis.y = -overlapAxis.y;
    }
    return { x: overlapAxis.x * minOverlap, y: overlapAxis.y * minOverlap };
}

// 2. PLAYER DEFINITION
const player = {
    x: 100,
    y: 300,
    width: 30,
    height: 30,
    velX: 0,
    velY: 0,
    jumping: false,
    coyoteCounter: 0,
    color: localStorage.getItem('playerColor') || '#00d2ff',
    eyeStyle: localStorage.getItem('playerEyeStyle') || 'STARE',
    hat: localStorage.getItem('playerHat') || 'NONE',
    weaponType: localStorage.getItem('selectedWeapon') || 'GUN',
    weaponFlourish: localStorage.getItem('playerWeaponFlourish') || 'CLASSIC',
    health: PLAYER_MAX_HEALTH_DEFAULT,
    maxHealth: PLAYER_MAX_HEALTH_DEFAULT,
    invuln: 0,
    radius: 15,
    bullets: [],
    fireCooldown: 0,
    damage: JSON.parse(localStorage.getItem('stat_damage') || '10'),
    crit: JSON.parse(localStorage.getItem('stat_crit') || '0') / 100,
    multishot: 1
};

let playerMoveSpeed = JSON.parse(localStorage.getItem('stat_speed') || '450');
let jumpForce = JSON.parse(localStorage.getItem('stat_jump') || '-750');
let PLAYER_FIRE_RATE = JSON.parse(localStorage.getItem('stat_firerate') || '0.25');

function getTraits() {
    const availableTraits = ['HOMING', 'BOOMERANG', 'RAGE', 'DEPRESSED', 'TRIUMVIRATE', 'STONE', 'SHARP', 'HEAL', 'CHILL', 'BOUNCY', 'GHOST', 'REACTIVE', 'ORBITAL', 'TELEPORT', 'TITAN', 'STATIC'];
    let traits = [];
    let chosenTrait = availableTraits[Math.floor(Math.random() * availableTraits.length)];
    if (chosenTrait === 'TRIUMVIRATE') {
        traits.push('TRIUMVIRATE');
        const subset = availableTraits.filter(t => t !== 'TRIUMVIRATE');
        const t1 = subset.splice(Math.floor(Math.random() * subset.length), 1)[0];
        const t2 = subset.splice(Math.floor(Math.random() * subset.length), 1)[0];
        traits.push(t1, t2);
    } else {
        traits.push(chosenTrait);
    }
    return traits;
}

// 3. BOSS DEFINITION
function createBoss(index) {
    const data = BOSS_DATA[index];
    
    // Scale boss Health and Speed
    let hpMod = 1.0;
    let speedMod = 1.0;
    let traits = [];
    
    // In Normal mode, bosses don't have random traits. They are in Infinite and Sandbox.
    if (isInfiniteMode) {
        hpMod = Math.pow(1.25, defeatedBossesCount);
        speedMod = Math.pow(1.10, defeatedBossesCount);
        traits = getTraits();
    }
    if (isSandboxMode) {
        const hpVal = parseFloat(document.getElementById('sandbox-hp-val').innerText);
        if (!isNaN(hpVal)) hpMod = hpVal;
        traits = getTraits();
    }
    
    // Apply Rage trait multiplier
    if (traits.includes('RAGE')) {
        speedMod *= 1.5;
    }
    if (traits.includes('TITAN')) {
        hpMod *= 2.0;
        speedMod *= 0.6;
    }
    
    // Global Harder Scaling (25% harder on base health and speed)
    hpMod *= DIFFICULTY_SCALING;
    speedMod *= (1 + (DIFFICULTY_SCALING - 1) * 0.5);
    
    player.hitThisBoss = false; // Reset for No-Hit achievement
    return {
        id: index,
        x: data.spawnX,
        y: 190,
        spawnX: data.spawnX,
        width: 80 * (traits.includes('TITAN') ? 1.5 : 1.0),
        height: 80 * (traits.includes('TITAN') ? 1.5 : 1.0),
        health: Math.floor(BOSS_MAX_HEALTH * hpMod),
        maxHealth: Math.floor(BOSS_MAX_HEALTH * hpMod),
        speedMod: speedMod,
        traits: traits,
        state: 'IDLE', 
        attackTimer: 2.5, // Calm start for each boss
        phase: 0,
        phases: data.phases,
        color: data.color,
        name: data.name,
        targetX: data.spawnX,
        targetY: 190,
        projectiles: [],
        mines: [],
        seekers: [],
        beam: { active: false, x1: 0, y1: 0, x2: 0, y2: 0, width: 0, timer: 0 },
        lastSpiralTick: 0,
        hitResonance: 0
    };
}
let boss = createBoss(0);
let boss2 = null; // Removed in favor of rushIndex sequential logic

// 4. ARENA & ROOM DEFINITIONS
const DISABLE_BOSSES = true; // Temporarily comment out / disable bosses code for room refactor

let currentRoomIndex = 1;
let currentRoomType = 'STARTER'; // 'STARTER', 'STANDARD', 'MERCHANT', 'BOSS'
let roomDoors = {
    left: { active: false, isEntrance: false },
    right: { active: false, isEntrance: false },
    top: { active: false, isEntrance: false },
    bottom: { active: false, isEntrance: false }
};
let entranceDoorDir = null; // 'left' | 'right' | 'top' | 'bottom' | null
let entranceClosed = true;
let isTransitioningRoom = false;
let merchantShopActive = false;
let merchantSpawnedThisRun = false;
let playerCoins = 0;
let enemies = [];
let enemyProjectiles = [];

let roomTransition = {
    active: false,
    phase: 'IDLE', // 'OUT' | 'IN' | 'IDLE'
    progress: 0,
    duration: 0.3,
    nextRoomIndex: 1,
    exitDir: null,
    bannerText: '',
    bannerSubtext: ''
};

const DOOR_RECTS = {
    left: { x: 0, y: 260, width: 20, height: 120 },
    right: { x: 780, y: 260, width: 20, height: 120 },
    top: { x: 350, y: 0, width: 100, height: 20 },
    bottom: { x: 350, y: 380, width: 100, height: 20 }
};

const ARENA = []; // Dynamic boundary walls are generated per room

let worldObjects = [];
let spawnPoint = { x: 100, y: 300 };
let gameState = 'TITLE';

// --- CONTROLS CONFIG ---
let controls = {
    left: 'ArrowLeft',
    right: 'ArrowRight',
    jump: 'Space',
    reset: 'KeyR',
    interact: 'KeyE'
};

// Load controls from local storage
const savedControls = localStorage.getItem('platformer_controls');
if (savedControls) {
    try {
        const parsed = JSON.parse(savedControls);
        // Merge saved controls with defaults to ensure new actions like 'interact' exist
        controls = { ...controls, ...parsed };
    } catch (e) {
        console.error("Failed to parse saved controls", e);
    }
}

let remappingKey = null;

function remapKey(action) {
    remappingKey = action;
    const btn = document.getElementById(`key-${action}`);
    btn.innerText = 'Press any key...';
    btn.classList.add('waiting');
}

function saveControls() {
    try {
        localStorage.setItem('platformer_controls', JSON.stringify(controls));
    } catch (e) {
        console.error("Failed to save controls:", e);
    }
}

// --- UI MANAGEMENT ---
function toggleMobileMode() {
    mobileMode = !mobileMode;
    localStorage.setItem('platformer_mobile', mobileMode);
    updateSettingsUI();
    sfx.click();
}

function toggleSFX() {
    sfxEnabled = !sfxEnabled;
    localStorage.setItem('platformer_sfx', sfxEnabled);
    updateSettingsUI();
    if (sfxEnabled) sfx.click();
}

function updateSettingsUI() {
    const mobileBtn = document.getElementById('toggle-mobile');
    const sfxBtn = document.getElementById('toggle-sfx');
    const touchControls = document.getElementById('touch-controls');

    if (mobileBtn) {
        mobileBtn.innerText = mobileMode ? 'ON' : 'OFF';
        mobileBtn.className = mobileMode ? 'active' : '';
    }
    if (sfxBtn) {
        sfxBtn.innerText = sfxEnabled ? 'ON' : 'OFF';
        sfxBtn.className = sfxEnabled ? 'active' : '';
    }
    if (touchControls) {
        touchControls.style.display = (mobileMode && gameState === 'PLAYING') ? 'flex' : 'none';
    }
}

function startInfiniteMode() {
    isInfiniteMode = true;
    defeatedBossesCount = 0;
    startGame();
    document.getElementById('rush-counter').style.display = 'none';
    const inf = document.getElementById('infinite-counter');
    inf.style.display = 'block';
    inf.innerText = `DEFEATED: 0`;
}

function startGame() {
    gameState = 'PLAYING';
    dialogueActive = false;
    document.getElementById('title-screen').style.display = 'none';
    document.getElementById('controls-screen').style.display = 'none';
    document.getElementById('win-screen').style.display = 'none';
    document.getElementById('ui').style.display = 'block';
    
    currentLevel = 1;
    currentXP = 0;
    
    updateSettingsUI();
    sfx.click();
    
    // Reset timer state but wait for movement
    timerRunning = false;
    timerFinished = false;
    elapsedTime = 0;
    document.getElementById('timer-display').innerText = "00:00.00";
    
    initLevel();
}

function resetRun(backToMenu = true) {
    dialogueActive = false;
    const upgradeScreen = document.getElementById('upgrade-screen');
    if (upgradeScreen) upgradeScreen.style.display = 'none';

    if (backToMenu) {
        gameState = 'TITLE';
        isInfiniteMode = false;
        isSandboxMode = false;
        defeatedBossesCount = 0;
        document.getElementById('rush-counter').style.display = 'block';
        document.getElementById('infinite-counter').style.display = 'none';
        timerRunning = false;
        timerFinished = false;
        elapsedTime = 0;
        document.getElementById('title-screen').style.display = 'flex';
        document.getElementById('controls-screen').style.display = 'none';
        document.getElementById('win-screen').style.display = 'none';
        document.getElementById('ui').style.display = 'none';
        
        const indexScreen = document.getElementById('index-screen');
        if (indexScreen) indexScreen.style.display = 'none';
        const sandboxScreen = document.getElementById('sandbox-screen');
        if (sandboxScreen) sandboxScreen.style.display = 'none';
        const adminPanel = document.getElementById('admin-panel');
        if (adminPanel) adminPanel.style.display = 'none';
        const inventoryScreen = document.getElementById('inventory-screen');
        if (inventoryScreen) inventoryScreen.style.display = 'none';
    } else {
        startGame();
    }
}

function showTitle() {
    gameState = 'TITLE';
    document.getElementById('title-screen').style.display = 'flex';
    document.getElementById('controls-screen').style.display = 'none';
    document.getElementById('admin-panel').style.display = 'none';
    document.getElementById('credits-screen').style.display = 'none';
    const indexScreen = document.getElementById('index-screen');
    if (indexScreen) indexScreen.style.display = 'none';
    const sandboxScreen = document.getElementById('sandbox-screen');
    if (sandboxScreen) sandboxScreen.style.display = 'none';
    const avatarScreen = document.getElementById('avatar-screen');
    if (avatarScreen) avatarScreen.style.display = 'none';
    document.getElementById('ui').style.display = 'none';
    document.getElementById('xp-container').style.display = 'none';
}

function showAvatarEditor() {
    document.getElementById('title-screen').style.display = 'none';
    document.getElementById('avatar-screen').style.display = 'flex';
    initAvatarEditor();
}

const AVATAR_COLORS = [
    '#00d2ff', '#ff4757', '#2ecc71', '#f1c40f', '#9b59b6',
    '#e67e22', '#ffffff', '#2f3542', '#ff9f43', '#54a0ff'
];
const EYE_STYLES = ['STARE', 'NARROW', 'WINK', 'NONE', 'GLOW', 'CUTE'];
const HAT_STYLES = ['NONE', 'TOPHAT', 'BEANIE', 'HALO', 'CROWN', 'SPIKES'];

function initAvatarEditor() {
    const colorGrid = document.getElementById('color-options');
    if (colorGrid) {
        colorGrid.innerHTML = '';
        AVATAR_COLORS.forEach(color => {
            const div = document.createElement('div');
            div.className = `color-circle ${player.color === color ? 'active' : ''}`;
            div.style.backgroundColor = color;
            div.onclick = () => {
                player.color = color;
                localStorage.setItem('playerColor', color);
                initAvatarEditor();
            };
            colorGrid.appendChild(div);
        });
    }

    const eyeGrid = document.getElementById('eye-options');
    if (eyeGrid) {
        eyeGrid.innerHTML = '';
        EYE_STYLES.forEach(style => {
            const btn = document.createElement('button');
            btn.className = `eye-style-btn ${player.eyeStyle === style ? 'active' : ''}`;
            btn.innerText = style;
            btn.onclick = () => {
                player.eyeStyle = style;
                localStorage.setItem('playerEyeStyle', style);
                initAvatarEditor();
            };
            eyeGrid.appendChild(btn);
        });
    }

    const hatGrid = document.getElementById('hat-options');
    if (hatGrid) {
        hatGrid.innerHTML = '';
        HAT_STYLES.forEach(style => {
            const btn = document.createElement('button');
            btn.className = `eye-style-btn ${player.hat === style ? 'active' : ''}`;
            btn.innerText = style;
            btn.onclick = () => {
                player.hat = style;
                localStorage.setItem('playerHat', style);
                initAvatarEditor();
            };
            hatGrid.appendChild(btn);
        });
    }

    const weaponGrid = document.getElementById('weapon-options');
    if (weaponGrid) {
        weaponGrid.innerHTML = '';
        const WEAPONS_LIST = [
            { id: 'GUN', label: 'Pistol' },
            { id: 'SWORD', label: 'Blade' },
            { id: 'BOOMERANG', label: 'Ranger' },
            { id: 'GRENADE', label: 'Grenade' },
            { id: 'WAND', label: 'Mage' },
            { id: 'SPEEDSTER', label: 'Speedster' }
        ];
        WEAPONS_LIST.forEach(w => {
            const btn = document.createElement('button');
            btn.className = `eye-style-btn ${player.weaponType === w.id ? 'active' : ''}`;
            btn.innerText = w.label;
            btn.onclick = () => {
                player.weaponType = w.id;
                selectedWeapon = w.id;
                localStorage.setItem('selectedWeapon', w.id);
                if (w.id === 'SWORD') { player.damage = 25; PLAYER_FIRE_RATE = 0.4; player.hat = 'KNIGHT_HELMET'; player.outfit = 'ARMOR'; }
                else if (w.id === 'BOOMERANG') { player.damage = 20; PLAYER_FIRE_RATE = 1.0; player.hat = 'BANDANA'; player.outfit = 'SCOUT'; }
                else if (w.id === 'GRENADE') { player.damage = 40; PLAYER_FIRE_RATE = 1.2; player.hat = 'SOLDIER_HELMET'; player.outfit = 'SOLDIER'; }
                else if (w.id === 'WAND') { player.damage = 25; PLAYER_FIRE_RATE = 0.35; player.hasChargeShot = true; player.hat = 'WIZARD_HAT'; player.outfit = 'ROBE'; }
                else if (w.id === 'SPEEDSTER') { player.damage = 35; PLAYER_FIRE_RATE = 0.5; player.hat = 'SPIKES'; player.outfit = 'SUIT'; }
                else { player.damage = 10; PLAYER_FIRE_RATE = 0.25; player.hat = 'FEDORA'; player.outfit = 'SUIT'; }
                initAvatarEditor();
            };
            weaponGrid.appendChild(btn);
        });
    }

    const flourishGrid = document.getElementById('flourish-options');
    if (flourishGrid) {
        flourishGrid.innerHTML = '';
        const FLOURISH_LIST = [
            { id: 'CLASSIC', label: 'Classic' },
            { id: 'GOLDEN', label: '✨ Golden' },
            { id: 'NEON_CYBER', label: '⚡ Cyber Neon' },
            { id: 'INFERNO', label: '🔥 Inferno' },
            { id: 'VOID_DARK', label: '🌌 Void Dark' },
            { id: 'CELESTIAL', label: '👑 Celestial' }
        ];
        FLOURISH_LIST.forEach(f => {
            const btn = document.createElement('button');
            btn.className = `eye-style-btn ${player.weaponFlourish === f.id ? 'active' : ''}`;
            btn.innerText = f.label;
            btn.onclick = () => {
                player.weaponFlourish = f.id;
                localStorage.setItem('playerWeaponFlourish', f.id);
                initAvatarEditor();
            };
            flourishGrid.appendChild(btn);
        });
    }

    renderAvatarPreview();
}

function renderAvatarPreview() {
    const canvas = document.getElementById('avatarCanvas');
    if (canvas) {
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        drawPlayerAvatar(ctx, 15, 15, 45, 45, player.color, player.eyeStyle, player.hat, player.outfit, player.weaponType, player.weaponFlourish);
    }
    
    const creationCanvas = document.getElementById('creationCanvas');
    if (creationCanvas) {
        const ctx = creationCanvas.getContext('2d');
        ctx.clearRect(0, 0, creationCanvas.width, creationCanvas.height);
        drawPlayerAvatar(ctx, 10, 10, 60, 60, player.color, player.eyeStyle, player.hat, player.outfit, player.weaponType, player.weaponFlourish);
    }
}

function drawPlayerAvatar(ctx, x, y, w, h, color, eyeStyle, hatStyle = 'NONE', outfitStyle = 'NONE', weaponType = 'NONE', flourishStyle = 'NONE') {
    if (hatStyle === 'NONE' && player && player.hat) hatStyle = player.hat;
    if (outfitStyle === 'NONE' && player && player.outfit) outfitStyle = player.outfit;
    if (weaponType === 'NONE' && player && player.weaponType) weaponType = player.weaponType;
    if (flourishStyle === 'NONE' && player && player.weaponFlourish) flourishStyle = player.weaponFlourish;

    ctx.save();
    ctx.shadowBlur = 10;
    ctx.shadowColor = color;
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
    ctx.shadowBlur = 0;

    // --- OUTFITS ---
    if (outfitStyle === 'SUIT') {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(x + w * 0.3, y + h * 0.4);
        ctx.lineTo(x + w * 0.5, y + h * 0.7);
        ctx.lineTo(x + w * 0.7, y + h * 0.4);
        ctx.fill();
        ctx.fillStyle = '#e74c3c';
        ctx.beginPath();
        ctx.moveTo(x + w * 0.45, y + h * 0.45);
        ctx.lineTo(x + w * 0.55, y + h * 0.45);
        ctx.lineTo(x + w * 0.5, y + h * 0.85);
        ctx.fill();
        ctx.fillStyle = '#111111';
        ctx.fillRect(x + w * 0.1, y + h * 0.4, w * 0.2, h * 0.5);
        ctx.fillRect(x + w * 0.7, y + h * 0.4, w * 0.2, h * 0.5);
    } else if (outfitStyle === 'ARMOR') {
        ctx.fillStyle = '#bdc3c7';
        ctx.fillRect(x + w * 0.15, y + h * 0.45, w * 0.7, h * 0.5);
        ctx.fillStyle = '#7f8c8d';
        ctx.fillRect(x + w * 0.2, y + h * 0.5, w * 0.6, h * 0.4);
        ctx.fillStyle = '#f1c40f';
        ctx.fillRect(x + w * 0.45, y + h * 0.55, w * 0.1, h * 0.25);
        ctx.fillRect(x + w * 0.38, y + h * 0.62, w * 0.24, h * 0.1);
    } else if (outfitStyle === 'SCOUT') {
        ctx.fillStyle = '#d35400';
        ctx.fillRect(x + w * 0.15, y + h * 0.45, w * 0.7, h * 0.5);
        ctx.fillStyle = '#e67e22';
        ctx.fillRect(x + w * 0.25, y + h * 0.45, w * 0.5, h * 0.45);
        ctx.fillStyle = '#7e5109';
        ctx.fillRect(x + w * 0.1, y + h * 0.75, w * 0.8, h * 0.12);
        ctx.fillStyle = '#f39c12';
        ctx.fillRect(x + w * 0.6, y + h * 0.7, w * 0.2, h * 0.18);
    } else if (outfitStyle === 'SOLDIER') {
        ctx.fillStyle = '#1e8449';
        ctx.fillRect(x + w * 0.15, y + h * 0.45, w * 0.7, h * 0.5);
        ctx.fillStyle = '#145a32';
        ctx.fillRect(x + w * 0.2, y + h * 0.5, w * 0.25, h * 0.2);
        ctx.fillRect(x + w * 0.55, y + h * 0.6, w * 0.25, h * 0.2);
        ctx.fillStyle = '#f1c40f';
        ctx.fillRect(x + w * 0.2, y + h * 0.45, w * 0.1, h * 0.45);
        ctx.fillRect(x + w * 0.4, y + h * 0.45, w * 0.1, h * 0.45);
    } else if (outfitStyle === 'ROBE') {
        ctx.fillStyle = '#8e44ad';
        ctx.fillRect(x + w * 0.15, y + h * 0.4, w * 0.7, h * 0.58);
        ctx.fillStyle = '#f1c40f';
        ctx.fillRect(x + w * 0.15, y + h * 0.4, w * 0.08, h * 0.58);
        ctx.fillRect(x + w * 0.77, y + h * 0.4, w * 0.08, h * 0.58);
        ctx.fillStyle = '#00ffff';
        ctx.beginPath();
        ctx.arc(x + w * 0.5, y + h * 0.7, w * 0.12, 0, Math.PI * 2);
        ctx.fill();
    } else if (outfitStyle === 'DARK_ROBE') {
        ctx.fillStyle = '#2d132c';
        ctx.fillRect(x + w * 0.15, y + h * 0.4, w * 0.7, h * 0.58);
        ctx.fillStyle = '#a29bfe';
        ctx.fillRect(x + w * 0.15, y + h * 0.4, w * 0.08, h * 0.58);
        ctx.fillRect(x + w * 0.77, y + h * 0.4, w * 0.08, h * 0.58);
        ctx.fillStyle = '#8e44ad';
        ctx.beginPath();
        ctx.arc(x + w * 0.5, y + h * 0.7, w * 0.12, 0, Math.PI * 2);
        ctx.fill();
    } else if (outfitStyle === 'TUXEDO_CAPE') {
        ctx.fillStyle = '#111111';
        ctx.fillRect(x + w * 0.15, y + h * 0.4, w * 0.7, h * 0.55);
        ctx.fillStyle = '#ff4757';
        ctx.beginPath();
        ctx.moveTo(x + w * 0.1, y + h * 0.45);
        ctx.lineTo(x - w * 0.1, y + h * 0.95);
        ctx.lineTo(x + w * 0.3, y + h * 0.95);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(x + w * 0.9, y + h * 0.45);
        ctx.lineTo(x + w * 1.1, y + h * 0.95);
        ctx.lineTo(x + w * 0.7, y + h * 0.95);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(x + w * 0.35, y + h * 0.4);
        ctx.lineTo(x + w * 0.5, y + h * 0.65);
        ctx.lineTo(x + w * 0.65, y + h * 0.4);
        ctx.fill();
    }

    // --- HATS ---
    if (hatStyle !== 'NONE') {
        if (hatStyle === 'FEDORA') {
            ctx.fillStyle = '#1a252f';
            ctx.fillRect(x - w * 0.2, y - h * 0.05, w * 1.4, h * 0.12);
            ctx.fillStyle = '#2c3e50';
            ctx.fillRect(x + w * 0.1, y - h * 0.45, w * 0.8, h * 0.4);
            ctx.fillStyle = '#e74c3c';
            ctx.fillRect(x + w * 0.1, y - h * 0.15, w * 0.8, h * 0.1);
        } else if (hatStyle === 'KNIGHT_HELMET') {
            ctx.fillStyle = '#95a5a6';
            ctx.fillRect(x - w * 0.05, y - h * 0.4, w * 1.1, h * 0.45);
            ctx.fillStyle = '#e74c3c';
            ctx.beginPath();
            ctx.arc(x + w * 0.5, y - h * 0.45, w * 0.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#111';
            ctx.fillRect(x + w * 0.15, y - h * 0.2, w * 0.7, h * 0.08);
        } else if (hatStyle === 'BANDANA') {
            ctx.fillStyle = '#e67e22';
            ctx.fillRect(x - w * 0.05, y - h * 0.2, w * 1.1, h * 0.25);
            ctx.fillStyle = '#d35400';
            ctx.fillRect(x + w * 0.2, y - h * 0.15, w * 0.6, h * 0.1);
            ctx.fillStyle = '#2ecc71';
            ctx.beginPath();
            ctx.moveTo(x + w * 0.8, y - h * 0.2);
            ctx.lineTo(x + w * 1.0, y - h * 0.5);
            ctx.lineTo(x + w * 0.7, y - h * 0.3);
            ctx.fill();
        } else if (hatStyle === 'SOLDIER_HELMET') {
            ctx.fillStyle = '#1e8449';
            ctx.beginPath();
            ctx.arc(x + w * 0.5, y, w * 0.6, Math.PI, 0);
            ctx.fill();
            ctx.fillRect(x - w * 0.1, y - h * 0.08, w * 1.2, h * 0.1);
        } else if (hatStyle === 'WIZARD_HAT') {
            ctx.fillStyle = '#8e44ad';
            ctx.beginPath();
            ctx.moveTo(x - w * 0.2, y);
            ctx.lineTo(x + w * 0.5, y - h * 0.8);
            ctx.lineTo(x + w * 1.2, y);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = '#f1c40f';
            ctx.beginPath();
            ctx.arc(x + w * 0.5, y - h * 0.4, w * 0.12, 0, Math.PI * 2);
            ctx.fill();
        } else if (hatStyle === 'TOPHAT') {
            ctx.fillStyle = '#222';
            ctx.fillRect(x - w*0.1, y - h*0.1, w*1.2, h*0.1);
            ctx.fillRect(x + w*0.2, y - h*0.6, w*0.6, h*0.5);
        } else if (hatStyle === 'BEANIE') {
            ctx.fillStyle = '#ff4757';
            ctx.beginPath(); ctx.arc(x + w/2, y, w/2, Math.PI, 0); ctx.fill();
            ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x + w/2, y - w/2, w*0.1, 0, Math.PI*2); ctx.fill();
        } else if (hatStyle === 'HALO') {
            ctx.strokeStyle = '#f1c40f'; ctx.lineWidth = 3;
            ctx.beginPath(); ctx.ellipse(x + w/2, y - h*0.2, w*0.4, h*0.1, 0, 0, Math.PI*2); ctx.stroke();
        } else if (hatStyle === 'CROWN') {
            ctx.fillStyle = '#f1c40f';
            ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - h*0.3); ctx.lineTo(x + w*0.25, y - h*0.1);
            ctx.lineTo(x + w*0.5, y - h*0.3); ctx.lineTo(x + w*0.75, y - h*0.1); ctx.lineTo(x + w, y - h*0.3);
            ctx.lineTo(x + w, y); ctx.closePath(); ctx.fill();
        } else if (hatStyle === 'SPIKES') {
            ctx.fillStyle = '#222';
            for(let i=0; i<3; i++){
                ctx.beginPath(); ctx.moveTo(x + (i*w/2.5), y); ctx.lineTo(x + (i*w/2.5) + w*0.1, y - h*0.3);
                ctx.lineTo(x + (i*w/2.5) + w*0.2, y); ctx.fill();
            }
        } else if (hatStyle === 'SKELETON_HOOD') {
            ctx.fillStyle = '#2d132c';
            ctx.beginPath();
            ctx.arc(x + w * 0.5, y + h * 0.05, w * 0.55, Math.PI, 0);
            ctx.fill();
            ctx.fillRect(x, y - h * 0.05, w, h * 0.15);
            ctx.fillStyle = '#a29bfe';
            ctx.beginPath();
            ctx.arc(x + w * 0.5, y - h * 0.1, w * 0.15, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    // --- EYES ---
    ctx.fillStyle = '#fff';
    const eyeSize = w * 0.15;
    const eyeY = y + h * 0.3;
    const eyeSpacing = w * 0.25;
    const centerX = x + w / 2;

    if (eyeStyle === 'STARE') {
        ctx.fillRect(centerX - eyeSpacing - eyeSize/2, eyeY, eyeSize, eyeSize);
        ctx.fillRect(centerX + eyeSpacing - eyeSize/2, eyeY, eyeSize, eyeSize);
    } else if (eyeStyle === 'NARROW') {
        ctx.fillRect(centerX - eyeSpacing - eyeSize/2, eyeY + eyeSize/3, eyeSize, eyeSize/3);
        ctx.fillRect(centerX + eyeSpacing - eyeSize/2, eyeY + eyeSize/3, eyeSize, eyeSize/3);
    } else if (eyeStyle === 'WINK') {
        ctx.fillRect(centerX - eyeSpacing - eyeSize/2, eyeY, eyeSize, eyeSize);
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(centerX + eyeSpacing - eyeSize/2, eyeY + eyeSize/2);
        ctx.lineTo(centerX + eyeSpacing + eyeSize/2, eyeY + eyeSize/2); ctx.stroke();
    } else if (eyeStyle === 'GLOW') {
        ctx.shadowBlur = 15; ctx.shadowColor = '#fff'; ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(centerX - eyeSpacing, eyeY + eyeSize/2, eyeSize/2, 0, Math.PI * 2);
        ctx.arc(centerX + eyeSpacing, eyeY + eyeSize/2, eyeSize/2, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0;
    } else if (eyeStyle === 'CUTE') {
        ctx.beginPath(); ctx.arc(centerX - eyeSpacing, eyeY + eyeSize/2, eyeSize/2, 0, Math.PI * 2);
        ctx.arc(centerX + eyeSpacing, eyeY + eyeSize/2, eyeSize/2, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(centerX - eyeSpacing, eyeY + eyeSize/2, 1.5, 0, Math.PI * 2);
        ctx.arc(centerX + eyeSpacing, eyeY + eyeSize/2, 1.5, 0, Math.PI * 2); ctx.fill();
    }

    // --- CLASS WEAPON & COSMETIC FLOURISH HELD BY CHARACTER ---
    if (weaponType && weaponType !== 'NONE') {
        ctx.save();
        const wx = x + w + 3;
        const wy = y + h * 0.4;

        // Apply Cosmetic Flourish Effects Base
        if (flourishStyle === 'GOLDEN') {
            ctx.shadowBlur = 12;
            ctx.shadowColor = '#f1c40f';
        } else if (flourishStyle === 'NEON_CYBER') {
            ctx.shadowBlur = 14;
            ctx.shadowColor = '#00d2ff';
        } else if (flourishStyle === 'INFERNO') {
            ctx.shadowBlur = 14;
            ctx.shadowColor = '#ff4757';
        } else if (flourishStyle === 'VOID_DARK') {
            ctx.shadowBlur = 14;
            ctx.shadowColor = '#8e44ad';
        } else if (flourishStyle === 'CELESTIAL') {
            ctx.shadowBlur = 16;
            ctx.shadowColor = '#ffffff';
        }

        // Draw Base Weapon
        if (weaponType === 'GUN') {
            ctx.fillStyle = flourishStyle === 'GOLDEN' ? '#f1c40f' : (flourishStyle === 'NEON_CYBER' ? '#00d2ff' : '#bdc3c7');
            ctx.fillRect(wx - 2, wy - 3, w * 0.45, h * 0.2);
            ctx.fillRect(wx + 1, wy + 2, w * 0.15, h * 0.25);
        } else if (weaponType === 'SWORD') {
            ctx.fillStyle = flourishStyle === 'GOLDEN' ? '#f1c40f' : (flourishStyle === 'INFERNO' ? '#ff4757' : '#ecf0f1');
            ctx.fillRect(wx - 1, wy - h * 0.5, w * 0.15, h * 0.8);
            ctx.fillStyle = '#e74c3c';
            ctx.fillRect(wx - 4, wy + h * 0.1, w * 0.4, h * 0.1);
        } else if (weaponType === 'BOOMERANG') {
            ctx.strokeStyle = flourishStyle === 'GOLDEN' ? '#f1c40f' : (flourishStyle === 'NEON_CYBER' ? '#00d2ff' : '#e67e22');
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(wx - 3, wy - h * 0.3);
            ctx.lineTo(wx + w * 0.25, wy);
            ctx.lineTo(wx - 3, wy + h * 0.3);
            ctx.stroke();
        } else if (weaponType === 'GRENADE') {
            ctx.fillStyle = flourishStyle === 'INFERNO' ? '#e67e22' : (flourishStyle === 'VOID_DARK' ? '#8e44ad' : '#27ae60');
            ctx.beginPath();
            ctx.arc(wx + 2, wy, w * 0.22, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#f39c12';
            ctx.fillRect(wx, wy - w * 0.3, w * 0.12, h * 0.1);
        } else if (weaponType === 'WAND') {
            ctx.fillStyle = flourishStyle === 'VOID_DARK' ? '#8e44ad' : '#34495e';
            ctx.fillRect(wx - 1, wy - h * 0.4, w * 0.12, h * 0.8);
            ctx.fillStyle = flourishStyle === 'GOLDEN' ? '#f1c40f' : (flourishStyle === 'NEON_CYBER' ? '#00ffff' : '#ff00ff');
            ctx.beginPath();
            ctx.arc(wx, wy - h * 0.45, w * 0.18, 0, Math.PI * 2);
            ctx.fill();
        } else if (weaponType === 'SPEEDSTER') {
            ctx.fillStyle = flourishStyle === 'GOLDEN' ? '#f1c40f' : (flourishStyle === 'NEON_CYBER' ? '#00ffff' : '#1abc9c');
            ctx.beginPath();
            ctx.moveTo(wx + 2, wy - h * 0.4);
            ctx.lineTo(wx - 4, wy);
            ctx.lineTo(wx, wy);
            ctx.lineTo(wx - 2, wy + h * 0.4);
            ctx.lineTo(wx + 6, wy - h * 0.1);
            ctx.lineTo(wx + 2, wy - h * 0.1);
            ctx.closePath();
            ctx.fill();
        } else if (weaponType === 'NECROMANCER') {
            ctx.fillStyle = flourishStyle === 'VOID_DARK' ? '#8e44ad' : '#2c3e50';
            ctx.fillRect(wx - 1, wy - h * 0.5, w * 0.12, h * 0.9);
            ctx.fillStyle = flourishStyle === 'GOLDEN' ? '#f1c40f' : '#a29bfe';
            ctx.shadowBlur = 12;
            ctx.shadowColor = ctx.fillStyle;
            ctx.beginPath();
            ctx.arc(wx, wy - h * 0.55, w * 0.22, 0, Math.PI * 2);
            ctx.fill();
            ctx.shadowBlur = 0;
        } else if (weaponType === 'VAMPIRE') {
            ctx.fillStyle = flourishStyle === 'INFERNO' ? '#ff4757' : '#c0392b';
            ctx.shadowBlur = 12;
            ctx.shadowColor = '#ff4757';
            ctx.fillRect(wx - 2, wy - h * 0.2, w * 0.1, h * 0.5);
            ctx.fillRect(wx + 2, wy - h * 0.3, w * 0.1, h * 0.6);
            ctx.fillRect(wx + 6, wy - h * 0.2, w * 0.1, h * 0.5);
            ctx.shadowBlur = 0;
        } else if (weaponType === 'GLITCH') {
            ctx.fillStyle = '#00ffcc';
            ctx.shadowBlur = 12;
            ctx.shadowColor = '#ff00ff';
            ctx.fillRect(wx - 2, wy - 6, 10, 10);
            ctx.fillStyle = '#ff00ff';
            ctx.fillRect(wx, wy - 4, 6, 6);
            ctx.shadowBlur = 0;
        } else if (weaponType === 'AEGIS') {
            ctx.fillStyle = '#f1c40f';
            ctx.shadowBlur = 12;
            ctx.shadowColor = '#f1c40f';
            ctx.fillRect(wx - 2, wy - h * 0.4, w * 0.3, h * 0.7);
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(wx + 1, wy - h * 0.2, w * 0.1, h * 0.3);
            ctx.shadowBlur = 0;
        } else if (weaponType === 'HYPNOTIST') {
            ctx.fillStyle = '#fd79a8';
            ctx.shadowBlur = 12;
            ctx.shadowColor = '#fd79a8';
            ctx.fillRect(wx, wy - h * 0.4, 3, h * 0.8);
            ctx.beginPath();
            ctx.arc(wx + 1, wy - h * 0.45, 6, 0, Math.PI * 2);
            ctx.fill();
            ctx.shadowBlur = 0;
        }

        // Render Flourish Particles & Sparkles
        if (flourishStyle === 'GOLDEN') {
            ctx.fillStyle = '#fff';
            ctx.font = 'bold 8px sans-serif';
            ctx.fillText('✨', wx + 4, wy - 4);
        } else if (flourishStyle === 'NEON_CYBER') {
            ctx.strokeStyle = '#ff00ff';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(wx + 2, wy, w * 0.35, 0, Math.PI * 2);
            ctx.stroke();
        } else if (flourishStyle === 'INFERNO') {
            ctx.fillStyle = '#ff4757';
            ctx.beginPath();
            ctx.arc(wx + 2, wy - 6, 2, 0, Math.PI * 2);
            ctx.arc(wx - 1, wy - 10, 1.5, 0, Math.PI * 2);
            ctx.fill();
        } else if (flourishStyle === 'VOID_DARK') {
            ctx.strokeStyle = '#9b59b6';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.arc(wx + 2, wy, w * 0.3, 0, Math.PI * 1.5);
            ctx.stroke();
        } else if (flourishStyle === 'CELESTIAL') {
            ctx.strokeStyle = '#f1c40f';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.ellipse(wx + 2, wy - h * 0.5, w * 0.25, h * 0.08, 0, 0, Math.PI * 2);
            ctx.stroke();
        }

        ctx.restore();
    }

    ctx.restore();
}

function drawMannequin(ctx, obj) {
    const w = obj.width;
    const h = obj.height;
    const x = -w / 2;
    const y = -h / 2;

    const isEquipped = (selectedWeapon === obj.weaponType);

    // Pedestal Base
    ctx.fillStyle = '#2c3e50';
    ctx.strokeStyle = isEquipped ? '#2ecc71' : '#f39c12';
    ctx.lineWidth = isEquipped ? 3 : 1;
    ctx.fillRect(x - 6, y + h - 10, w + 12, 10);
    ctx.strokeRect(x - 6, y + h - 10, w + 12, 10);

    // Stand Pole
    ctx.fillStyle = '#7f8c8d';
    ctx.fillRect(-3, y + 18, 6, h - 28);

    // Mannequin Avatar Body Box
    const avatarX = x + 4;
    const avatarY = y + 2;
    const avatarW = w - 8;
    const avatarH = h - 22;

    drawPlayerAvatar(ctx, avatarX, avatarY, avatarW, avatarH, obj.color || '#34495e', 'STARE', obj.hatStyle, obj.outfitStyle, obj.weaponType, player.weaponFlourish);

    // Display Weapon Prop next to mannequin
    ctx.save();
    ctx.translate(w / 2 + 10, 0);
    if (obj.weaponType === 'GUN') {
        ctx.fillStyle = '#bdc3c7';
        ctx.fillRect(-6, -3, 12, 6);
        ctx.fillRect(-2, 3, 4, 6);
    } else if (obj.weaponType === 'SWORD') {
        ctx.fillStyle = '#ecf0f1';
        ctx.fillRect(-2, -14, 4, 24);
        ctx.fillStyle = '#e74c3c';
        ctx.fillRect(-6, 4, 12, 3);
    } else if (obj.weaponType === 'BOOMERANG') {
        ctx.strokeStyle = '#e67e22';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(-8, -8);
        ctx.lineTo(0, 6);
        ctx.lineTo(8, -8);
        ctx.stroke();
    } else if (obj.weaponType === 'GRENADE') {
        ctx.fillStyle = '#27ae60';
        ctx.beginPath();
        ctx.arc(0, 0, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f39c12';
        ctx.fillRect(-2, -10, 4, 3);
    } else if (obj.weaponType === 'WAND') {
        ctx.fillStyle = '#8e44ad';
        ctx.fillRect(-2, -12, 4, 22);
        ctx.fillStyle = '#ff00ff';
        ctx.shadowBlur = 10;
        ctx.shadowColor = '#ff00ff';
        ctx.beginPath();
        ctx.arc(0, -12, 5, 0, Math.PI * 2);
        ctx.fill();
    } else if (obj.weaponType === 'SPEEDSTER') {
        ctx.fillStyle = '#00ffff';
        ctx.shadowBlur = 10;
        ctx.shadowColor = '#00ffff';
        ctx.beginPath();
        ctx.moveTo(2, -12);
        ctx.lineTo(-6, 0);
        ctx.lineTo(0, 0);
        ctx.lineTo(-2, 12);
        ctx.lineTo(6, -2);
        ctx.lineTo(0, -2);
        ctx.closePath();
        ctx.fill();
        ctx.shadowBlur = 0;
    } else if (obj.weaponType === 'NECROMANCER') {
        ctx.fillStyle = '#2c3e50';
        ctx.fillRect(-2, -12, 4, 22);
        ctx.fillStyle = '#a29bfe';
        ctx.shadowBlur = 10;
        ctx.shadowColor = '#a29bfe';
        ctx.beginPath();
        ctx.arc(0, -12, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
    } else if (obj.weaponType === 'VAMPIRE') {
        ctx.fillStyle = '#ff4757';
        ctx.shadowBlur = 10;
        ctx.shadowColor = '#ff4757';
        for (let c = -1; c <= 1; c++) {
            ctx.fillRect(c * 4 - 1, -12, 2, 14);
        }
        ctx.shadowBlur = 0;
    } else if (obj.weaponType === 'GLITCH') {
        ctx.fillStyle = '#00ffcc';
        ctx.shadowBlur = 10;
        ctx.shadowColor = '#00ffcc';
        ctx.fillRect(-6, -6, 12, 12);
        ctx.fillStyle = '#ff00ff';
        ctx.fillRect(-3, -3, 6, 6);
        ctx.shadowBlur = 0;
    } else if (obj.weaponType === 'AEGIS') {
        ctx.fillStyle = '#f1c40f';
        ctx.shadowBlur = 10;
        ctx.shadowColor = '#f1c40f';
        ctx.fillRect(-6, -10, 12, 20);
        ctx.fillStyle = '#fff';
        ctx.fillRect(-2, -6, 4, 12);
        ctx.shadowBlur = 0;
    } else if (obj.weaponType === 'HYPNOTIST') {
        ctx.fillStyle = '#fd79a8';
        ctx.shadowBlur = 10;
        ctx.shadowColor = '#fd79a8';
        ctx.fillRect(-2, -12, 4, 22);
        ctx.beginPath();
        ctx.arc(0, -12, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
    }
    ctx.restore();

    // Class Name Title floating above
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.shadowBlur = 8;
    ctx.shadowColor = obj.color;
    ctx.fillText(obj.className.toUpperCase(), 0, y - 20);

    ctx.font = '10px sans-serif';
    ctx.fillStyle = isEquipped ? '#2ecc71' : '#f39c12';
    ctx.shadowBlur = isEquipped ? 10 : 0;
    ctx.shadowColor = '#2ecc71';
    ctx.fillText(isEquipped ? 'EQUIPPED ✔' : `[${obj.weaponName}]`, 0, y - 6);
}

function equipClass(obj) {
    if (!obj) return;
    selectedWeapon = obj.weaponType;
    player.weaponType = obj.weaponType;
    player.hat = obj.hatStyle;
    player.outfit = obj.outfitStyle;
    player.color = obj.color;

    localStorage.setItem('selectedWeapon', obj.weaponType);
    localStorage.setItem('playerHat', obj.hatStyle);
    localStorage.setItem('playerOutfit', obj.outfitStyle);
    localStorage.setItem('playerColor', obj.color);

    // Reset special mechanics
    player.hasChargeShot = false;
    player.isDashing = false;

    // Apply weapon & class specific baseline stats and Max HP
    if (player.weaponType === 'SWORD') {
        player.maxHealth = 14;
        player.damage = 25;
        PLAYER_FIRE_RATE = 0.4;
    } else if (player.weaponType === 'BOOMERANG') {
        player.maxHealth = 11;
        player.damage = player.boomerangDamage || 20;
        PLAYER_FIRE_RATE = 1.0; 
    } else if (player.weaponType === 'GRENADE') {
        player.maxHealth = 13;
        player.damage = player.grenadeDamage || 40;
        PLAYER_FIRE_RATE = 1.2;
    } else if (player.weaponType === 'WAND') {
        player.maxHealth = 10;
        player.damage = 25;
        PLAYER_FIRE_RATE = 0.35;
        player.hasChargeShot = true;
        player.chargeSpeed = 1.2;
    } else if (player.weaponType === 'SPEEDSTER') {
        player.maxHealth = 12;
        player.damage = 35;
        PLAYER_FIRE_RATE = 0.5;
        player.dashSpeed = 1000;
    } else if (player.weaponType === 'NECROMANCER') {
        player.maxHealth = 14;
        player.damage = 18;
        PLAYER_FIRE_RATE = 0.75; // Drastically reduced fire rate compared to Gangster (0.25)
        player.hasChargeShot = true;
        player.chargeSpeed = 1.0;
        player.souls = 0;
        player.maxSouls = player.maxSouls || 5;
        player.soulsPerKill = player.soulsPerKill || 1;
    } else if (player.weaponType === 'VAMPIRE') {
        player.maxHealth = 16;
        player.damage = 28;
        PLAYER_FIRE_RATE = 0.38;
    } else if (player.weaponType === 'GLITCH') {
        player.maxHealth = 15;
        player.damage = 20;
        PLAYER_FIRE_RATE = 0.3;
        player.isGlitch = true;
        player.glitchTimer = 10.0;
    } else if (player.weaponType === 'AEGIS') {
        player.maxHealth = 18;
        player.damage = 22;
        PLAYER_FIRE_RATE = 0.35;
        player.isShielding = false;
        player.heldProjectiles = [];
        player.heldMobs = [];
    } else if (player.weaponType === 'HYPNOTIST') {
        player.maxHealth = 12;
        player.damage = 25;
        PLAYER_FIRE_RATE = 0.45;
        player.possessedForm = null;
    } else { // GUN / Pistol (Gangster)
        player.maxHealth = 10;
        player.damage = 10;
        PLAYER_FIRE_RATE = 0.25;
    }

    player.health = player.maxHealth;
    updateHealthUI();

    sfx.win();
    setShake(6, 0.15);
    spawnParticles(player.x + player.width / 2, player.y + player.height / 2, obj.accentColor || '#f1c40f', 25);

    // Show temporary floating equip notification banner
    roomTransition.bannerText = `EQUIPPED ${obj.className.toUpperCase()} CLASS!`;
    roomTransition.bannerSubtext = `${obj.weaponName.toUpperCase()} • ${obj.description}`;
    roomTransition.active = true;
    roomTransition.phase = 'IN';
    roomTransition.progress = 0.5;
    setTimeout(() => {
        if (roomTransition.phase === 'IN') {
            roomTransition.active = false;
        }
    }, 1500);
}
window.equipClass = equipClass;

function showAdminPanel() {
    document.getElementById('title-screen').style.display = 'none';
    document.getElementById('admin-panel').style.display = 'flex';
}

async function postAnnouncement() {
    const input = document.getElementById('announcement-input');
    const message = input.value.trim();
    if (!message) return;

    try {
        await updateAnnouncement(message, true);
        alert("Announcement posted!");
        checkAnnouncement();
    } catch (e) {
        console.error(e);
        alert("Failed to post announcement.");
    }
}

async function clearAnnouncement() {
    try {
        await updateAnnouncement("", false);
        document.getElementById('announcement-input').value = "";
        alert("Announcement cleared.");
        checkAnnouncement();
    } catch (e) {
        console.error(e);
        alert("Failed to clear.");
    }
}

// Attach UI-related functions to window for onclick support in index.html
window.startGame = startGame;
window.startInfiniteMode = startInfiniteMode;
window.showControls = showControls;
window.showAdminPanel = showAdminPanel;
window.toggleMobileMode = toggleMobileMode;
window.toggleSFX = toggleSFX;
window.remapKey = remapKey;
window.resetRun = resetRun;
window.showTitle = showTitle;
window.showAvatarEditor = showAvatarEditor;
window.postAnnouncement = postAnnouncement;
window.clearAnnouncement = clearAnnouncement;
window.adminLogin = adminLogin;
window.selectWeapon = selectWeapon;
window.toggleInventory = toggleInventory;

function toggleInventory() {
    // Inventory card screen removed
    return;
}

// Attach new Sandbox & Index flows so they work from HTML
if (typeof showIndex !== 'undefined') window.showIndex = showIndex;
if (typeof showSandbox !== 'undefined') window.showSandbox = showSandbox;
if (typeof startSandboxRun !== 'undefined') window.startSandboxRun = startSandboxRun;

function selectWeapon(type) {
    selectedWeapon = type;
    const gunBtn = document.getElementById('weapon-gun');
    const swordBtn = document.getElementById('weapon-sword');
    const boomBtn = document.getElementById('weapon-boomerang');
    const greBtn = document.getElementById('weapon-grenade');
    const wandBtn = document.getElementById('weapon-wand');
    
    // Reset all
    if (gunBtn) { gunBtn.style.border = 'none'; gunBtn.style.opacity = '0.5'; }
    if (swordBtn) { swordBtn.style.border = 'none'; swordBtn.style.opacity = '0.5'; }
    if (boomBtn) { boomBtn.style.border = 'none'; boomBtn.style.opacity = '0.5'; }
    if (greBtn) { greBtn.style.border = 'none'; greBtn.style.opacity = '0.5'; }
    if (wandBtn) { wandBtn.style.border = 'none'; wandBtn.style.opacity = '0.5'; }

    const highlight = '2px solid #00d2ff';
    if (type === 'GUN') {
        if (gunBtn) { gunBtn.style.border = highlight; gunBtn.style.opacity = '1'; }
    } else if (type === 'SWORD') {
        if (swordBtn) { swordBtn.style.border = highlight; swordBtn.style.opacity = '1'; }
    } else if (type === 'BOOMERANG') {
        if (boomBtn) { boomBtn.style.border = highlight; boomBtn.style.opacity = '1'; }
    } else if (type === 'GRENADE') {
        if (greBtn) { greBtn.style.border = highlight; greBtn.style.opacity = '1'; }
    } else if (type === 'WAND') {
        if (wandBtn) { wandBtn.style.border = highlight; wandBtn.style.opacity = '1'; }
    }
}

window.submitAdminLogin = function() {
    const passInput = document.getElementById('admin-pass');
    const pass = passInput.value;
    if (pass === "admin123") {
        isAdminUser = true;
        updateAdminUI();
        document.getElementById('admin-login-form').style.display = 'none';
        alert("Admin mode activated.");
    } else {
        alert("Incorrect password.");
    }
    passInput.value = '';
};

async function adminLogin() {
    // Legacy function, no longer used by default but kept for internal compatibility if needed
    window.submitAdminLogin();
}

function showControls() {
    document.getElementById('title-screen').style.display = 'none';
    document.getElementById('controls-screen').style.display = 'flex';
    updateSettingsUI();
    for (let action in controls) {
        const btn = document.getElementById(`key-${action}`);
        if (btn) btn.innerText = controls[action];
    }
}

// --- PORTAL LOGIC ---
function setPlayerSize(newSize) {
    if (player.width === newSize) return; 
    sfx.portal();
    setShake(5, 0.15);
    spawnParticles(player.x + player.width/2, player.y + player.height/2, player.color, 15);
    let heightDiff = newSize - player.height;
    player.width = newSize;
    player.height = newSize;
    player.y -= heightDiff; 
}

// --- NPC & DIALOGUE ---
let typewriterHandle = null;

function openDialogue(text) {
    if (!text || dialogueActive) return;
    dialogueActive = true;
    const prompt = document.getElementById('interaction-prompt');
    prompt.innerHTML = '<div id="typewriter-content" style="min-height: 20px;"></div>';
    const content = document.getElementById('typewriter-content');
    prompt.classList.add('dialogue-active');
    sfx.click();

    // Typewriter effect
    if (typewriterHandle) clearInterval(typewriterHandle);
    let i = 0;
    typewriterHandle = setInterval(() => {
        if (i < text.length) {
            content.innerText += text.charAt(i);
            i++;
        } else {
            clearInterval(typewriterHandle);
            typewriterHandle = null;
            // Add a "Close" tip
            const rawKey = controls.interact || 'E';
            const keyName = rawKey.replace('Key', '').replace('Digit', '');
            const tip = document.createElement('div');
            tip.innerText = `[${keyName}] CLOSE`;
            tip.style.fontSize = '9px';
            tip.style.opacity = '0.5';
            tip.style.marginTop = '8px';
            tip.style.borderTop = '1px solid rgba(255,255,255,0.1)';
            tip.style.paddingTop = '4px';
            prompt.appendChild(tip);
        }
    }, 25);
}

function closeDialogue() {
    if (typewriterHandle) {
        clearInterval(typewriterHandle);
        typewriterHandle = null;
    }
    dialogueActive = false;
    const prompt = document.getElementById('interaction-prompt');
    prompt.classList.remove('dialogue-active');
    sfx.click();
}

// --- ROOM GENERATION & TRAVERSAL SYSTEM ---
const ROOM_PUZZLE_PIECES = [
    // --- STARTER ROOM PUZZLE PIECE ---
    {
        id: 'STARTER_PIECE',
        type: 'STARTER',
        validEntrances: [null],
        getExits: () => ['right'],
        buildObjects: () => [
            // Starter room platforms for 11 class mannequins
            { x: 10, y: 290, width: 65, height: 16, type: 'PLATFORM' },
            { x: 80, y: 290, width: 65, height: 16, type: 'PLATFORM' },
            { x: 150, y: 290, width: 65, height: 16, type: 'PLATFORM' },
            { x: 220, y: 290, width: 65, height: 16, type: 'PLATFORM' },
            { x: 290, y: 290, width: 65, height: 16, type: 'PLATFORM' },
            { x: 360, y: 290, width: 65, height: 16, type: 'PLATFORM' },
            { x: 430, y: 290, width: 65, height: 16, type: 'PLATFORM' },
            { x: 500, y: 290, width: 65, height: 16, type: 'PLATFORM' },
            { x: 570, y: 290, width: 65, height: 16, type: 'PLATFORM' },
            { x: 640, y: 290, width: 65, height: 16, type: 'PLATFORM' },
            { x: 710, y: 290, width: 65, height: 16, type: 'PLATFORM' },

            // Class Selection Mannequins
            {
                x: 22, y: 230, width: 40, height: 60,
                type: 'MANNEQUIN',
                classId: 'GANGSTER',
                className: 'Gangster',
                weaponType: 'GUN',
                weaponName: 'Pistol',
                hatStyle: 'FEDORA',
                outfitStyle: 'SUIT',
                color: '#34495e',
                accentColor: '#2c3e50',
                description: 'Pistol, Fedora & Suit'
            },
            {
                x: 92, y: 230, width: 40, height: 60,
                type: 'MANNEQUIN',
                classId: 'KNIGHT',
                className: 'Knight',
                weaponType: 'SWORD',
                weaponName: 'Sword',
                hatStyle: 'KNIGHT_HELMET',
                outfitStyle: 'ARMOR',
                color: '#7f8c8d',
                accentColor: '#bdc3c7',
                description: 'Sword & Suit of Armor'
            },
            {
                x: 162, y: 230, width: 40, height: 60,
                type: 'MANNEQUIN',
                classId: 'SCOUT',
                className: 'Scout',
                weaponType: 'BOOMERANG',
                weaponName: 'Boomerang',
                hatStyle: 'BANDANA',
                outfitStyle: 'SCOUT',
                color: '#e67e22',
                accentColor: '#d35400',
                description: 'Boomerang & Hunter Garb'
            },
            {
                x: 232, y: 230, width: 40, height: 60,
                type: 'MANNEQUIN',
                classId: 'SOLDIER',
                className: 'Soldier',
                weaponType: 'GRENADE',
                weaponName: 'Grenade',
                hatStyle: 'SOLDIER_HELMET',
                outfitStyle: 'SOLDIER',
                color: '#27ae60',
                accentColor: '#2ed573',
                description: 'Grenade & Combat Gear'
            },
            {
                x: 302, y: 230, width: 40, height: 60,
                type: 'MANNEQUIN',
                classId: 'MAGE',
                className: 'Mage',
                weaponType: 'WAND',
                weaponName: 'Wand',
                hatStyle: 'WIZARD_HAT',
                outfitStyle: 'ROBE',
                color: '#8e44ad',
                accentColor: '#ff00ff',
                description: 'Wand & Wizard Hat'
            },
            {
                x: 372, y: 230, width: 40, height: 60,
                type: 'MANNEQUIN',
                classId: 'SPEEDSTER',
                className: 'Speedster',
                weaponType: 'SPEEDSTER',
                weaponName: 'Dash',
                hatStyle: 'SPIKES',
                outfitStyle: 'SUIT',
                color: '#1abc9c',
                accentColor: '#00ffff',
                description: '+30% Ground Speed & Invincible Dash'
            },
            {
                x: 442, y: 230, width: 40, height: 60,
                type: 'MANNEQUIN',
                classId: 'NECROMANCER',
                className: 'Necromancer',
                weaponType: 'NECROMANCER',
                weaponName: 'Soul Staff',
                hatStyle: 'SKELETON_HOOD',
                outfitStyle: 'DARK_ROBE',
                color: '#8e44ad',
                accentColor: '#a29bfe',
                description: 'Stores Enemy Souls & Summons Skeletons'
            },
            {
                x: 512, y: 230, width: 40, height: 60,
                type: 'MANNEQUIN',
                classId: 'VAMPIRE',
                className: 'Vampire',
                weaponType: 'VAMPIRE',
                weaponName: 'Blood Claws',
                hatStyle: 'TOPHAT',
                outfitStyle: 'TUXEDO_CAPE',
                color: '#c0392b',
                accentColor: '#ff4757',
                description: 'Guaranteed Life Leach Melee Attacks'
            },
            {
                x: 582, y: 230, width: 40, height: 60,
                type: 'MANNEQUIN',
                classId: 'GLITCH',
                className: 'The Glitch',
                weaponType: 'GLITCH',
                weaponName: 'Glitch Core',
                hatStyle: 'CROWN',
                outfitStyle: 'ROBE',
                color: '#00ffcc',
                accentColor: '#ff00ff',
                description: 'Randomizes Stats, Weapon & Cards Every 10s'
            },
            {
                x: 652, y: 230, width: 40, height: 60,
                type: 'MANNEQUIN',
                classId: 'AEGIS',
                className: 'The Aegis',
                weaponType: 'AEGIS',
                weaponName: 'Aegis Shield',
                hatStyle: 'KNIGHT_HELMET',
                outfitStyle: 'ARMOR',
                color: '#f1c40f',
                accentColor: '#e67e22',
                description: 'Shield Catches Mobs & Bullets; Wall Slam Damage'
            },
            {
                x: 722, y: 230, width: 40, height: 60,
                type: 'MANNEQUIN',
                classId: 'HYPNOTIST',
                className: 'The Hypnotist',
                weaponType: 'HYPNOTIST',
                weaponName: 'Mind Ray',
                hatStyle: 'HALO',
                outfitStyle: 'DARK_ROBE',
                color: '#a29bfe',
                accentColor: '#fd79a8',
                description: 'Mind Control Projectile: Possess Non-Boss Enemies'
            }
        ]
    },

    // --- MERCHANT ROOM PUZZLE PIECES (Charlie's Shop) ---
    // 1. Merchant Horizontal: entrance left/right -> exit opposite side (right/left)
    {
        id: 'MERCHANT_HORIZONTAL',
        type: 'MERCHANT',
        validEntrances: ['left', 'right'],
        getExits: (entrance) => [entrance === 'left' ? 'right' : 'left'],
        buildObjects: () => [
            // Charlie shop stall elevated in center
            { x: 330, y: 260, width: 140, height: 18, type: 'PLATFORM' },
            {
                x: 380, y: 220, width: 40, height: 40,
                type: 'NPC',
                isCharlie: true,
                dialogue: "Bawk bawk! Welcome to Charlie's Shop! Check out my fine card upgrades!"
            },
            // Left and Right stepping platforms
            { x: 140, y: 320, width: 120, height: 18, type: 'PLATFORM' },
            { x: 540, y: 320, width: 120, height: 18, type: 'PLATFORM' }
        ]
    },

    // 2. Merchant Upward: entrance left/right -> exit top
    {
        id: 'MERCHANT_UPWARD',
        type: 'MERCHANT',
        validEntrances: ['left', 'right'],
        getExits: () => ['top'],
        buildObjects: () => [
            // Charlie on lower center-left platform
            { x: 180, y: 300, width: 140, height: 18, type: 'PLATFORM' },
            {
                x: 230, y: 260, width: 40, height: 40,
                type: 'NPC',
                isCharlie: true,
                dialogue: "Bawk bawk! Upgrade your cards before heading up the tower!"
            },
            // Platform staircase leading to top exit door (x: 350, y: 0)
            { x: 380, y: 230, width: 120, height: 18, type: 'PLATFORM' },
            { x: 540, y: 150, width: 120, height: 18, type: 'PLATFORM' },
            { x: 340, y: 70, width: 120, height: 18, type: 'PLATFORM' }
        ]
    },

    // 3. Merchant Dual Path: entrance left/right -> exits top AND opposite side
    {
        id: 'MERCHANT_DUAL',
        type: 'MERCHANT',
        validEntrances: ['left', 'right'],
        getExits: (entrance) => ['top', entrance === 'left' ? 'right' : 'left'],
        buildObjects: () => [
            // Charlie elevated on center platform
            { x: 330, y: 240, width: 140, height: 18, type: 'PLATFORM' },
            {
                x: 380, y: 200, width: 40, height: 40,
                type: 'NPC',
                isCharlie: true,
                dialogue: "Bawk bawk! Choose your path carefully! Get a card first!"
            },
            // Stepping platforms to side and top exits
            { x: 120, y: 310, width: 120, height: 18, type: 'PLATFORM' },
            { x: 560, y: 310, width: 120, height: 18, type: 'PLATFORM' },
            { x: 340, y: 70, width: 120, height: 18, type: 'PLATFORM' }
        ]
    },

    // --- STANDARD DUNGEON ROOM PUZZLE PIECES ---
    // 1. Straight Horizontal Corridor (left <-> right)
    {
        id: 'DUNGEON_CORRIDOR',
        type: 'STANDARD',
        validEntrances: ['left', 'right'],
        getExits: (entrance) => [entrance === 'left' ? 'right' : 'left'],
        buildObjects: () => [
            { x: 120, y: 300, width: 120, height: 18, type: 'PLATFORM' },
            { x: 340, y: 230, width: 120, height: 18, type: 'PLATFORM' },
            { x: 560, y: 300, width: 120, height: 18, type: 'PLATFORM' }
        ]
    },

    // 2. High Bridge & Ledges (left/right -> opposite side)
    {
        id: 'DUNGEON_HIGH_BRIDGE',
        type: 'STANDARD',
        validEntrances: ['left', 'right'],
        getExits: (entrance) => [entrance === 'left' ? 'right' : 'left'],
        buildObjects: () => [
            { x: 80, y: 310, width: 100, height: 18, type: 'PLATFORM' },
            { x: 240, y: 210, width: 320, height: 18, type: 'PLATFORM' },
            { x: 620, y: 310, width: 100, height: 18, type: 'PLATFORM' }
        ]
    },

    // 3. Ascending Tower (left/right/bottom -> top or side exits)
    {
        id: 'DUNGEON_TOWER_UP',
        type: 'STANDARD',
        validEntrances: ['left', 'right', 'bottom'],
        getExits: (entrance) => entrance === 'bottom' ? ['top', 'right', 'left'] : ['top'],
        buildObjects: () => [
            { x: 100, y: 340, width: 130, height: 18, type: 'PLATFORM' },
            { x: 570, y: 285, width: 130, height: 18, type: 'PLATFORM' },
            { x: 180, y: 220, width: 130, height: 18, type: 'PLATFORM' },
            { x: 450, y: 155, width: 120, height: 18, type: 'PLATFORM' },
            { x: 340, y: 95, width: 120, height: 18, type: 'PLATFORM' }
        ]
    },

    // 4. Bottom Entrance - Horizontal Diversion (bottom entrance -> left or right exit)
    {
        id: 'DUNGEON_BOTTOM_SPLIT',
        type: 'STANDARD',
        validEntrances: ['bottom'],
        getExits: () => ['left', 'right'],
        buildObjects: () => [
            { x: 340, y: 330, width: 120, height: 18, type: 'PLATFORM' },
            { x: 180, y: 260, width: 140, height: 18, type: 'PLATFORM' },
            { x: 480, y: 260, width: 140, height: 18, type: 'PLATFORM' },
            { x: 100, y: 180, width: 120, height: 18, type: 'PLATFORM' },
            { x: 580, y: 180, width: 120, height: 18, type: 'PLATFORM' }
        ]
    },

    // 5. Bottom Entrance - Right Turn (bottom entrance -> right exit)
    {
        id: 'DUNGEON_BOTTOM_RIGHT',
        type: 'STANDARD',
        validEntrances: ['bottom'],
        getExits: () => ['right'],
        buildObjects: () => [
            { x: 340, y: 330, width: 120, height: 18, type: 'PLATFORM' },
            { x: 220, y: 260, width: 140, height: 18, type: 'PLATFORM' },
            { x: 420, y: 200, width: 140, height: 18, type: 'PLATFORM' },
            { x: 600, y: 150, width: 120, height: 18, type: 'PLATFORM' }
        ]
    },

    // 4. Descending Shaft (top/left/right -> bottom exit)
    {
        id: 'DUNGEON_SHAFT_DOWN',
        type: 'STANDARD',
        validEntrances: ['top', 'left', 'right'],
        getExits: () => ['bottom'],
        buildObjects: () => [
            { x: 340, y: 70, width: 120, height: 18, type: 'PLATFORM' },
            { x: 140, y: 150, width: 120, height: 18, type: 'PLATFORM' },
            { x: 540, y: 220, width: 120, height: 18, type: 'PLATFORM' },
            { x: 160, y: 310, width: 120, height: 18, type: 'PLATFORM' },
            { x: 520, y: 310, width: 120, height: 18, type: 'PLATFORM' }
        ]
    },

    // 5. Crossroads Hub (left/right -> opposite side + top)
    {
        id: 'DUNGEON_CROSSROADS',
        type: 'STANDARD',
        validEntrances: ['left', 'right'],
        getExits: (entrance) => [entrance === 'left' ? 'right' : 'left', 'top'],
        buildObjects: () => [
            { x: 100, y: 310, width: 120, height: 18, type: 'PLATFORM' },
            { x: 330, y: 230, width: 140, height: 18, type: 'PLATFORM' },
            { x: 580, y: 310, width: 120, height: 18, type: 'PLATFORM' },
            { x: 340, y: 70, width: 120, height: 18, type: 'PLATFORM' }
        ]
    },

    // 6. Vertical Chasm (top/bottom -> opposite vertical side)
    {
        id: 'DUNGEON_VERTICAL_CHASM',
        type: 'STANDARD',
        validEntrances: ['top', 'bottom'],
        getExits: (entrance) => [entrance === 'top' ? 'bottom' : 'top'],
        buildObjects: () => [
            { x: 340, y: 70, width: 120, height: 18, type: 'PLATFORM' },
            { x: 160, y: 150, width: 120, height: 18, type: 'PLATFORM' },
            { x: 520, y: 230, width: 120, height: 18, type: 'PLATFORM' },
            { x: 160, y: 310, width: 120, height: 18, type: 'PLATFORM' },
            { x: 520, y: 310, width: 120, height: 18, type: 'PLATFORM' }
        ]
    },

    // --- BOSS ARENA PUZZLE PIECE ---
    {
        id: 'BOSS_ARENA',
        type: 'BOSS',
        validEntrances: ['left', 'right'],
        getExits: (entrance) => [entrance === 'left' ? 'right' : 'left'],
        buildObjects: () => [
            { x: 140, y: 270, width: 140, height: 18, type: 'PLATFORM' },
            { x: 520, y: 270, width: 140, height: 18, type: 'PLATFORM' },
            { x: 330, y: 170, width: 140, height: 18, type: 'PLATFORM' }
        ]
    }
];

function getOppositeDirection(dir) {
    if (dir === 'right') return 'left';
    if (dir === 'left') return 'right';
    if (dir === 'top') return 'bottom';
    if (dir === 'bottom') return 'top';
    return null;
}

function positionPlayerAtEntrance(dir) {
    if (dir === 'left') {
        player.x = 35;
        player.y = 320;
        player.velX = 220;
        player.velY = -80;
    } else if (dir === 'right') {
        player.x = 735;
        player.y = 320;
        player.velX = -220;
        player.velY = -80;
    } else if (dir === 'bottom') {
        player.x = 385;
        player.y = 330;
        player.velY = -520;
        player.velX = 0;
    } else if (dir === 'top') {
        player.x = 385;
        player.y = 35;
        player.velY = 320;
        player.velX = 0;
    } else {
        player.x = 80;
        player.y = 320;
        player.velX = 0;
        player.velY = 0;
    }
}

function buildRoomBoundaryWalls() {
    // Filter out existing boundary walls
    worldObjects = worldObjects.filter(o => !o.isBoundary);

    // Left Wall (x: 0, w: 20)
    const leftOpen = roomDoors.left.active && (!roomDoors.left.isEntrance || !entranceClosed) && !roomDoors.left.isLocked;
    if (leftOpen) {
        worldObjects.push({ x: 0, y: 0, width: 20, height: 260, type: 'PLATFORM', isBoundary: true });
        worldObjects.push({ x: 0, y: 380, width: 20, height: 20, type: 'PLATFORM', isBoundary: true });
    } else {
        worldObjects.push({ x: 0, y: 0, width: 20, height: 400, type: 'PLATFORM', isBoundary: true });
    }

    // Right Wall (x: 780, w: 20)
    const rightOpen = roomDoors.right.active && (!roomDoors.right.isEntrance || !entranceClosed) && !roomDoors.right.isLocked;
    if (rightOpen) {
        worldObjects.push({ x: 780, y: 0, width: 20, height: 260, type: 'PLATFORM', isBoundary: true });
        worldObjects.push({ x: 780, y: 380, width: 20, height: 20, type: 'PLATFORM', isBoundary: true });
    } else {
        worldObjects.push({ x: 780, y: 0, width: 20, height: 400, type: 'PLATFORM', isBoundary: true });
    }

    // Top Wall / Ceiling (y: 0, h: 20)
    const topOpen = roomDoors.top.active && (!roomDoors.top.isEntrance || !entranceClosed) && !roomDoors.top.isLocked;
    if (topOpen) {
        worldObjects.push({ x: 0, y: 0, width: 350, height: 20, type: 'PLATFORM', isBoundary: true });
        worldObjects.push({ x: 450, y: 0, width: 350, height: 20, type: 'PLATFORM', isBoundary: true });
    } else {
        worldObjects.push({ x: 0, y: 0, width: 800, height: 20, type: 'PLATFORM', isBoundary: true });
    }

    // Bottom Wall / Floor (y: 380, h: 20)
    const bottomOpen = roomDoors.bottom.active && (!roomDoors.bottom.isEntrance || !entranceClosed) && !roomDoors.bottom.isLocked;
    if (bottomOpen) {
        worldObjects.push({ x: 0, y: 380, width: 350, height: 20, type: 'PLATFORM', isBoundary: true });
        worldObjects.push({ x: 450, y: 380, width: 350, height: 20, type: 'PLATFORM', isBoundary: true });
    } else {
        worldObjects.push({ x: 0, y: 380, width: 800, height: 20, type: 'PLATFORM', isBoundary: true });
    }
}

function triggerRoomTransition(exitDir, nextRoomIndex) {
    if (isTransitioningRoom || roomTransition.active) return;

    // Check if exit door is locked or closed entrance
    if (roomDoors[exitDir]) {
        if (roomDoors[exitDir].isLocked || (roomDoors[exitDir].isEntrance && entranceClosed)) {
            setShake(4, 0.1);
            sfx.land();
            return;
        }
    }

    isTransitioningRoom = true;
    roomTransition.active = true;
    roomTransition.phase = 'OUT';
    roomTransition.progress = 0;
    roomTransition.nextRoomIndex = nextRoomIndex;
    roomTransition.exitDir = exitDir;

    if (exitDir === 'bottom') {
        player.velY = 400;
    } else if (exitDir === 'top') {
        player.velY = -500;
    } else if (exitDir === 'left') {
        player.velX = -300;
    } else if (exitDir === 'right') {
        player.velX = 300;
    }

    sfx.portal();
    setShake(8, 0.15);
    spawnParticles(player.x + player.width / 2, player.y + player.height / 2, '#f1c40f', 30);
}

let currentFloor = 1;
let charlieRoomFloor2 = 13;

function getMaxRoomsForFloor(floor) {
    if (floor === 1) return 10;
    if (floor === 2) return 15;
    if (floor === 3) return 12;
    return 10;
}

function spawnRoomEnemies(objects) {
    enemies = [];
    enemyProjectiles = [];

    // Filter platforms to ensure enemies only spawn on playable non-boundary platforms inside playable area
    const platforms = objects.filter(o => o.type === 'PLATFORM' && !o.isBoundary && o.width >= 70 && o.x >= 70 && o.y >= 70 && o.x + o.width <= canvas.width - 70);
    if (platforms.length === 0) return;

    if (currentFloor === 3) {
        // Floor 3 Overclocked Reactor - Bullet Hell Synergy
        // Shockwave Brutes, Diamond Sentries, Barricades, Phantoms, Tri-Darts
        const floor3Types = ['SHOCKWAVE_BRUTE', 'DIAMOND_SENTRY', 'BARRICADE', 'PHANTOM', 'TRI_DART'];
        const count = Math.min(8, Math.max(5, Math.floor(4 + currentRoomIndex * 0.35 + Math.random() * 2)));

        for (let i = 0; i < count; i++) {
            const plat = platforms[Math.floor(Math.random() * platforms.length)];
            let type;
            if (i === 0) type = 'SHOCKWAVE_BRUTE';
            else if (i === 1) type = 'DIAMOND_SENTRY';
            else if (i === 2) type = 'BARRICADE';
            else type = floor3Types[Math.floor(Math.random() * floor3Types.length)];

            // Strict safe-bounds clamping: keep away from top-left wall and outer boundary edges
            let spawnX = Math.max(90, Math.min(canvas.width - 120, plat.x + 15 + Math.random() * Math.max(10, plat.width - 45)));
            let spawnY = Math.max(80, Math.min(canvas.height - 100, plat.y - 35));

            if (type === 'SHOCKWAVE_BRUTE') {
                enemies.push({
                    id: i,
                    type: 'SHOCKWAVE_BRUTE',
                    x: spawnX,
                    y: Math.max(80, Math.min(canvas.height - 110, spawnY - 20)),
                    width: 44,
                    height: 44,
                    health: 55 + currentRoomIndex * 4,
                    maxHealth: 55 + currentRoomIndex * 4,
                    color: '#ff0055',
                    chargeTimer: 0,
                    hitTimer: 0
                });
            } else if (type === 'DIAMOND_SENTRY') {
                enemies.push({
                    id: i,
                    type: 'DIAMOND_SENTRY',
                    x: spawnX,
                    y: Math.max(80, Math.min(canvas.height - 110, spawnY - 30)),
                    width: 32,
                    height: 32,
                    health: 35 + currentRoomIndex * 3,
                    maxHealth: 35 + currentRoomIndex * 3,
                    color: '#e74c3c',
                    fireTimer: 0,
                    hitTimer: 0
                });
            } else if (type === 'BARRICADE') {
                enemies.push({
                    id: i,
                    type: 'BARRICADE',
                    x: spawnX,
                    y: Math.max(80, Math.min(canvas.height - 110, plat.y - 50)),
                    width: 30,
                    height: 50,
                    health: 80 + currentRoomIndex * 5,
                    maxHealth: 80 + currentRoomIndex * 5,
                    color: '#ffffff',
                    hitTimer: 0
                });
            } else if (type === 'PHANTOM') {
                enemies.push({
                    id: i,
                    type: 'PHANTOM',
                    x: spawnX,
                    y: Math.max(80, Math.min(canvas.height - 110, spawnY - 30)),
                    width: 28,
                    height: 28,
                    health: 30 + currentRoomIndex * 3,
                    maxHealth: 30 + currentRoomIndex * 3,
                    color: '#ff00ff',
                    teleTimer: 0,
                    hitTimer: 0
                });
            } else if (type === 'TRI_DART') {
                enemies.push({
                    id: i,
                    type: 'TRI_DART',
                    x: spawnX,
                    y: Math.max(80, Math.min(canvas.height - 110, spawnY - 40)),
                    width: 22,
                    height: 22,
                    vx: (Math.random() - 0.5) * 160,
                    vy: (Math.random() - 0.5) * 160,
                    health: 18 + currentRoomIndex * 2,
                    maxHealth: 18 + currentRoomIndex * 2,
                    color: '#ff7675',
                    hitTimer: 0
                });
            }
        }
    } else if (currentFloor === 2) {
        // Floor 2 High Security Prison Enemy Synergy
        // Synergy: Tethers restrict movement, Sparks & Hex-Splitters fill restricted zones, Orbitals require precise aim
        const floor2Types = ['TETHER', 'ORBITAL', 'HEX_SPLITTER', 'SPARK'];
        const count = Math.min(6, Math.max(3, Math.floor(2 + currentRoomIndex * 0.3 + Math.random() * 1.5)));

        for (let i = 0; i < count; i++) {
            const plat = platforms[Math.floor(Math.random() * platforms.length)];
            let type;
            if (i === 0) type = 'TETHER';
            else if (i === 1) type = 'ORBITAL';
            else type = floor2Types[Math.floor(Math.random() * floor2Types.length)];

            let spawnX = plat.x + 15 + Math.random() * Math.max(10, plat.width - 45);
            let spawnY = plat.y - 35;

            if (type === 'TETHER') {
                const orientation = Math.random() < 0.5 ? 'HORIZONTAL' : 'VERTICAL';
                enemies.push({
                    id: i,
                    type: 'TETHER',
                    x: spawnX,
                    y: Math.max(60, spawnY - 30),
                    width: 32,
                    height: 32,
                    health: 35 + currentRoomIndex * 3,
                    maxHealth: 35 + currentRoomIndex * 3,
                    color: '#e74c3c',
                    laserOrientation: orientation,
                    laserAngle: orientation === 'HORIZONTAL' ? 0 : Math.PI / 2,
                    laserTimer: 0,
                    hitTimer: 0
                });
            } else if (type === 'ORBITAL') {
                enemies.push({
                    id: i,
                    type: 'ORBITAL',
                    x: spawnX,
                    y: Math.max(50, spawnY - 60 - Math.random() * 40),
                    width: 36,
                    height: 36,
                    health: 35 + currentRoomIndex * 3,
                    maxHealth: 35 + currentRoomIndex * 3,
                    color: '#00d2ff',
                    shieldAngle: Math.random() * Math.PI * 2,
                    shields: [
                        { hp: 14 + currentRoomIndex, maxHp: 14 + currentRoomIndex },
                        { hp: 14 + currentRoomIndex, maxHp: 14 + currentRoomIndex },
                        { hp: 14 + currentRoomIndex, maxHp: 14 + currentRoomIndex }
                    ],
                    shootTimer: 1.2 + Math.random() * 1.2,
                    hitTimer: 0
                });
            } else if (type === 'HEX_SPLITTER') {
                enemies.push({
                    id: i,
                    type: 'HEX_SPLITTER',
                    x: spawnX,
                    y: spawnY,
                    width: 40,
                    height: 40,
                    vx: 0,
                    vy: 0,
                    speed: 120 + Math.random() * 20,
                    health: 45 + currentRoomIndex * 4,
                    maxHealth: 45 + currentRoomIndex * 4,
                    color: '#9b59b6',
                    hitTimer: 0,
                    jumpTimer: 0
                });
            } else if (type === 'SPARK') {
                const ang = Math.random() * Math.PI * 2;
                const spd = 260 + Math.random() * 50;
                enemies.push({
                    id: i,
                    type: 'SPARK',
                    x: Math.max(40, Math.min(canvas.width - 60, spawnX)),
                    y: Math.max(40, spawnY - 80),
                    width: 22,
                    height: 22,
                    vx: Math.cos(ang) * spd,
                    vy: Math.sin(ang) * spd,
                    health: 25 + currentRoomIndex * 2,
                    maxHealth: 25 + currentRoomIndex * 2,
                    color: '#f1c40f',
                    tweakTimer: 1.0 + Math.random() * 0.8,
                    hitTimer: 0
                });
            }
        }
    } else {
        const count = Math.min(5, Math.max(2, Math.floor(1 + currentRoomIndex * 0.4 + Math.random() * 1.5)));
        const enemyTypes = ['MELEE_CHASER', 'RANGED_TURRET', 'RUSHING_SKELETON', 'FLYING_BAT'];

        for (let i = 0; i < count; i++) {
            const plat = platforms[Math.floor(Math.random() * platforms.length)];
            const type = enemyTypes[Math.floor(Math.random() * enemyTypes.length)];
            let spawnX = plat.x + 15 + Math.random() * Math.max(10, plat.width - 45);
            let spawnY = plat.y - 32;

            if (type === 'MELEE_CHASER') {
                enemies.push({
                    id: i,
                    type: 'MELEE_CHASER',
                    x: spawnX,
                    y: spawnY,
                    width: 28,
                    height: 28,
                    vx: 0,
                    vy: 0,
                    speed: 130 + Math.random() * 30,
                    health: 18 + currentRoomIndex * 3,
                    maxHealth: 18 + currentRoomIndex * 3,
                    color: '#2ecc71',
                    hitTimer: 0,
                    jumpTimer: 0
                });
            } else if (type === 'RANGED_TURRET') {
                enemies.push({
                    id: i,
                    type: 'RANGED_TURRET',
                    x: spawnX,
                    y: spawnY - 4,
                    width: 32,
                    height: 32,
                    vx: 0,
                    vy: 0,
                    health: 22 + currentRoomIndex * 4,
                    maxHealth: 22 + currentRoomIndex * 4,
                    color: '#9b59b6',
                    shootTimer: 1.2 + Math.random() * 1.5,
                    hitTimer: 0
                });
            } else if (type === 'RUSHING_SKELETON') {
                enemies.push({
                    id: i,
                    type: 'RUSHING_SKELETON',
                    x: spawnX,
                    y: spawnY,
                    width: 26,
                    height: 32,
                    vx: 0,
                    vy: 0,
                    speed: 180,
                    health: 15 + currentRoomIndex * 2,
                    maxHealth: 15 + currentRoomIndex * 2,
                    color: '#ecf0f1',
                    hitTimer: 0
                });
            } else if (type === 'FLYING_BAT') {
                enemies.push({
                    id: i,
                    type: 'FLYING_BAT',
                    x: spawnX,
                    y: Math.max(50, spawnY - 60 - Math.random() * 60),
                    width: 24,
                    height: 20,
                    vx: 0,
                    vy: 0,
                    speed: 110 + Math.random() * 30,
                    health: 12 + currentRoomIndex * 2,
                    maxHealth: 12 + currentRoomIndex * 2,
                    color: '#e74c3c',
                    hitTimer: 0,
                    wingTimer: Math.random() * 10
                });
            }
        }
    }

    if (enemies.length > 0) {
        Object.keys(roomDoors).forEach(d => {
            if (roomDoors[d].active && !roomDoors[d].isEntrance) {
                roomDoors[d].isLocked = true;
            }
        });
        buildRoomBoundaryWalls();
    }
}

function checkRoomCleared() {
    if (currentRoomType === 'STANDARD' && enemies.length === 0) {
        let wasLocked = false;
        Object.keys(roomDoors).forEach(d => {
            if (roomDoors[d].isLocked) {
                roomDoors[d].isLocked = false;
                wasLocked = true;
            }
        });

        if (wasLocked) {
            sfx.portal();
            setShake(10, 0.25);
            buildRoomBoundaryWalls();
            Object.keys(roomDoors).forEach(d => {
                const door = roomDoors[d];
                if (door.active && !door.isEntrance) {
                    const rect = DOOR_RECTS[d];
                    spawnParticles(rect.x + rect.width / 2, rect.y + rect.height / 2, '#2ecc71', 25);
                }
            });
            roomTransition.bannerSubtext = "ROOM CLEARED - EXITS UNLOCKED! 🔓";
        }
    }
}

const MERCHANT_CARD_POOL = [
    { id: 'DAMAGE_BOOST', title: 'Power Surge', rarity: 'COMMON', buff: '+5 Attack Damage', run: () => { player.damage = (player.damage || 20) + 5; } },
    { id: 'SPEED_BOOST', title: 'Overclock', rarity: 'COMMON', buff: '+50 Movement Speed', run: () => { playerMoveSpeed += 50; } },
    { id: 'CRIT_BOOST', title: 'Targeting Matrix', rarity: 'RARE', buff: '+15% Crit Chance', run: () => { player.crit = (player.crit || 0) + 0.15; } },
    { id: 'MAX_HP', title: 'Nano Armor', rarity: 'RARE', buff: '+5 Max HP & Full Heal', run: () => { player.maxHealth += 5; player.health = player.maxHealth; } },
    { id: 'FIRE_RATE', title: 'Rapid Trigger', rarity: 'RARE', buff: '+25% Fire Rate', run: () => { PLAYER_FIRE_RATE *= 0.75; } },
    { id: 'MULTISHOT', title: 'Split Barrel', rarity: 'EPIC', buff: '+1 Extra Projectile', run: () => { player.multishot = (player.multishot || 1) + 1; } },
    { id: 'BOUNCE_SHOT', title: 'Ricochet Shells', rarity: 'EPIC', buff: '+2 Projectile Bounces', run: () => { player.bounces = (player.bounces || 0) + 2; } },
    { id: 'VAMPIRE_TOUCH', title: 'Siphon Core', rarity: 'LEGENDARY', buff: '+10% Life Leech on Hit', run: () => { player.lifesteal = (player.lifesteal || 0) + 0.1; } },
    { id: 'HYPER_DASH', title: 'Warp Thrusters', rarity: 'LEGENDARY', buff: 'Invincible High Speed Dash', run: () => { player.dashSpeed = 1200; player.dashExplosiveTrail = true; } }
];

let currentMerchantItems = null;

function generateMerchantItems() {
    const pool = [...MERCHANT_CARD_POOL];
    const choices = [];
    for (let i = 0; i < 3 && pool.length > 0; i++) {
        const idx = Math.floor(Math.random() * pool.length);
        const up = pool[idx];
        let price = 5;
        if (up.rarity === 'RARE') price = 8;
        else if (up.rarity === 'EPIC') price = 12;
        else if (up.rarity === 'LEGENDARY') price = 18;
        
        choices.push({
            upgrade: up,
            price: price,
            purchased: false
        });
        pool.splice(idx, 1);
    }
    return choices;
}

function loadRoom(roomIndex, cameFromDir = null) {
    currentRoomIndex = roomIndex;
    boss = null;
    enemies = [];
    enemyProjectiles = [];

    roomDoors = {
        left: { active: false, isEntrance: false, isLocked: false },
        right: { active: false, isEntrance: false, isLocked: false },
        top: { active: false, isEntrance: false, isLocked: false },
        bottom: { active: false, isEntrance: false, isLocked: false }
    };

    worldObjects = [];
    lavaTimer = 0;
    lavaFlash = 0;

    const maxRooms = getMaxRoomsForFloor(currentFloor);

    if (currentRoomIndex === 1) {
        currentRoomType = 'STARTER';
        entranceDoorDir = null;
        entranceClosed = true;

        if (currentFloor > 1) {
            player.health = player.maxHealth;
            sfx.heal();
            spawnParticles(player.x + player.width / 2, player.y + player.height / 2, '#2ecc71', 30);
            roomTransition.bannerText = "SAFE ROOM HEALED! ❤️";
            roomTransition.bannerSubtext = "HEALTH FULLY RESTORED";
            roomTransition.active = true;
            roomTransition.phase = 'IN';
            roomTransition.progress = 0.5;
            setTimeout(() => {
                if (roomTransition.phase === 'IN') roomTransition.active = false;
            }, 1500);
        }

        const piece = ROOM_PUZZLE_PIECES.find(p => p.id === 'STARTER_PIECE');
        const exits = piece.getExits(null);
        exits.forEach(d => {
            roomDoors[d].active = true;
            roomDoors[d].isEntrance = false;
            roomDoors[d].isLocked = false;
        });

        worldObjects = piece.buildObjects(null);

        player.x = 80;
        player.y = 330;
        player.velX = 0;
        player.velY = 0;
    } else if (currentRoomIndex === maxRooms) {
        currentRoomType = 'BOSS';
        entranceDoorDir = getOppositeDirection(cameFromDir) || 'left';
        entranceClosed = false;

        roomDoors[entranceDoorDir].active = true;
        roomDoors[entranceDoorDir].isEntrance = true;

        const piece = ROOM_PUZZLE_PIECES.find(p => p.id === 'BOSS_ARENA');
        const exits = piece.getExits(entranceDoorDir);
        exits.forEach(d => {
            roomDoors[d].active = true;
            roomDoors[d].isEntrance = false;
            roomDoors[d].isLocked = true;
        });

        worldObjects = piece.buildObjects(entranceDoorDir);
        positionPlayerAtEntrance(entranceDoorDir);

        // Spawn Boss in Boss Room! (Floor 1: Alpha Core, Floor 2: Beta Core, Floor 3: Gamma Core)
        const bossIndex = currentFloor === 1 ? 0 : (currentFloor === 2 ? 1 : 2);
        boss = createBoss(bossIndex);
    } else {
        // Intermediary rooms
        entranceDoorDir = getOppositeDirection(cameFromDir) || 'left';
        entranceClosed = false;

        if (isInfiniteMode) {
            if (Math.random() < 0.15) {
                currentRoomType = 'MERCHANT';
            } else {
                currentRoomType = 'STANDARD';
            }
        } else if (currentFloor === 3) {
            if (currentRoomIndex === 9 || currentRoomIndex === 10) {
                currentRoomType = 'MERCHANT';
                merchantSpawnedThisRun = true;
            } else {
                currentRoomType = 'STANDARD';
            }
        } else if (currentFloor === 2) {
            if (currentRoomIndex === charlieRoomFloor2) {
                currentRoomType = 'MERCHANT';
                merchantSpawnedThisRun = true;
            } else {
                currentRoomType = 'STANDARD';
            }
        } else {
            if (!merchantSpawnedThisRun && (currentRoomIndex === 5 || currentRoomIndex === 6)) {
                if (currentRoomIndex === 6 || Math.random() < 0.85) {
                    currentRoomType = 'MERCHANT';
                    merchantSpawnedThisRun = true;
                } else {
                    currentRoomType = 'STANDARD';
                }
            } else if (!merchantSpawnedThisRun && currentRoomIndex >= 7) {
                currentRoomType = 'MERCHANT';
                merchantSpawnedThisRun = true;
            } else {
                currentRoomType = 'STANDARD';
            }
        }

        if (currentRoomType === 'MERCHANT') {
            currentMerchantItems = generateMerchantItems();
        }

        let matchingPieces = ROOM_PUZZLE_PIECES.filter(p => p.type === currentRoomType && p.validEntrances.includes(entranceDoorDir));

        if (matchingPieces.length === 0) {
            matchingPieces = ROOM_PUZZLE_PIECES.filter(p => p.type === currentRoomType);
        }

        const selectedPiece = matchingPieces[Math.floor(Math.random() * matchingPieces.length)];

        roomDoors[entranceDoorDir].active = true;
        roomDoors[entranceDoorDir].isEntrance = true;

        const exitDirs = selectedPiece.getExits(entranceDoorDir);
        exitDirs.forEach(d => {
            roomDoors[d].active = true;
            roomDoors[d].isEntrance = false;
            roomDoors[d].isLocked = false;
        });

        worldObjects = selectedPiece.buildObjects(entranceDoorDir);

        if (player.hasBluePlatforms && worldObjects && worldObjects.length > 0) {
            let eligible = worldObjects.filter(o => o.type === 'PLATFORM' && !o.isBoundary && !o.isCharlie && !o.isBreakable);
            if (eligible.length > 0) {
                let count = Math.min(eligible.length, 1 + Math.floor(Math.random() * 2));
                for (let i = 0; i < count; i++) {
                    let idx = Math.floor(Math.random() * eligible.length);
                    eligible[idx].isBlueBounce = true;
                    eligible.splice(idx, 1);
                }
            }
        }

        positionPlayerAtEntrance(entranceDoorDir);

        if (currentRoomType === 'STANDARD') {
            spawnRoomEnemies(worldObjects);
        }
    }

    buildRoomBoundaryWalls();
    updateHealthUI();
}

function openMerchantShop() {
    merchantShopActive = true;
    gameState = 'MERCHANT_SHOP';
    const screen = document.getElementById('merchant-screen');
    const container = document.getElementById('merchant-card-selection');
    const coinCountDisplay = document.getElementById('merchant-coin-count');
    if (coinCountDisplay) coinCountDisplay.innerText = playerCoins;
    if (!screen || !container) return;

    if (!currentMerchantItems || currentMerchantItems.length === 0) {
        currentMerchantItems = generateMerchantItems();
    }

    container.innerHTML = '';

    currentMerchantItems.forEach(item => {
        const up = item.upgrade;
        const price = item.price;
        const purchased = item.purchased;
        const canAfford = playerCoins >= price && !purchased;

        const card = document.createElement('div');
        card.style.cssText = `
            background: rgba(30, 20, 10, 0.95);
            border: 2px solid ${purchased ? '#555' : (canAfford ? '#f1c40f' : '#7f8c8d')};
            border-radius: 12px;
            padding: 15px;
            width: 200px;
            text-align: center;
            box-shadow: 0 4px 15px ${purchased ? 'none' : (canAfford ? 'rgba(241, 196, 15, 0.3)' : 'rgba(0, 0, 0, 0.5)')};
            display: flex;
            flex-direction: column;
            justify-content: space-between;
            align-items: center;
            transition: transform 0.2s ease;
            opacity: ${purchased ? '0.5' : (canAfford ? '1.0' : '0.75')};
        `;
        if (canAfford && !purchased) {
            card.onmouseover = () => card.style.transform = 'scale(1.05)';
            card.onmouseout = () => card.style.transform = 'scale(1.0)';
        }

        let buttonText = `BUY FOR ${price} 🪙`;
        if (purchased) {
            buttonText = `SOLD OUT ❌`;
        } else if (!canAfford) {
            buttonText = `NEED ${price} 🪙`;
        }

        card.innerHTML = `
            <div style="font-size: 11px; color: #f1c40f; font-weight: bold; margin-bottom: 5px;">${up.rarity || 'RARE'}</div>
            <h3 style="color: #fff; margin: 0 0 10px 0; font-size: 16px;">${up.title}</h3>
            <p style="color: #2ecc71; font-size: 12px; margin: 5px 0;">${up.buff}</p>
            ${up.defect ? `<p style="color: #e74c3c; font-size: 11px; margin: 5px 0;">${up.defect}</p>` : ''}
            <button style="margin-top: 15px; background: ${purchased ? '#555' : (canAfford ? '#2ecc71' : '#7f8c8d')}; box-shadow: 0 4px ${purchased ? '#333' : (canAfford ? '#27ae60' : '#34495e')}; color: white; border: none; padding: 8px 15px; border-radius: 5px; cursor: ${canAfford && !purchased ? 'pointer' : 'not-allowed'}; font-weight: bold; width: 100%;" ${purchased ? 'disabled' : ''}>
                ${buttonText}
            </button>
        `;

        const buyBtn = card.querySelector('button');
        if (canAfford && !purchased) {
            buyBtn.onclick = () => {
                playerCoins -= price;
                item.purchased = true;
                up.run();
                player.upgrades[up.id] = (player.upgrades[up.id] || 0) + 1;
                sfx.win();
                spawnParticles(player.x + player.width/2, player.y + player.height/2, '#2ecc71', 20);
                updateHealthUI();
                openMerchantShop(); // Refresh shop display with item marked as SOLD OUT
            };
        }

        container.appendChild(card);
    });

    screen.style.display = 'flex';
    sfx.click();
}

function closeMerchantShop() {
    merchantShopActive = false;
    gameState = 'PLAYING';
    const screen = document.getElementById('merchant-screen');
    if (screen) screen.style.display = 'none';
    sfx.click();
}

window.openMerchantShop = openMerchantShop;
window.closeMerchantShop = closeMerchantShop;

// 4. LEVEL LOGIC
function initLevel() {
    channelStates = {}; 
    lavaTimer = 0;
    lavaFlash = 0;
    particles = [];
    xpOrbs = [];
    trails = [];
    explosions = [];
    enemies = [];
    enemyProjectiles = [];
    merchantSpawnedThisRun = false;
    playerCoins = 0;
    player.hasBluePlatforms = false;
    
    player.maxHealth = PLAYER_MAX_HEALTH_DEFAULT;
    player.health = player.maxHealth;
    player.invuln = 0;
    player.bullets = [];
    player.fireCooldown = 0;
    player.damage = 10 + (parseInt(localStorage.getItem('stat_damage')) || 0);
    player.multishot = 1;
    player.homing = 0;
    player.bulletSize = 6;
    player.lifesteal = 0;
    player.pierce = 0;
    player.crit = (parseInt(localStorage.getItem('stat_crit')) || 0) / 100;
    player.chargeTime = 0;
    player.hasChargeShot = false;
    player.bounces = 0;
    player.backshot = 0;
    player.bulletLife = 2.0;
    player.armor = 0;
    player.chargeSpeed = 1.0;
    player.explosive = 0;
    player.splitting = 0;
    player.berserker = 0;
    player.lastStandUsed = false;
    player.drones = [];
    player.frostRounds = 0;
    player.reactiveArmor = 0;
    player.weaponType = selectedWeapon;
    player.isSwinging = false;
    player.swingProgress = 0;
    player.swingCooldown = 0;
    player.swordAngle = 0;
    player.swordLength = 70;
    player.whirlwind = false;
    player.throwingSword = false;
    player.upgrades = {};
    playerMoveSpeed = 450 + (parseInt(localStorage.getItem('stat_speed')) || 0) * 2;
    jumpForce = -750 - (parseInt(localStorage.getItem('stat_jump')) || 0) * 5;
    PLAYER_FIRE_RATE = 0.25 * (1 - ((parseInt(localStorage.getItem('stat_firerate')) || 0) / 1000));
    
    // Boomerang default stats
    player.boomerangDamage = 20;
    player.boomerangCount = 1;
    player.boomerangSpeed = 600;
    player.boomerangRange = 400;
    player.boomerangReturnSpeed = 900;
    player.boomerangSize = 15;
    player.boomerangFrost = 0;

    // Grenade default stats
    player.grenadeDamage = 40;
    player.grenadeCount = 1;
    player.grenadeRadius = 100;
    player.grenadeBounces = 2;
    player.grenadeFrags = 0;

    // Wand default stats
    player.wandHomingPower = 1.0;
    player.wandArcaneSpeed = 500;
    
    if (player.weaponType === 'SWORD') {
        player.damage = 25;
        PLAYER_FIRE_RATE = 0.4;
    } else if (player.weaponType === 'BOOMERANG') {
        player.damage = player.boomerangDamage;
        PLAYER_FIRE_RATE = 1.0; 
    } else if (player.weaponType === 'GRENADE') {
        player.damage = player.grenadeDamage;
        PLAYER_FIRE_RATE = 1.2;
    } else if (player.weaponType === 'WAND') {
        player.damage = 15;
        PLAYER_FIRE_RATE = 0.6;
    } else if (player.weaponType === 'SPEEDSTER') {
        player.damage = 35;
        PLAYER_FIRE_RATE = 0.5;
    } else {
        player.damage = 10;
        PLAYER_FIRE_RATE = 0.25;
    }
    player.isDashing = false;
    player.dashTimer = 0;
    player.dashHitTargets = [];
    player.dashSpeed = 1000;
    player.dashExplosiveTrail = false;
    jumpForce = -750;
    PLAYER_BULLET_SPEED = 800;
    randomPlatformTimer = 3.0;
    
    currentFloor = 1;
    charlieRoomFloor2 = Math.random() < 0.5 ? 13 : 14;
    rushIndex = 0;
    boss = null;

    loadRoom(1, null);
}

function updateHealthUI() {
    const healthFill = document.getElementById('player-health-bar-fill');
    const healthText = document.getElementById('player-health-text');
    const soulsContainer = document.getElementById('player-souls-container');
    const soulsCount = document.getElementById('player-souls-count');

    if (healthFill && healthText) {
        const hPct = Math.max(0, Math.min(100, (player.health / player.maxHealth) * 100));
        healthFill.style.width = hPct + '%';
        healthText.innerText = `HP ${Math.ceil(player.health)} / ${player.maxHealth}`;

        if (hPct < 25) {
            healthFill.style.background = 'linear-gradient(90deg, #ff4757, #ff6b81)';
            healthFill.style.boxShadow = '0 0 10px #ff4757';
        } else if (hPct < 50) {
            healthFill.style.background = 'linear-gradient(90deg, #e67e22, #f1c40f)';
            healthFill.style.boxShadow = '0 0 10px #e67e22';
        } else {
            healthFill.style.background = 'linear-gradient(90deg, #00d2ff, #2ecc71)';
            healthFill.style.boxShadow = '0 0 10px #00d2ff';
        }
    }

    if (soulsContainer && soulsCount) {
        if (player.weaponType === 'NECROMANCER' || (player.souls !== undefined && player.souls > 0)) {
            soulsContainer.style.display = 'flex';
            soulsCount.innerText = `${player.souls || 0} / ${player.maxSouls || 5}`;
        } else {
            soulsContainer.style.display = 'none';
        }
    }
    
    const bossBar = document.getElementById('boss-health-bar');
    const bossNameDisplay = document.getElementById('boss-name');
    const rushCounter = document.getElementById('rush-counter');
    
    if (bossBar && boss) {
        if (bossBar.parentElement) bossBar.parentElement.style.display = 'block';
        const percent = (boss.health / boss.maxHealth) * 100;
        bossBar.style.width = Math.max(0, percent) + '%';
        bossBar.style.background = boss.color;
        if (bossNameDisplay) {
            let trStr = "";
            if (boss.traits && boss.traits.length > 0) trStr = ` [${boss.traits.join(", ")}]`;
            bossNameDisplay.innerText = boss.name + trStr;
            bossNameDisplay.style.color = boss.color;
        }
    } else if (bossBar) {
        if (bossBar.parentElement) bossBar.parentElement.style.display = 'none';
    }
    
    if (rushCounter) {
        const totalRooms = getMaxRoomsForFloor(currentFloor);
        if (currentRoomType === 'STARTER') {
            rushCounter.innerText = `FLOOR ${currentFloor} - STARTER ROOM (SAFE ZONE)`;
        } else if (currentRoomType === 'MERCHANT') {
            rushCounter.innerText = `FLOOR ${currentFloor} - ROOM ${currentRoomIndex} - CHARLIE'S SHOP 🐔`;
        } else if (currentRoomType === 'BOSS') {
            rushCounter.innerText = `FLOOR ${currentFloor} - ROOM ${totalRooms} - BOSS LAIR 🏆`;
        } else {
            const themeLabel = currentFloor === 2 ? "PRISON CELL" : "ROOM";
            rushCounter.innerText = `FLOOR ${currentFloor} - ${themeLabel} ${currentRoomIndex} OF ${totalRooms}`;
        }
        rushCounter.style.color = '#f1c40f';
        rushCounter.style.opacity = 0.9;
    }

    const traitsDisplay = document.getElementById('boss-traits-display');
    const traitIcons = document.getElementById('boss-trait-icons');
    
    if (traitsDisplay && boss && boss.health > 0) {
        if (boss.traits && boss.traits.length > 0) {
            traitsDisplay.innerHTML = "BOSS TRAITS:<br>" + boss.traits.map(t => `<span style="color: white; font-weight: bold;">${t}</span>`).join('<br>');
        } else {
            traitsDisplay.innerHTML = '';
        }
    } else if (traitsDisplay) {
        traitsDisplay.innerHTML = '';
    }

    if (traitIcons) {
        traitIcons.innerHTML = '';
        if (boss && boss.traits && boss.health > 0) {
            boss.traits.forEach(t => {
                const icon = document.createElement('div');
                icon.style.width = '14px';
                icon.style.height = '14px';
                icon.style.borderRadius = '3px';
                icon.style.fontSize = '10px';
                icon.style.display = 'flex';
                icon.style.alignItems = 'center';
                icon.style.justifyContent = 'center';
                icon.style.background = 'rgba(255,255,255,0.15)';
                icon.style.color = 'white';
                icon.style.border = '1px solid rgba(255,255,255,0.1)';
                icon.title = t;
                
                let symbol = t[0]; 
                if (t === 'DEPRESSED') symbol = '😢';
                else if (t === 'TRIUMVIRATE') symbol = '👁️';
                else if (t === 'RAGE') symbol = '💢';
                else if (t === 'HOMING') symbol = '🎯';
                else if (t === 'BOOMERANG') symbol = '🪃';
                else if (t === 'STONE') symbol = '🪨';
                else if (t === 'SHARP') symbol = '⚔️';
                else if (t === 'HEAL') symbol = '➕';
                else if (t === 'CHILL') symbol = '❄️';
                else if (t === 'BOUNCY') symbol = '🏀';
                else if (t === 'GHOST') symbol = '👻';
                else if (t === 'REACTIVE') symbol = '⚡';
                else if (t === 'ORBITAL') symbol = '🪐';
                else if (t === 'TELEPORT') symbol = '🌀';
                else if (t === 'TITAN') symbol = '🐘';
                else if (t === 'STATIC') symbol = '🌩️';
                
                icon.innerText = symbol;
                traitIcons.appendChild(icon);
            });
        }
    }
    
    // Coin Counter UI update
    const coinCounter = document.getElementById('coin-counter');
    if (coinCounter) {
        coinCounter.innerText = playerCoins;
    }
}

function playerTakeDamage(source = 'default') {
    if (player.invuln > 0 || player.health <= 0 || gameState !== 'PLAYING' || player.isDashing) return;

    if (player.lastStandUsed === false && player.health === 1) {
        player.invuln = 4.0;
        player.lastStandUsed = true;
        setShake(20, 0.5);
        sfx.portal();
        return;
    }
    
    // Check traits from the global boss
    let dmgAmount = 1;
    if (boss && boss.traits) {
        if (boss.traits.includes('STONE')) dmgAmount = Math.floor(Math.random() * 2) + 2; // 2 or 3 damage
        if (boss.traits.includes('SHARP')) {
            player.bleedTimer = 6; // Take 2 further damage over 6 seconds
        }
        if (boss.traits.includes('HEAL')) {
            boss.health = Math.min(boss.maxHealth, boss.health + boss.maxHealth * 0.25);
            spawnParticles(boss.x + boss.width/2, boss.y + boss.height/2, '#2ecc71', 15);
        }
    }

    if (player.armor && Math.random() < player.armor) {
        spawnParticles(player.x + player.width/2, player.y + player.height/2, '#00d2ff', 5);
        player.invuln = 0.3; // Short invuln for "glance"
        return;
    }

    player.health -= dmgAmount;
    player.hitThisBoss = true; 
    if (player.health < 0) player.health = 0;
    player.invuln = INVULN_DURATION;
    setShake(15, 0.3);
    sfx.land(); 
    spawnParticles(player.x + player.width/2, player.y + player.height/2, '#fff', 15);
    updateHealthUI();
    
    if (player.health <= 0) {
        setTimeout(() => resetRun(false), 800);
    }

    if (player.reactiveArmor) {
        for (let i = 0; i < 12; i++) {
            const ang = (i / 12) * Math.PI * 2;
            player.bullets.push({
                x: player.x + player.width/2,
                y: player.y + player.height/2,
                vx: Math.cos(ang) * 600,
                vy: Math.sin(ang) * 600,
                radius: 6,
                life: 1.5,
                damageScale: 0.8
            });
        }
    }
}

// --- UPGRADE SYSTEM ---
const UPGRADES = [
    { id: 'DAMAGE', title: 'Kinetic Amp', rarity: 'COMMON', buff: 'Core damage +5', defect: 'Max HP -1', run: () => { player.damage += 5; player.maxHealth = Math.max(1, player.maxHealth - 1); player.health = Math.min(player.health, player.maxHealth); updateHealthUI(); } },
    { id: 'FIRE_RATE', title: 'Overclock', rarity: 'RARE', buff: 'Firing rate +25%', defect: 'Movement speed -10%', run: () => { PLAYER_FIRE_RATE *= 0.75; playerMoveSpeed *= 0.9; } },
    { id: 'MULTISHOT', title: 'Split Core', rarity: 'EPIC', weapon: 'GUN', buff: '+1 Bullet', defect: 'Damage -3', run: () => { player.multishot++; player.damage = Math.max(1, player.damage - 3); } },
    { id: 'HEALTH', title: 'Repair Nano', rarity: 'COMMON', buff: '+2 Max HP, heal 5', defect: 'Move speed -5%', run: () => { player.maxHealth += 2; player.health = Math.min(player.maxHealth, player.health + 5); playerMoveSpeed *= 0.95; updateHealthUI(); } },
    { id: 'SPEED', title: 'Photon Accel', rarity: 'COMMON', weapon: 'GUN', buff: 'Bullet speed +25%', defect: 'Bullet size -20%', run: () => { PLAYER_BULLET_SPEED *= 1.25; player.bulletSize *= 0.8; } },
    { id: 'HOMING', title: 'Seeker Core', rarity: 'RARE', weapon: 'GUN', buff: 'Homing +0.15', defect: 'Damage -2', run: () => { player.homing = (player.homing || 0) + 0.15; player.damage = Math.max(1, player.damage - 2); } },
    { id: 'SIZE', title: 'Mass Pulse', rarity: 'COMMON', buff: 'Attack size +50%', defect: 'Bullet speed -15%', run: () => { player.bulletSize = (player.bulletSize || 6) * 1.5; PLAYER_BULLET_SPEED *= 0.85; } },
    { id: 'LIFESTEAL', title: 'Siphon Soul', rarity: 'EPIC', buff: '3% Heal chance', defect: 'Max HP -2', run: () => { player.lifesteal = (player.lifesteal || 0) + 0.03; player.maxHealth = Math.max(1, player.maxHealth - 2); player.health = Math.min(player.health, player.maxHealth); updateHealthUI(); } },
    { id: 'PIERCE', title: 'Void Shell', rarity: 'RARE', weapon: 'GUN', buff: 'Pierce +1', defect: 'Fire rate -10%', run: () => { player.pierce = (player.pierce || 0) + 1; PLAYER_FIRE_RATE *= 1.1; } },
    { id: 'CRIT', title: 'Logic Fault', rarity: 'EPIC', buff: '+10% Crit chance', defect: 'Base damage -1', run: () => { player.crit = (player.crit || 0) + 0.1; player.damage = Math.max(1, player.damage - 1); } },
    { id: 'CHARGE_SHOT', title: 'Fusion Pulse', rarity: 'EPIC', weapon: 'GUN', buff: 'Enable Charge Shot', defect: 'Standard damage -2', run: () => { player.hasChargeShot = true; player.damage = Math.max(1, player.damage - 2); } },
    { id: 'BIGGER_SIZE', title: 'Titan Core', rarity: 'RARE', weapon: 'GUN', buff: 'Bullet size +100%', defect: 'Move speed -10%', run: () => { player.bulletSize = (player.bulletSize || 6) * 2; playerMoveSpeed *= 0.9; } },
    { id: 'MOVE_SPEED', title: 'Turbo Thruster', rarity: 'COMMON', buff: 'Move speed +30%', defect: 'Jump force -15%', run: () => { playerMoveSpeed *= 1.3; jumpForce *= 0.85; } },
    { id: 'RICOCHET', title: 'Ricochet', rarity: 'RARE', weapon: 'GUN', buff: 'Bounce +1', defect: 'Bullet speed -20%', run: () => { player.bounces++; PLAYER_BULLET_SPEED *= 0.8; } },
    { id: 'REAR_GUARD', title: 'Rear Guard', rarity: 'RARE', weapon: 'GUN', buff: 'Backshot +1', defect: 'Fire rate -5%', run: () => { player.backshot++; PLAYER_FIRE_RATE *= 1.05; } },
    { id: 'JUMP_JET', title: 'Jump Jet', rarity: 'COMMON', buff: 'Jump Force +25%', defect: 'Max HP -1', run: () => { jumpForce *= 1.25; player.maxHealth = Math.max(1, player.maxHealth - 1); player.health = Math.min(player.health, player.maxHealth); updateHealthUI(); } },
    { id: 'ARMOR', title: 'Ceramic Plate', rarity: 'RARE', buff: '20% Armor', defect: 'Move speed -10%', run: () => { player.armor = (player.armor || 0) + 0.2; playerMoveSpeed *= 0.9; } },
    { id: 'GLASS_CANNON', title: 'Glass Cannon', rarity: 'EPIC', buff: 'Damage +20', defect: 'Max HP -5', run: () => { player.damage += 20; player.maxHealth = Math.max(1, player.maxHealth - 5); player.health = Math.min(player.health, player.maxHealth); updateHealthUI(); } },
    { id: 'LONG_BARREL', title: 'Long Barrel', rarity: 'COMMON', weapon: 'GUN', buff: 'Range +50%', defect: 'Move speed -5%', run: () => { player.bulletLife *= 1.5; playerMoveSpeed *= 0.95; } },
    { id: 'STEADY_AIM', title: 'Steady Aim', rarity: 'RARE', weapon: 'GUN', buff: 'Rate & Spd +20%', defect: 'Bullet size -30%', run: () => { PLAYER_FIRE_RATE *= 0.8; PLAYER_BULLET_SPEED *= 1.2; player.bulletSize *= 0.7; } },
    { id: 'QUICK_RELOAD', title: 'Quick Fire', rarity: 'COMMON', weapon: 'GUN', buff: 'Rate +15%', defect: 'Damage -1', run: () => { PLAYER_FIRE_RATE *= 0.85; player.damage = Math.max(1, player.damage - 1); } },
    { id: 'SOLAR_PANEL', title: 'Solar Core', rarity: 'RARE', weapon: 'GUN', buff: 'Charge Speed 1.5x', defect: 'Max HP -1', run: () => { player.chargeSpeed *= 1.5; player.maxHealth = Math.max(1, player.maxHealth - 1); player.health = Math.min(player.health, player.maxHealth); updateHealthUI(); } },
    { id: 'HULL_HARDER', title: 'Hardened Hull', rarity: 'RARE', buff: 'Max HP +4', defect: 'Move speed -20%', run: () => { player.maxHealth += 4; player.health += 4; playerMoveSpeed *= 0.8; updateHealthUI(); } },
    { id: 'EXPLOSIVE', title: 'Nitro Core', rarity: 'EPIC', weapon: 'GUN', buff: 'Explosions', defect: 'Fire rate -20%', run: () => { player.explosive = (player.explosive || 0) + 1; PLAYER_FIRE_RATE *= 1.25; } },
    { id: 'SPLIT_SHOT', title: 'Fission Shell', rarity: 'EPIC', weapon: 'GUN', buff: 'Splitting Bullets', defect: 'Bullet speed -30%', run: () => { player.splitting = (player.splitting || 0) + 1; PLAYER_BULLET_SPEED *= 0.7; } },
    { id: 'BERSERKER', title: 'Berserker Engine', rarity: 'RARE', buff: 'Rate up as HP drops', defect: 'Max HP -2', run: () => { player.berserker = 1; player.maxHealth = Math.max(1, player.maxHealth - 2); player.health = Math.min(player.health, player.maxHealth); updateHealthUI(); } },
    { id: 'DRONE_PILOT', title: 'Drone Mk1', rarity: 'EPIC', buff: 'Tactical Drone', defect: 'Damage -5', run: () => { player.drones.push({ angle: Math.random() * Math.PI * 2, fireCooldown: 0, x: player.x, y: player.y, mk2: player.dronesMk2 }); player.damage = Math.max(1, player.damage - 5); } },
    { id: 'FROST_ROUNDS', title: 'Cryo Core', rarity: 'RARE', weapon: 'GUN', buff: 'Freeze Bullets', defect: 'Fire rate -10%', run: () => { player.frostRounds += 0.5; PLAYER_FIRE_RATE *= 1.1; } },
    { id: 'DRONE_PILOT_MK2', title: 'Drone Mk2', rarity: 'LEGENDARY', buff: 'Detached Drones', defect: 'Max HP -3', run: () => { player.drones.forEach(d => { d.mk2 = true; }); player.dronesMk2 = true; player.maxHealth = Math.max(1, player.maxHealth - 3); player.health = Math.min(player.health, player.maxHealth); updateHealthUI(); } },
    { id: 'REACTIVE_ARMOR', title: 'Reactive Core', rarity: 'RARE', buff: 'Revenge Nova', defect: 'Move speed -5%', run: () => { player.reactiveArmor++; playerMoveSpeed *= 0.95; } },
    { id: 'LAST_STAND', title: 'Final Protocol', rarity: 'LEGENDARY', buff: 'Invuln on Death', defect: 'Max HP -4', run: () => { player.lastStandUsed = false; player.maxHealth = Math.max(1, player.maxHealth - 4); player.health = Math.min(player.health, player.maxHealth); updateHealthUI(); } },
    { id: 'TITAN_PLATE', title: 'Titan Plate', rarity: 'RARE', buff: 'Max HP +5', defect: 'Move speed -25%', run: () => { player.maxHealth += 5; player.health += 5; playerMoveSpeed *= 0.75; updateHealthUI(); } },
    { id: 'BLUE_PLATFORMS', title: 'Blue Energy Ledges', rarity: 'RARE', buff: 'High-Bounce Blue Ledges appear in rooms', defect: 'None', run: () => { player.hasBluePlatforms = true; } },
    { id: 'SHARP_SHOOTER', title: 'Sharp Shooter', rarity: 'RARE', weapon: 'GUN', buff: 'Dist DMG +50%', defect: 'Bullet size -40%', run: () => { player.sharpShooter = true; player.bulletSize *= 0.6; } },
    { id: 'SNIPER_ROUND', title: 'Sniper Core', rarity: 'EPIC', weapon: 'GUN', buff: '+Pierce & Spd', defect: 'Fire rate -30%', run: () => { player.pierce = (player.pierce || 0) + 1; PLAYER_BULLET_SPEED *= 1.5; player.damage += 10; PLAYER_FIRE_RATE *= 1.3; } },
    { id: 'SCATTERGUN', title: 'Scatter Core', rarity: 'EPIC', weapon: 'GUN', buff: '+3 Bullets', defect: 'Damage -60%', run: () => { player.multishot += 3; player.damage = Math.max(1, player.damage * 0.4); } },
    { id: 'WHIRLWIND', title: 'Whirlwind', rarity: 'LEGENDARY', weapon: 'SWORD', buff: '360 Hit', defect: 'Jump force -20%', run: () => { player.whirlwind = true; jumpForce *= 0.8; } },
    { id: 'THROWING_SWORD', title: 'Spectral Blade', rarity: 'LEGENDARY', weapon: 'SWORD', buff: 'Ranged Swords', defect: 'Sword damage -5', run: () => { player.throwingSword = true; player.damage = Math.max(1, player.damage - 5); } },
    { id: 'VAMPIRIC_STRIKE', title: 'Vampiric Edge', rarity: 'EPIC', weapon: 'SWORD', buff: 'Huge Lifesteal', defect: 'Max HP -4', run: () => { player.lifesteal = (player.lifesteal || 0) + 0.1; player.maxHealth = Math.max(1, player.maxHealth - 4); player.health = Math.min(player.health, player.maxHealth); updateHealthUI(); } },
    { id: 'XP_BOOST', title: 'Core Extractor', rarity: 'LEGENDARY', buff: 'XP Multi +25%', defect: 'Max HP -1', run: () => { player.xpMultiplier = (player.xpMultiplier || 1.0) + 0.25; player.maxHealth = Math.max(1, player.maxHealth - 1); player.health = Math.min(player.health, player.maxHealth); updateHealthUI(); } }
];

const BOOMERANG_UPGRADES = [
    { id: 'BOOMERANG_EXTRA', title: 'Twin Orbit', rarity: 'EPIC', weapon: 'BOOMERANG', buff: '+1 Boomerang', defect: 'Damage -3', run: () => { player.boomerangCount++; player.boomerangDamage = Math.max(1, player.boomerangDamage - 3); } },
    { id: 'BOOMERANG_DMG', title: 'Sharp Edge', rarity: 'COMMON', weapon: 'BOOMERANG', buff: 'DMG +10', defect: 'Speed -15%', run: () => { player.boomerangDamage += 10; player.boomerangSpeed *= 0.85; } },
    { id: 'BOOMERANG_RANGE', title: 'Far Reach', rarity: 'COMMON', weapon: 'BOOMERANG', buff: 'Range +40%', defect: 'Return Speed -20%', run: () => { player.boomerangRange *= 1.4; player.boomerangReturnSpeed *= 0.8; } },
    { id: 'BOOMERANG_FROST', title: 'Glacial Blade', rarity: 'RARE', weapon: 'BOOMERANG', buff: 'Freeze Hits', defect: 'Damage -5', run: () => { player.boomerangFrost += 0.3; player.boomerangDamage = Math.max(1, player.boomerangDamage - 5); } },
    { id: 'BOOMERANG_SPEED', title: 'Quick Return', rarity: 'RARE', weapon: 'BOOMERANG', buff: 'Speed +30%', defect: 'Size -20%', run: () => { player.boomerangSpeed *= 1.3; player.boomerangReturnSpeed *= 1.3; player.boomerangSize *= 0.8; } }
];

const GRENADE_UPGRADES = [
    { id: 'GRENADE_COUNT', title: 'Cluster Pack', rarity: 'EPIC', weapon: 'GRENADE', buff: '+1 Grenade', defect: 'Radius -20%', run: () => { player.grenadeCount++; player.grenadeRadius *= 0.8; } },
    { id: 'GRENADE_RADIUS', title: 'Blast Shield', rarity: 'RARE', weapon: 'GRENADE', buff: 'Radius +50%', defect: 'Damage -10', run: () => { player.grenadeRadius *= 1.5; player.grenadeDamage = Math.max(1, player.grenadeDamage - 10); } },
    { id: 'GRENADE_DMG', title: 'Heavy Payload', rarity: 'COMMON', weapon: 'GRENADE', buff: 'DMG +20', defect: 'Bounces -1', run: () => { player.grenadeDamage += 20; player.grenadeBounces = Math.max(0, player.grenadeBounces - 1); } },
    { id: 'GRENADE_FRAG', title: 'Shrapnel', rarity: 'EPIC', weapon: 'GRENADE', buff: 'Release Fragments', defect: 'Radius -30%', run: () => { player.grenadeFrags += 4; player.grenadeRadius *= 0.7; } },
    { id: 'GRENADE_BOUNCE', title: 'Rubber Shell', rarity: 'COMMON', weapon: 'GRENADE', buff: 'Extra Bounce', defect: 'Damage -5', run: () => { player.grenadeBounces++; player.grenadeDamage = Math.max(1, player.grenadeDamage - 5); } }
];

const WAND_UPGRADES = [
    { id: 'WAND_AUTO', title: 'Sentient Will', rarity: 'LEGENDARY', weapon: 'WAND', buff: 'Faster Homing', defect: 'Damage -5', run: () => { player.wandHomingPower = (player.wandHomingPower || 1) * 2; player.damage = Math.max(1, player.damage - 5); } },
    { id: 'WAND_ORBIT', title: 'Arcane Orbit', rarity: 'EPIC', weapon: 'WAND', buff: '+1 Orb', defect: 'Size -20%', run: () => { player.multishot++; player.bulletSize *= 0.8; } },
    { id: 'WAND_LURK', title: 'Ghost Flame', rarity: 'RARE', weapon: 'WAND', buff: 'Duration +100%', defect: 'Fire rate -15%', run: () => { player.bulletLife *= 2; PLAYER_FIRE_RATE *= 1.15; } },
    { id: 'WAND_SPLAT', title: 'Mana Burst', rarity: 'RARE', weapon: 'WAND', buff: 'Size +50%', defect: 'Move speed -5%', run: () => { player.bulletSize *= 1.5; playerMoveSpeed *= 0.95; } }
];

const SPEEDSTER_UPGRADES = [
    { id: 'SPEEDSTER_IMPACT', title: 'Sonic Impact', rarity: 'RARE', weapon: 'SPEEDSTER', buff: 'Dash DMG +20', defect: 'Max HP -1', run: () => { player.damage += 20; player.maxHealth = Math.max(1, player.maxHealth - 1); player.health = Math.min(player.health, player.maxHealth); updateHealthUI(); } },
    { id: 'SPEEDSTER_OVERDRIVE', title: 'Hyper Thrust', rarity: 'EPIC', weapon: 'SPEEDSTER', buff: 'Dash Speed +40%', defect: 'Cooldown +0.1s', run: () => { player.dashSpeed = (player.dashSpeed || 1000) * 1.4; PLAYER_FIRE_RATE += 0.1; } },
    { id: 'SPEEDSTER_PHANTOM', title: 'Phantom Trail', rarity: 'LEGENDARY', weapon: 'SPEEDSTER', buff: 'Dash leaves explosions', defect: 'Max HP -2', run: () => { player.dashExplosiveTrail = true; player.maxHealth = Math.max(1, player.maxHealth - 2); player.health = Math.min(player.health, player.maxHealth); updateHealthUI(); } }
];

const ALL_UPGRADES = [...UPGRADES, ...BOOMERANG_UPGRADES, ...GRENADE_UPGRADES, ...WAND_UPGRADES, ...SPEEDSTER_UPGRADES];

function checkLevelUp() {
    let reqXP = Math.floor(3.0 * Math.pow(currentLevel, 2));
    if (currentXP >= reqXP && gameState === 'PLAYING') {
        currentLevel++;
        player.damage += 3;
        player.maxHealth += 1;
        player.health = Math.min(player.health + 2, player.maxHealth);
        PLAYER_FIRE_RATE *= 0.95;
        updateHealthUI();
        if (sfx && sfx.portal) sfx.portal();
    }
}

function showUpgradeScreen() {
    // Card system removed
    gameState = 'PLAYING';
    const screen = document.getElementById('upgrade-screen');
    if (screen) screen.style.display = 'none';
}

// --- INDEX MENU ---
window.showIndex = function() {
    return;
};

// --- SANDBOX MODE ---
window.showSandbox = function() {
    document.getElementById('title-screen').style.display = 'none';
    const screen = document.getElementById('sandbox-screen');
    screen.style.display = 'flex';
    
    // Populate Upgrades
    const upList = document.getElementById('sandbox-upgrades-list');
    upList.innerHTML = '';
    ALL_UPGRADES.forEach(up => {
        const lbl = document.createElement('label');
        lbl.style.display = 'flex';
        lbl.style.alignItems = 'center';
        lbl.style.gap = '10px';
        lbl.style.fontSize = '12px';
        lbl.title = up.buff + " | " + up.defect; // Add tooltip for hover
        lbl.innerHTML = `<input type="number" min="0" max="100" value="0" class="sandbox-up-input" data-id="${up.id}" style="width: 45px; background: #333; color: white; border: 1px solid #555; border-radius: 4px; padding: 2px;"> <span>${up.title}</span>`;
        upList.appendChild(lbl);
    });

    // Populate Attacks
    const atkList = document.getElementById('sandbox-attacks-list');
    atkList.innerHTML = '';
    const attackDescs = {
        'BURST': 'Fires a fast shotgun blast of bullets',
        'TRIPLE_SHOT': 'Fires 3 continuous targeted shots',
        'WAVE': 'Fires an expanding wave of bullets',
        'SINE': 'Shoots waving, oscillating streams',
        'BOUNCE': 'Fires large bouncing energy orbs',
        'WALL_STRIKE': 'Summons a barrier that closes in',
        'CHARGE': 'Boss dashes rapidly at the player',
        'BEAM_PREP': 'Charges and fires a massive continuous death ray',
        'MINES': 'Scatters explosive proximity mines',
        'SPIRAL': 'Spins and unleashes a bullet hell spiral',
        'SLAM_PREP': 'Leaps into the air and slams down heavily',
        'SUMMON': 'Spawns small minion enemies',
        'LAVA_PREP': 'Floods the lower arena with burning lava',
        'PHASE_SHIFT': 'Teleports rapidly and turns translucent',
        'ORBITAL_STRIKE': 'Calls down explosive pillars of light',
        'GRAVITY_WELL': 'Generates a pull that sucks the player in',
        'RING_SHOCK': 'Flashes rings that pulse outwards',
        'CROSS_BEAM': 'Creates intercepting laser grid lines',
        'STALACTITE': 'Drops debris from the ceiling',
        'SUMMON_MINION': 'Calls a specialized minion to assist',
        'METEOR_SHOWER': 'Calls down a rain of diagonal meteor strikes',
        'LASER_GRID': 'Flashes horizontal and vertical instant death beams'
    };
    
    Object.keys(attackDescs).forEach(a => {
        const lbl = document.createElement('label');
        lbl.style.display = 'flex';
        lbl.style.alignItems = 'center';
        lbl.style.gap = '5px';
        lbl.title = attackDescs[a]; // Add tooltip for hover
        lbl.innerHTML = `<input type="checkbox" value="${a}" class="sandbox-atk-cb" checked> <span>${a}</span>`;
        atkList.appendChild(lbl);
    });
};

window.startSandboxRun = function() {
    const atkCbs = document.querySelectorAll('.sandbox-atk-cb:checked');
    if (atkCbs.length === 0) {
        alert("Please select at least 1 boss attack.");
        return;
    }
    sandboxAttacks = Array.from(atkCbs).map(cb => cb.value);
    
    document.getElementById('sandbox-screen').style.display = 'none';
    document.getElementById('win-screen').style.display = 'none';
    document.getElementById('title-screen').style.display = 'none';
    document.getElementById('ui').style.display = 'block';
    
    isInfiniteMode = false;
    isSandboxMode = true;
    defeatedBossesCount = 0;
    gameState = 'PLAYING';
    startTime = Date.now();
    timerRunning = false;
    timerFinished = false;
    
    initLevel();

    // Apply selected upgrades
    const upInputs = document.querySelectorAll('.sandbox-up-input');
    upInputs.forEach(input => {
        const count = parseInt(input.value) || 0;
        if (count > 0) {
            const up = UPGRADES.find(u => u.id === input.dataset.id);
            if (up) {
                for (let i = 0; i < count; i++) {
                    up.run();
                    player.upgrades[up.id] = (player.upgrades[up.id] || 0) + 1;
                }
            }
        }
    });
};

function spawnNextBoss() {
    if (isInfiniteMode) {
        defeatedBossesCount++;
        document.getElementById('infinite-counter').innerText = `DEFEATED: ${defeatedBossesCount}`;
        if (defeatedBossesCount % 100 === 0) {
            boss = createCheeseLord(Math.pow(1.25, defeatedBossesCount), Math.pow(1.10, defeatedBossesCount));
        } else {
            boss = createInfiniteBoss();
        }
        player.bullets = [];
        updateHealthUI();
        setShake(20, 0.5);
        sfx.portal();
        respawn();
        return;
    }
    rushIndex++;
    if (rushIndex < BOSS_DATA.length) {
        boss = createBoss(rushIndex);
        player.bullets = [];
        updateHealthUI();
        setShake(20, 0.5);
        sfx.portal();
        respawn(); // Reset player to safe spawn point
    } else {
        nextLevel();
    }
}

function bossTakeDamage(target, amount = player.damage) {
    if (!target || target.state === 'DYING' || target.health <= 0) return;
    amount *= 0.85; // Balanced player damage scaling
    
    if (amount >= 100) unlockAchievement('LUCKY_CRIT');

    target.health -= amount;
    target.hitResonance = BOSS_HIT_RESONANCE;
    setShake(5, 0.1);
    spawnParticles(target.x + target.width/2, target.y + target.height/2, target.color, 10);
    
    // Spawn small XP orb from hit
    if (Math.random() < 0.2) { // Reduced drop rate for harder progression (from 0.3)
        xpOrbs.push({
            x: target.x + target.width / 2,
            y: target.y + target.height / 2,
            vx: (Math.random() - 0.5) * 400,
            vy: -Math.random() * 300 - 100,
            value: 0.05, // Drastically reduced XP per hit for hard mode
            homingDelay: 0.5
        });
    }

    updateHealthUI();

    if (player.frostRounds) {
        target.slowTimer = Math.min(2.0, (target.slowTimer || 0) + 0.2);
    }

    if (target.traits && target.traits.includes('REACTIVE') && Math.random() < 0.25) {
        const pdx = (player.x + player.width/2) - (target.x + target.width/2);
        const pdy = (player.y + player.height/2) - (target.y + target.height/2);
        const pdist = Math.sqrt(pdx*pdx + pdy*pdy);
        if (pdist > 0) {
            target.projectiles = target.projectiles || [];
            target.projectiles.push({
                x: target.x + target.width/2, y: target.y + target.height/2,
                vx: (pdx/pdist) * 450, vy: (pdy/pdist) * 450,
                radius: 10, life: 3, type: 'NORMAL'
            });
        }
    }
    
    const phases = target.phases;
    const healthRatio = target.health / target.maxHealth;
    if (phases) {
        for (let i = 0; i < phases.length; i++) {
            if (healthRatio <= phases[i].threshold) {
                target.phase = i;
            }
        }
    }
    
    if (target.health <= 0) {
        target.state = 'DYING';
        target.attackTimer = 2.5;
        sfx.win();

        unlockAchievement('FIRST_BOSS');
        if (!player.hitThisBoss) unlockAchievement('NO_HIT_BOSS');
        if (player.weaponType === 'WAND') unlockAchievement('WAND_MASTER');
        
        // Final burst of XP Orbs
        for(let i=0; i<15; i++) {
            xpOrbs.push({
                x: target.x + target.width / 2,
                y: target.y + target.height / 2,
                vx: (Math.random() - 0.5) * 600,
                vy: -Math.random() * 500 - 200,
                value: 0.2, 
                homingDelay: 1.0 + Math.random() * 1.5 
            });
        }
        // Release buffered XP
        currentXP += bufferedXP;
        bufferedXP = 0;
        checkLevelUp();
    }
}

function respawn() {
    player.x = spawnPoint.x;
    player.y = spawnPoint.y;
    player.velX = 0;
    player.velY = 0;
    player.jumping = false;
    player.invuln = INVULN_DURATION;
}

function nextLevel() {
    sfx.win();
    timerRunning = false;
    timerFinished = true;
    gameState = 'WIN';
    document.getElementById('ui').style.display = 'none';
    document.getElementById('win-screen').style.display = 'flex';
    const replayBtn = document.getElementById('win-replay-btn');
    if (isSandboxMode) {
        document.getElementById('final-time-text').innerText = `Sandbox Clear: ${formatTime(elapsedTime)}`;
        if (replayBtn) replayBtn.style.display = 'inline-block';
    } else {
        document.getElementById('final-time-text').innerText = `Time: ${formatTime(elapsedTime)}`;
        if (replayBtn) replayBtn.style.display = 'none';
    }
}

// 5. INPUT LISTENERS
window.addEventListener('mousemove', (e) => {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    mouseX = (e.clientX - rect.left) * scaleX;
    mouseY = (e.clientY - rect.top) * scaleY;
});

window.addEventListener('mousedown', (e) => {
    isMouseDown = true;
});

window.addEventListener('mouseup', (e) => {
    isMouseDown = false;
});

function shoot(bonusCharge = 0) {
    if (player.health <= 0) return;

    if (player.weaponType === 'NECROMANCER') {
        let dx = mouseX - (player.x + player.width/2);
        let dy = mouseY - (player.y + player.height/2);
        if (Math.abs(dx) < 2 && Math.abs(dy) < 2) {
            dx = (player.velX >= 0) ? 1 : -1;
            dy = 0;
        }

        if (bonusCharge >= 0.3 && player.souls > 0) {
            const count = player.souls;
            player.souls = 0;
            updateHealthUI();
            if (!player.skeletons) player.skeletons = [];
            for (let i = 0; i < count; i++) {
                player.skeletons.push({
                    x: player.x + (i - (count - 1) / 2) * 20,
                    y: player.y - 10,
                    vx: (Math.random() - 0.5) * 120,
                    vy: -150 - Math.random() * 100,
                    width: 24,
                    height: 32,
                    health: 40,
                    life: 20.0,
                    attackTimer: 0
                });
                spawnParticles(player.x + player.width / 2, player.y, '#a29bfe', 12);
            }
            sfx.portal();
            setShake(10, 0.2);
        }

        const angle = Math.atan2(dy, dx);
        const speed = PLAYER_BULLET_SPEED;
        const count = player.multishot || 1;
        for (let i = 0; i < count; i++) {
            const spreadAngle = angle + (i - (count - 1) / 2) * 0.2;
            player.bullets.push({
                x: player.x + player.width / 2,
                y: player.y + player.height / 2,
                vx: Math.cos(spreadAngle) * speed,
                vy: Math.sin(spreadAngle) * speed,
                radius: (player.bulletSize || 8) * 1.2,
                life: 2.5,
                color: '#a29bfe',
                isSoulShot: true
            });
        }
        player.fireCooldown = PLAYER_FIRE_RATE;
        sfx.shoot();
        return;
    }

    if (player.weaponType === 'VAMPIRE') {
        if (player.isSwinging) return;
        player.isSwinging = true;
        player.swingProgress = 0;
        player.swingCooldown = PLAYER_FIRE_RATE;
        player.currentSwingCharge = bonusCharge;
        player.swingHasHit = false;
        sfx.init();
        return;
    }

    if (player.weaponType === 'SPEEDSTER') {
        if (player.isDashing) return;
        let dx = mouseX - (player.x + player.width/2);
        let dy = mouseY - (player.y + player.height/2);
        let angle = Math.atan2(dy, dx);
        if (Math.hypot(dx, dy) < 5) {
            angle = player.velX >= 0 ? 0 : Math.PI;
        }
        const spd = player.dashSpeed || 1000;
        player.isDashing = true;
        player.dashTimer = 0.28;
        player.dashVx = Math.cos(angle) * spd;
        player.dashVy = Math.sin(angle) * spd;
        player.dashHitTargets = [];
        player.fireCooldown = PLAYER_FIRE_RATE || 0.5;
        sfx.portal();
        setShake(8, 0.15);
        spawnParticles(player.x + player.width/2, player.y + player.height/2, '#00ffff', 25);
        return;
    }
    
    if (player.weaponType === 'SWORD' && !player.throwingSword) {
        if (player.isSwinging) return;
        player.isSwinging = true;
        player.swingProgress = 0;
        player.swingCooldown = PLAYER_FIRE_RATE;
        player.currentSwingCharge = bonusCharge;
        player.swingHasHit = false;
        sfx.init();
        return;
    }

    let dx = mouseX - (player.x + player.width/2);
    let dy = mouseY - (player.y + player.height/2);

    if (player.weaponType === 'AEGIS') {
        player.isShielding = true;
        player.fireCooldown = 0.15;
        return;
    }

    if (player.weaponType === 'HYPNOTIST') {
        let angle = Math.atan2(dy, dx);
        if (Math.abs(dx) < 2 && Math.abs(dy) < 2) angle = (player.velX >= 0) ? 0 : Math.PI;

        if (player.possessedForm) {
            const count = 3 + (player.multishot || 0);
            for (let i = 0; i < count; i++) {
                const spreadAngle = angle + (i - (count - 1) / 2) * 0.22;
                player.bullets.push({
                    x: player.x + player.width/2,
                    y: player.y + player.height/2,
                    vx: Math.cos(spreadAngle) * 850,
                    vy: Math.sin(spreadAngle) * 850,
                    radius: 8,
                    life: 2.0,
                    color: player.possessedForm.color || '#fd79a8',
                    damageScale: 2.5
                });
            }
        } else {
            player.bullets.push({
                x: player.x + player.width/2,
                y: player.y + player.height/2,
                vx: Math.cos(angle) * 750,
                vy: Math.sin(angle) * 750,
                radius: 12,
                life: 3.0,
                isHypnoBeam: true,
                color: '#fd79a8'
            });
        }
        player.fireCooldown = PLAYER_FIRE_RATE;
        sfx.shoot();
        return;
    }

    if (player.weaponType === 'GLITCH') {
        let angle = Math.atan2(dy, dx);
        if (Math.abs(dx) < 2 && Math.abs(dy) < 2) angle = (player.velX >= 0) ? 0 : Math.PI;
        const glitchColors = ['#00ffcc', '#ff00ff', '#f1c40f', '#00ffff', '#ff4757'];
        const count = 2 + Math.floor(Math.random() * 3) + (player.multishot || 0);
        for (let i = 0; i < count; i++) {
            const spreadAngle = angle + (Math.random() - 0.5) * 0.4;
            const spd = 600 + Math.random() * 400;
            player.bullets.push({
                x: player.x + player.width/2,
                y: player.y + player.height/2,
                vx: Math.cos(spreadAngle) * spd,
                vy: Math.sin(spreadAngle) * spd,
                radius: 4 + Math.random() * 8,
                life: 1.5 + Math.random() * 1.0,
                color: glitchColors[Math.floor(Math.random() * glitchColors.length)],
                damageScale: 1.2 + Math.random() * 1.5,
                bounces: 1
            });
        }
        player.fireCooldown = PLAYER_FIRE_RATE;
        sfx.shoot();
        return;
    }

    if (player.weaponType === 'BOOMERANG') {
        const count = player.boomerangCount || 1;
        for (let i = 0; i < count; i++) {
            const angle = Math.atan2(dy, dx) + (i - (count-1)/2) * 0.2;
            player.bullets.push({
                x: player.x + player.width/2,
                y: player.y + player.height/2,
                vx: Math.cos(angle) * player.boomerangSpeed,
                vy: Math.sin(angle) * player.boomerangSpeed,
                radius: player.boomerangSize,
                life: 10,
                isBoomerang: true,
                state: 'OUT',
                returnTimer: player.boomerangRange / player.boomerangSpeed,
                damageTimer: 0,
                angle: 0
            });
        }
        player.fireCooldown = PLAYER_FIRE_RATE;
        sfx.click();
        return;
    }

    if (player.weaponType === 'GRENADE') {
        const count = player.grenadeCount || 1;
        for (let i = 0; i < count; i++) {
            const angle = Math.atan2(dy, dx) + (i - (count-1)/2) * 0.2;
            player.bullets.push({
                x: player.x + player.width/2,
                y: player.y + player.height/2,
                vx: Math.cos(angle) * 500,
                vy: Math.sin(angle) * 500 - 200, // Arc
                radius: 12,
                isGrenade: true,
                bounces: player.grenadeBounces || 1,
                timer: 1.5,
                angle: 0
            });
        }
        player.fireCooldown = PLAYER_FIRE_RATE;
        sfx.click();
        return;
    }

    if (player.weaponType === 'WAND') {
        let tier = 1;
        let tierName = "FLARE";
        let dmgMult = 1.3;
        let sizeMult = 1.3;
        let speed = 650;
        let expRadius = 70;
        let color = '#00ffff';

        if (bonusCharge >= 1.2) {
            tier = 3;
            tierName = "GIGAFLARE";
            dmgMult = 6.5;
            sizeMult = 3.2;
            speed = 450;
            expRadius = 220;
            color = '#8e44ad';
            setShake(18, 0.4);
        } else if (bonusCharge >= 0.5) {
            tier = 2;
            tierName = "MEGAFLARE";
            dmgMult = 3.0;
            sizeMult = 2.0;
            speed = 550;
            expRadius = 125;
            color = '#e74c3c';
            setShake(8, 0.2);
        }

        if (Math.abs(dx) < 2 && Math.abs(dy) < 2) {
            dx = (player.velX >= 0) ? 1 : -1;
            dy = 0;
        }

        const count = player.multishot || 1;
        for (let i = 0; i < count; i++) {
            const angle = Math.atan2(dy, dx) + (i - (count-1)/2) * 0.25;
            player.bullets.push({
                x: player.x + player.width/2,
                y: player.y + player.height/2,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                radius: (player.bulletSize || 8) * sizeMult,
                isWand: true,
                life: 6.0,
                homingPower: player.wandHomingPower || 0.8,
                color: color,
                tier: tier,
                tierName: tierName,
                damageScale: dmgMult,
                explosionRadius: expRadius,
                initialDelay: 0.15
            });
        }
        player.fireCooldown = PLAYER_FIRE_RATE;
        sfx.portal();
        return;
    }
    
    // Default shoot forward if no clear aim
    if (Math.abs(dx) < 2 && Math.abs(dy) < 2) {
        dx = (player.velX >= 0) ? 1 : -1;
        dy = 0;
    }
    
    const chargeMultiplier = 1 + (bonusCharge * 1.5); // Max charge results in 4x total roughly if chargeTime=2
    const sizeMultiplier = 1 + bonusCharge * 0.5;

    const spread = 0.2;
    const bulletCount = (player.multishot || 1);
    
    // Forward shots
    for (let i = 0; i < bulletCount; i++) {
        const offset = (i - (bulletCount - 1) / 2) * spread;
        const angle = Math.atan2(dy, dx) + offset;
        createBullet(angle, sizeMultiplier, chargeMultiplier);
    }

    // Rear shots
    if (player.backshot && player.backshot > 0) {
        for (let i = 0; i < player.backshot; i++) {
            const angle = Math.atan2(dy, dx) + Math.PI + (Math.random() - 0.5) * 0.4;
            createBullet(angle, sizeMultiplier, chargeMultiplier);
        }
    }

    function createBullet(angle, sMult, cMult) {
        player.bullets.push({
            x: player.x + player.width/2,
            y: player.y + player.height/2,
            vx: Math.cos(angle) * PLAYER_BULLET_SPEED,
            vy: Math.sin(angle) * PLAYER_BULLET_SPEED,
            radius: (player.bulletSize || 6) * sMult,
            life: (player.bulletLife || 2.0),
            pierce: player.pierce || 0,
            damageScale: cMult,
            bounces: player.bounces || 0
        });
    }

    player.fireCooldown = PLAYER_FIRE_RATE;
    sfx.click();
    setShake(2 + bonusCharge * 8, 0.05);
}

let creditSequence = "";

window.addEventListener('keydown', (e) => {
    // Hidden Credits logic
    if (gameState === 'TITLE' && e.key.length === 1) {
        creditSequence += e.key.toUpperCase();
        if (creditSequence.length > 6) creditSequence = creditSequence.substring(creditSequence.length - 6);
        if (creditSequence === 'CREDIT') {
            document.getElementById('title-screen').style.display = 'none';
            document.getElementById('credits-screen').style.display = 'flex';
            creditSequence = "";
        }
    }

    if (remappingKey) {
        controls[remappingKey] = e.code;
        const btn = document.getElementById(`key-${remappingKey}`);
        btn.innerText = e.code;
        btn.classList.remove('waiting');
        remappingKey = null;
        saveControls(); // Save after remap
        return;
    }

    keys[e.code] = true;
    if (e.key === 'Tab') {
        e.preventDefault();
        toggleInventory();
    }
    if (e.key === '\\') {
        window.location.href = 'editor.html';
    }
    if (e.key === 'Escape') {
        const indexScreen = document.getElementById('index-screen');
        const sandboxScreen = document.getElementById('sandbox-screen');
        const controlsScreen = document.getElementById('controls-screen');
        const adminPanel = document.getElementById('admin-panel');
        const inventoryScreen = document.getElementById('inventory-screen');

        if (inventoryScreen && inventoryScreen.style.display === 'flex') {
            toggleInventory();
        } else if ((indexScreen && indexScreen.style.display === 'flex') || 
            (sandboxScreen && sandboxScreen.style.display === 'flex') ||
            (controlsScreen && controlsScreen.style.display === 'flex') ||
            (adminPanel && adminPanel.style.display === 'flex')) {
            showTitle();
        } else if (gameState !== 'TITLE') {
            resetRun(true);
        }
    }
    if (e.code === controls.reset && (gameState === 'PLAYING' || gameState === 'WIN')) {
        resetRun(false);
    }
    if (e.code === controls.interact && gameState === 'PLAYING') {
        if (dialogueActive) {
            closeDialogue();
        } else if (currentInteractable) {
            if (currentInteractable.type === 'MANNEQUIN') {
                equipClass(currentInteractable);
            } else if (currentInteractable.type === 'NPC') {
                if (currentInteractable.isCharlie) {
                    openMerchantShop();
                } else {
                    openDialogue(currentInteractable.dialogue || "Hello there!");
                }
            } else if (currentInteractable.type === 'LEVER' || currentInteractable.type === 'BUTTON') {
                toggleChannel(currentInteractable.channel);
            }
        } else {
            isShootKeyDown = true;
        }
    }
});
window.addEventListener('keyup', (e) => {
    keys[e.code] = false;
    if (e.code === controls.interact) isShootKeyDown = false;
});

function handleMobileInteract() {
    if (dialogueActive) {
        closeDialogue();
    } else if (currentInteractable) {
        if (currentInteractable.type === 'MANNEQUIN') {
            equipClass(currentInteractable);
        } else if (currentInteractable.type === 'NPC') {
            if (currentInteractable.isCharlie) {
                openMerchantShop();
            } else {
                openDialogue(currentInteractable.dialogue || "Hello there!");
            }
        } else if (currentInteractable.type === 'LEVER' || currentInteractable.type === 'BUTTON') {
            toggleChannel(currentInteractable.channel);
        }
    }
}
window.handleMobileInteract = handleMobileInteract;

document.addEventListener('DOMContentLoaded', () => {
    const mobileBtn = document.getElementById('mobile-interact-btn');
    const prompt = document.getElementById('interaction-prompt');
    
    if (mobileBtn) {
        mobileBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            handleMobileInteract();
        });
        mobileBtn.addEventListener('touchstart', (e) => {
            e.preventDefault();
            e.stopPropagation();
            handleMobileInteract();
        });
    }
    if (prompt) {
        prompt.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            handleMobileInteract();
        });
        prompt.addEventListener('touchstart', (e) => {
            e.preventDefault();
            e.stopPropagation();
            handleMobileInteract();
        });
    }
});

// Touch & Joystick Listeners
let leftStickData = { active: false, touchId: null };
let rightStickData = { active: false, touchId: null };

function setupTouchEvents() {
    const leftBase = document.getElementById('left-joystick-base');
    const leftStick = document.getElementById('left-joystick-stick');
    const rightBase = document.getElementById('right-joystick-base');
    const rightStick = document.getElementById('right-joystick-stick');

    if (!leftBase || !rightBase) return;

    function updateStickPos(isLeft, clientX, clientY) {
        const base = isLeft ? leftBase : rightBase;
        const stick = isLeft ? leftStick : rightStick;
        const rect = base.getBoundingClientRect();
        const centerX = rect.left + rect.width / 2;
        const centerY = rect.top + rect.height / 2;

        let dx = clientX - centerX;
        let dy = clientY - centerY;
        const dist = Math.hypot(dx, dy);
        const maxR = 45;

        let clampX = dx;
        let clampY = dy;
        if (dist > maxR) {
            clampX = (dx / dist) * maxR;
            clampY = (dy / dist) * maxR;
        }

        if (stick) {
            stick.style.transform = `translate(calc(-50% + ${clampX}px), calc(-50% + ${clampY}px))`;
        }

        if (isLeft) {
            if (clampX < -10) {
                touchKeys.left = true;
                touchKeys.right = false;
            } else if (clampX > 10) {
                touchKeys.right = true;
                touchKeys.left = false;
            } else {
                touchKeys.left = false;
                touchKeys.right = false;
            }

            if (clampY < -18) {
                touchKeys.jump = true;
            } else {
                touchKeys.jump = false;
            }
        } else {
            if (dist > 8) {
                touchKeys.interact = true;
                isShootKeyDown = true;
                const aimAngle = Math.atan2(dy, dx);
                mouseX = (player.x + player.width / 2) + Math.cos(aimAngle) * 250;
                mouseY = (player.y + player.height / 2) + Math.sin(aimAngle) * 250;
            } else {
                touchKeys.interact = false;
                isShootKeyDown = false;
            }
        }
    }

    function resetStick(isLeft) {
        if (isLeft) {
            leftStickData.active = false;
            touchKeys.left = false;
            touchKeys.right = false;
            touchKeys.jump = false;
            if (leftStick) leftStick.style.transform = 'translate(-50%, -50%)';
        } else {
            rightStickData.active = false;
            touchKeys.interact = false;
            isShootKeyDown = false;
            if (rightStick) rightStick.style.transform = 'translate(-50%, -50%)';
        }
    }

    // Touch handlers
    const onTouchStart = (isLeft, e) => {
        e.preventDefault();
        sfx.init();
        for (let i = 0; i < e.changedTouches.length; i++) {
            const touch = e.changedTouches[i];
            if (isLeft && !leftStickData.active) {
                leftStickData.active = true;
                leftStickData.touchId = touch.identifier;
                updateStickPos(true, touch.clientX, touch.clientY);
            } else if (!isLeft && !rightStickData.active) {
                rightStickData.active = true;
                rightStickData.touchId = touch.identifier;
                updateStickPos(false, touch.clientX, touch.clientY);
            }
        }
    };

    const onTouchMove = (e) => {
        if (leftStickData.active || rightStickData.active) {
            e.preventDefault();
        }
        for (let i = 0; i < e.touches.length; i++) {
            const touch = e.touches[i];
            if (leftStickData.active && touch.identifier === leftStickData.touchId) {
                updateStickPos(true, touch.clientX, touch.clientY);
            }
            if (rightStickData.active && touch.identifier === rightStickData.touchId) {
                updateStickPos(false, touch.clientX, touch.clientY);
            }
        }
    };

    const onTouchEnd = (e) => {
        for (let i = 0; i < e.changedTouches.length; i++) {
            const touch = e.changedTouches[i];
            if (leftStickData.active && touch.identifier === leftStickData.touchId) {
                resetStick(true);
            }
            if (rightStickData.active && touch.identifier === rightStickData.touchId) {
                resetStick(false);
            }
        }
    };

    leftBase.addEventListener('touchstart', (e) => onTouchStart(true, e), { passive: false });
    rightBase.addEventListener('touchstart', (e) => onTouchStart(false, e), { passive: false });
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEnd);
    window.addEventListener('touchcancel', onTouchEnd);

    // Mouse fallback for testing in browser
    let isMouseDownLeft = false;
    let isMouseDownRight = false;

    leftBase.addEventListener('mousedown', (e) => {
        isMouseDownLeft = true;
        sfx.init();
        updateStickPos(true, e.clientX, e.clientY);
    });
    rightBase.addEventListener('mousedown', (e) => {
        isMouseDownRight = true;
        sfx.init();
        updateStickPos(false, e.clientX, e.clientY);
    });

    window.addEventListener('mousemove', (e) => {
        if (isMouseDownLeft) updateStickPos(true, e.clientX, e.clientY);
        if (isMouseDownRight) updateStickPos(false, e.clientX, e.clientY);
    });

    window.addEventListener('mouseup', () => {
        if (isMouseDownLeft) { isMouseDownLeft = false; resetStick(true); }
        if (isMouseDownRight) { isMouseDownRight = false; resetStick(false); }
    });
}
setupTouchEvents();
updateSettingsUI();

function updateEnemies(dt) {
    if (gameState !== 'PLAYING' || dialogueActive) return;

    const projSpeedMult = isHeatWaveActive ? 1.8 : 1.0;

    // Update enemy projectiles
    enemyProjectiles = enemyProjectiles.filter(p => {
        if (p.type === 'SHOCKWAVE_RING') {
            p.radius += p.speed * projSpeedMult * dt;
            if (player.health > 0) {
                const dist = Math.hypot((player.x + player.width / 2) - p.x, (player.y + player.height / 2) - p.y);
                if (Math.abs(dist - p.radius) < 14 + player.width / 2) {
                    playerTakeDamage();
                    spawnParticles(player.x + player.width / 2, player.y + player.height / 2, '#ff0055', 10);
                }
            }
            return p.radius <= p.maxRadius;
        }

        p.x += p.vx * projSpeedMult * dt;
        p.y += p.vy * projSpeedMult * dt;
        p.life -= dt;

        // Platform collision
        for (let i = 0; i < worldObjects.length; i++) {
            const obj = worldObjects[i];
            if (obj.type === 'PLATFORM' && p.x > obj.currentX && p.x < obj.currentX + obj.width &&
                p.y > obj.currentY && p.y < obj.currentY + obj.height) {
                spawnParticles(p.x, p.y, p.color || '#9b59b6', 5);
                return false;
            }
        }

        // Player collision
        const dx = (player.x + player.width / 2) - p.x;
        const dy = (player.y + player.height / 2) - p.y;
        if (Math.hypot(dx, dy) < p.radius + player.width / 2) {
            playerTakeDamage();
            spawnParticles(p.x, p.y, '#ff4757', 10);
            return false;
        }

        return p.life > 0;
    });

    // Update Enemies
    enemies = enemies.filter(e => {
        if (e.hitTimer > 0) e.hitTimer -= dt;

        if (e.type === 'MELEE_CHASER') {
            e.vy += gravity * dt;
            e.y += e.vy * dt;

            e.onGround = false;
            worldObjects.forEach(obj => {
                if (obj.type === 'PLATFORM') {
                    if (e.x + e.width > obj.currentX && e.x < obj.currentX + obj.width) {
                        if (e.vy >= 0 && e.y + e.height >= obj.currentY && e.y + e.height - e.vy * dt <= obj.currentY + 14) {
                            e.y = obj.currentY - e.height;
                            e.vy = 0;
                            e.onGround = true;
                        }
                    }
                }
            });

            const dx = (player.x + player.width / 2) - (e.x + e.width / 2);
            e.vx = Math.sign(dx) * e.speed;
            e.x += e.vx * dt;

            if (e.onGround) {
                if (e.jumpTimer > 0) e.jumpTimer -= dt;
                const distY = player.y - e.y;
                if (distY < -30 && Math.abs(dx) < 160 && e.jumpTimer <= 0) {
                    e.vy = -380;
                    e.onGround = false;
                    e.jumpTimer = 1.0;
                }
            }
        } else if (e.type === 'RANGED_TURRET') {
            e.vy += gravity * dt;
            e.y += e.vy * dt;
            worldObjects.forEach(obj => {
                if (obj.type === 'PLATFORM') {
                    if (e.x + e.width > obj.currentX && e.x < obj.currentX + obj.width) {
                        if (e.vy >= 0 && e.y + e.height >= obj.currentY && e.y + e.height - e.vy * dt <= obj.currentY + 14) {
                            e.y = obj.currentY - e.height;
                            e.vy = 0;
                        }
                    }
                }
            });

            e.shootTimer -= dt;
            if (e.shootTimer <= 0) {
                e.shootTimer = 1.8 + Math.random() * 0.6;
                const dx = (player.x + player.width / 2) - (e.x + e.width / 2);
                const dy = (player.y + player.height / 2) - (e.y + e.height / 2);
                const ang = Math.atan2(dy, dx);
                enemyProjectiles.push({
                    x: e.x + e.width / 2,
                    y: e.y + e.height / 2,
                    vx: Math.cos(ang) * 280,
                    vy: Math.sin(ang) * 280,
                    radius: 7,
                    life: 4.0,
                    color: '#9b59b6'
                });
                sfx.click();
            }
        } else if (e.type === 'RUSHING_SKELETON') {
            e.vy += gravity * dt;
            e.y += e.vy * dt;
            worldObjects.forEach(obj => {
                if (obj.type === 'PLATFORM') {
                    if (e.x + e.width > obj.currentX && e.x < obj.currentX + obj.width) {
                        if (e.vy >= 0 && e.y + e.height >= obj.currentY && e.y + e.height - e.vy * dt <= obj.currentY + 14) {
                            e.y = obj.currentY - e.height;
                            e.vy = 0;
                        }
                    }
                }
            });

            const dx = (player.x + player.width / 2) - (e.x + e.width / 2);
            const rushSpeed = Math.abs(dx) < 200 ? e.speed * 1.3 : e.speed * 0.6;
            e.vx = Math.sign(dx) * rushSpeed;
            e.x += e.vx * dt;
        } else if (e.type === 'FLYING_BAT') {
            e.wingTimer = (e.wingTimer || 0) + dt * 10;
            const dx = (player.x + player.width / 2) - (e.x + e.width / 2);
            const dy = (player.y + player.height / 2) - (e.y + e.height / 2);
            const dist = Math.hypot(dx, dy);
            if (dist > 0) {
                e.x += (dx / dist) * e.speed * dt;
                e.y += (dy / dist) * e.speed * dt;
            }
        } else if (e.type === 'TETHER') {
            // Slicing laser hazard
            if (e.laserOrientation === 'HORIZONTAL') {
                if (Math.abs((player.y + player.height / 2) - (e.y + e.height / 2)) < (player.height / 2 + 3)) {
                    playerTakeDamage();
                }
            } else {
                if (Math.abs((player.x + player.width / 2) - (e.x + e.width / 2)) < (player.width / 2 + 3)) {
                    playerTakeDamage();
                }
            }
        } else if (e.type === 'ORBITAL') {
            e.shieldAngle = (e.shieldAngle || 0) + dt * 2.2;
            e.shootTimer -= dt;
            if (e.shootTimer <= 0) {
                e.shootTimer = 1.4 + Math.random() * 0.8;
                const dx = (player.x + player.width / 2) - (e.x + e.width / 2);
                const dy = (player.y + player.height / 2) - (e.y + e.height / 2);
                const ang = Math.atan2(dy, dx);
                enemyProjectiles.push({
                    x: e.x + e.width / 2,
                    y: e.y + e.height / 2,
                    vx: Math.cos(ang) * 320,
                    vy: Math.sin(ang) * 320,
                    radius: 8,
                    life: 4.0,
                    color: '#00d2ff'
                });
                sfx.click();
            }
        } else if (e.type === 'SHOCKWAVE_BRUTE') {
            e.vy += gravity * dt;
            e.y += e.vy * dt;
            worldObjects.forEach(obj => {
                if (obj.type === 'PLATFORM') {
                    if (e.x + e.width > obj.currentX && e.x < obj.currentX + obj.width) {
                        if (e.vy >= 0 && e.y + e.height >= obj.currentY && e.y + e.height - e.vy * dt <= obj.currentY + 14) {
                            e.y = obj.currentY - e.height;
                            e.vy = 0;
                        }
                    }
                }
            });
            e.chargeTimer = (e.chargeTimer || 0) + dt;
            if (e.chargeTimer >= 2.4) {
                e.chargeTimer = 0;
                enemyProjectiles.push({
                    type: 'SHOCKWAVE_RING',
                    x: e.x + e.width / 2,
                    y: e.y + e.height / 2,
                    radius: 10,
                    maxRadius: 280,
                    speed: 240,
                    color: '#ff0055'
                });
                setShake(8, 0.2);
                sfx.portal();
            }
        } else if (e.type === 'DIAMOND_SENTRY') {
            e.fireTimer = (e.fireTimer || 0) + dt;
            if (e.fireTimer >= 2.0) {
                e.fireTimer = 0;
                const angles = [0, Math.PI/2, Math.PI, Math.PI*1.5, Math.PI/4, Math.PI*3/4, Math.PI*5/4, Math.PI*7/4];
                angles.forEach(ang => {
                    enemyProjectiles.push({
                        x: e.x + e.width / 2,
                        y: e.y + e.height / 2,
                        vx: Math.cos(ang) * 180,
                        vy: Math.sin(ang) * 180,
                        radius: 7,
                        life: 4.0,
                        color: '#ff0055'
                    });
                });
                sfx.click();
            }
        } else if (e.type === 'BARRICADE') {
            e.vy += gravity * dt;
            e.y += e.vy * dt;
            worldObjects.forEach(obj => {
                if (obj.type === 'PLATFORM') {
                    if (e.x + e.width > obj.currentX && e.x < obj.currentX + obj.width) {
                        if (e.vy >= 0 && e.y + e.height >= obj.currentY && e.y + e.height - e.vy * dt <= obj.currentY + 14) {
                            e.y = obj.currentY - e.height;
                            e.vy = 0;
                        }
                    }
                }
            });
        } else if (e.type === 'PHANTOM') {
            e.teleTimer = (e.teleTimer || 0) + dt;
            if (e.teleTimer >= 2.8) {
                e.teleTimer = 0;
                e.x = Math.max(40, Math.min(canvas.width - 70, player.x + (Math.random() < 0.5 ? -90 : 90)));
                e.y = player.y - 15;
                spawnParticles(e.x + e.width / 2, e.y + e.height / 2, '#ff00ff', 12);
                const dx = (player.x + player.width/2) - (e.x + e.width/2);
                const dy = (player.y + player.height/2) - (e.y + e.height/2);
                const ang = Math.atan2(dy, dx);
                for (let k = -1; k <= 1; k++) {
                    enemyProjectiles.push({
                        x: e.x + e.width / 2,
                        y: e.y + e.height / 2,
                        vx: Math.cos(ang + k * 0.25) * 360,
                        vy: Math.sin(ang + k * 0.25) * 360,
                        radius: 6,
                        life: 3.0,
                        color: '#ff00ff'
                    });
                }
                sfx.portal();
            }
        } else if (e.type === 'TRI_DART') {
            e.x += e.vx * dt;
            e.y += e.vy * dt;
            if (e.x < 15 || e.x > canvas.width - 35) e.vx *= -1;
            if (e.y < 15 || e.y > canvas.height - 35) e.vy *= -1;
        } else if (e.type === 'HEX_SPLITTER') {
            e.vy += gravity * dt;
            e.y += e.vy * dt;
            worldObjects.forEach(obj => {
                if (obj.type === 'PLATFORM') {
                    if (e.x + e.width > obj.currentX && e.x < obj.currentX + obj.width) {
                        if (e.vy >= 0 && e.y + e.height >= obj.currentY && e.y + e.height - e.vy * dt <= obj.currentY + 14) {
                            e.y = obj.currentY - e.height;
                            e.vy = 0;
                        }
                    }
                }
            });
            const dx = (player.x + player.width / 2) - (e.x + e.width / 2);
            e.vx = Math.sign(dx) * e.speed;
            e.x += e.vx * dt;
        } else if (e.type === 'HEX_SHARD') {
            e.x += e.vx * dt;
            e.y += e.vy * dt;
            if (e.x < 10 || e.x > canvas.width - 25) e.vx *= -1;
            if (e.y < 10 || e.y > canvas.height - 25) e.vy *= -1;
        } else if (e.type === 'SPARK') {
            e.x += e.vx * dt;
            e.y += e.vy * dt;
            if (e.x < 15) { e.x = 15; e.vx *= -1; }
            if (e.x > canvas.width - 35) { e.x = canvas.width - 35; e.vx *= -1; }
            if (e.y < 15) { e.y = 15; e.vy *= -1; }
            if (e.y > canvas.height - 35) { e.y = canvas.height - 35; e.vy *= -1; }

            e.tweakTimer -= dt;
            if (e.tweakTimer <= 0) {
                e.tweakTimer = 1.0 + Math.random() * 0.8;
                const speed = Math.hypot(e.vx, e.vy);
                const curAng = Math.atan2(e.vy, e.vx) + (Math.random() - 0.5) * 1.2;
                e.vx = Math.cos(curAng) * speed;
                e.vy = Math.sin(curAng) * speed;
            }
        }

        if (e.y > canvas.height + 10 || e.x < -60 || e.x > canvas.width + 60 || e.y < -60) {
            // Respawn enemy on a valid platform instead of deleting it
            const platforms = worldObjects.filter(o => o.type === 'PLATFORM' && !o.isBoundary);
            if (platforms.length > 0) {
                const plat = platforms[Math.floor(Math.random() * platforms.length)];
                e.x = plat.currentX + plat.width / 2 - e.width / 2;
                e.y = plat.currentY - e.height - 10;
                e.vx = 0;
                e.vy = 0;
            } else {
                e.x = 400;
                e.y = 100;
                e.vx = 0;
                e.vy = 0;
            }
            sfx.land();
            spawnParticles(e.x + e.width / 2, e.y + e.height / 2, e.color, 12);
            return true; // Keep enemy alive!
        }

        if (player.health > 0) {
            const pdx = (player.x + player.width / 2) - (e.x + e.width / 2);
            const pdy = (player.y + player.height / 2) - (e.y + e.height / 2);
            if (Math.abs(pdx) < (player.width + e.width) / 2.2 && Math.abs(pdy) < (player.height + e.height) / 2.2) {
                playerTakeDamage();
            }
        }

        if (e.health <= 0) {
            sfx.win();
            spawnParticles(e.x + e.width / 2, e.y + e.height / 2, e.color, 18);

            if (player.weaponType === 'NECROMANCER') {
                player.souls = Math.min((player.maxSouls || 5), (player.souls || 0) + (player.soulsPerKill || 1));
                updateHealthUI();
                spawnParticles(e.x + e.width / 2, e.y + e.height / 2, '#a29bfe', 15);
            }

            // Hex-Splitter spawns 3 fast Hex-Shards when destroyed!
            if (e.type === 'HEX_SPLITTER') {
                for (let k = 0; k < 3; k++) {
                    const shardAngle = (k / 3) * Math.PI * 2 + Math.random();
                    const shardSpd = 240 + Math.random() * 60;
                    enemies.push({
                        id: Date.now() + Math.random(),
                        type: 'HEX_SHARD',
                        x: e.x + e.width / 2 - 9,
                        y: e.y + e.height / 2 - 9,
                        width: 18,
                        height: 18,
                        vx: Math.cos(shardAngle) * shardSpd,
                        vy: Math.sin(shardAngle) * shardSpd,
                        health: 12 + currentRoomIndex,
                        maxHealth: 12 + currentRoomIndex,
                        color: '#a29bfe',
                        hitTimer: 0
                    });
                }
            }

            for (let i = 0; i < 3; i++) {
                xpOrbs.push({
                    x: e.x + e.width / 2,
                    y: e.y + e.height / 2,
                    vx: (Math.random() - 0.5) * 300,
                    vy: -Math.random() * 200 - 100,
                    value: 0.25,
                    homingDelay: 0.4 + Math.random() * 0.4
                });
            }
            return false;
        }

        return true;
    });

    checkRoomCleared();
}

// 6. GAME ENGINE
function update(timestamp) {
    if (!lastTime) lastTime = timestamp;
    let dt = (timestamp - lastTime) / 1000; 
    lastTime = timestamp;

    if (gameState !== 'PLAYING') {
        if (gameState === 'UPGRADE' || gameState === 'PAUSED_INVENTORY') {
            draw();
        }
        requestAnimationFrame(update);
        return;
    }

    if (dialogueActive) {
        lastTime = timestamp;
        requestAnimationFrame(update);
        return;
    }

    if (dt > 0.1) dt = 0.1;
    gameTime += dt * 2; 

    if (currentFloor === 3) {
        heatWaveTimer += dt;
        if (isHeatWaveActive) {
            heatWaveDuration -= dt;
            if (heatWaveDuration <= 0) {
                isHeatWaveActive = false;
                heatWaveTimer = 0;
            }
        } else {
            if (heatWaveTimer >= 10.0) {
                isHeatWaveActive = true;
                heatWaveDuration = 3.5;
                setShake(10, 0.4);
                sfx.portal();
            }
        }
    } else {
        isHeatWaveActive = false;
        heatWaveTimer = 0;
    }

    // Update Room Enemies
    updateEnemies(dt);

    // Achievement checks in loop
    if (playerMoveSpeed >= 800) unlockAchievement('SPEED_DEMON');
    if (isInfiniteMode && defeatedBossesCount >= 5) unlockAchievement('INFINITE_WARRIOR');

    // --- 0. BOSS LOGIC ---
    function updateBossEntity(b) {
        if (!b) return;
        const _dt = dt; // store original dt
        dt = _dt * (b.speedMod || 1.0); // scale up boss perceived time

        if (b.hitResonance > 0) b.hitResonance -= _dt;
        if (b.slowTimer > 0) b.slowTimer -= _dt;

        let effectiveDt = dt;
        if (b.slowTimer > 0) effectiveDt *= 0.6;

        if (b.traits && b.traits.includes('DEPRESSED') && b.state !== 'DYING') {
            b.state = 'DEPRESSED';
        }

        // --- NEW TRAIT LOGIC ---
        if (b.traits && b.traits.includes('STATIC')) {
            b.staticTimer = (b.staticTimer || 0) + dt;
            if (b.staticTimer > 3.0) {
                b.staticTimer = 0;
                for (let i = 0; i < 12; i++) {
                    const ang = (i / 12) * Math.PI * 2;
                    b.projectiles.push({
                        x: b.x + b.width/2, y: b.y + b.height/2,
                        vx: Math.cos(ang) * 300, vy: Math.sin(ang) * 300,
                        radius: 12, life: 2, type: 'NORMAL', color: '#00d2ff'
                    });
                }
            }
        }
        if (b.traits && b.traits.includes('ORBITAL')) {
            if (!b.orbitPoints) {
                b.orbitPoints = [];
                for (let i = 0; i < 3; i++) {
                    b.orbitPoints.push({ angle: (i/3) * Math.PI * 2 });
                }
            }
            b.orbitPoints.forEach(orb => {
                orb.angle += dt * 3;
                const ox = b.x + b.width/2 + Math.cos(orb.angle) * (b.width * 0.8 + 20);
                const oy = b.y + b.height/2 + Math.sin(orb.angle) * (b.width * 0.8 + 20);
                const dx = (player.x + player.width/2) - ox;
                const dy = (player.y + player.height/2) - oy;
                if (Math.sqrt(dx*dx + dy*dy) < 20) playerTakeDamage();
                
                // Draw orbital logic (this is in update, but we should handle damage here)
            });
        }
        if (b.traits && b.traits.includes('TELEPORT')) {
            b.teleTimer = (b.teleTimer || 0) + dt;
            if (b.teleTimer > 5.0) {
                b.teleTimer = 0;
                b.x = Math.random() * (canvas.width - b.width - 40) + 20;
                b.y = Math.random() * 150 + 50;
                setShake(10, 0.2);
                spawnParticles(b.x + b.width/2, b.y + b.height/2, b.color, 15);
            }
        }

        if (b.state === 'IDLE') {
            b.attackTimer -= effectiveDt;
            // Float movement
            b.targetY = 150 + Math.sin(gameTime * 0.8) * 40;
            const spawnX = b.spawnX;
            b.targetX = spawnX + Math.cos(gameTime * 0.5) * 80;
            b.x += (b.targetX - b.x) * effectiveDt * 2;
            b.y += (b.targetY - b.y) * effectiveDt * 2;

            if (b.attackTimer <= 0) {
                const pool = (b.phases && b.phases[b.phase || 0]) ? b.phases[b.phase || 0].attacks : ['BURST'];
                b.state = pool[Math.floor(Math.random() * pool.length)];
                
                if (b.state === 'BURST') b.attackTimer = 1.5;
                else if (b.state === 'TRIPLE_SHOT') b.attackTimer = 1.0;
                else if (b.state === 'WAVE') b.attackTimer = 1.5;
                else if (b.state === 'SINE') b.attackTimer = 2.0;
                else if (b.state === 'BOUNCE') b.attackTimer = 1.8;
                else if (b.state === 'WALL_STRIKE') b.attackTimer = 1.0;
                else if (b.state === 'RING_SHOCK') b.attackTimer = 1.5;
                else if (b.state === 'CROSS_BEAM') b.attackTimer = 2.0;
                else if (b.state === 'STALACTITE') b.attackTimer = 2.0;
                else if (b.state === 'SUMMON_MINION') {
                    b.attackTimer = 0.5;
                }
                else if (b.state === 'CHARGE') {
                    b.attackTimer = 1.0;
                    b.targetX = player.x;
                    b.targetY = player.y;
                } else if (b.state === 'BEAM_PREP') {
                    b.attackTimer = 1.5;
                    b.beam.x1 = b.x + b.width/2;
                    b.beam.y1 = b.y + b.height/2;
                    b.beam.targetX = player.x + player.width/2;
                    b.beam.targetY = player.y + player.height/2;
                } else if (b.state === 'MINES') {
                    b.attackTimer = 0.5;
                } else if (b.state === 'SPIRAL') {
                    b.attackTimer = 2.0;
                } else if (b.state === 'SLAM_PREP') {
                    b.attackTimer = 1.0;
                    b.targetX = player.x;
                    b.targetY = 50;
                } else if (b.state === 'SUMMON') {
                    b.attackTimer = 0.5;
                } else if (b.state === 'LAVA_PREP') {
                    b.attackTimer = 1.5;
                    lavaFlash = 1.5;
                } else if (b.state === 'ORBITAL_STRIKE') {
                    b.attackTimer = 2.0;
                    b.targetX = player.x;
                } else if (b.state === 'GRAVITY_WELL') {
                    b.attackTimer = 3.0;
                } else if (b.state === 'PHASE_SHIFT') {
                    b.attackTimer = 2.0;
                } else if (b.state === 'METEOR_SHOWER') {
                    b.attackTimer = 2.0;
                } else if (b.state === 'LASER_GRID') {
                    b.attackTimer = 0.5;
                }
            }
        } else if (b.state === 'RING_SHOCK') {
            b.attackTimer -= effectiveDt;
            if (Math.floor(b.attackTimer * 10) % 3 === 0 && b.attackTimer > 0) {
                for (let i = 0; i < 16; i++) {
                    const ang = (i / 16) * Math.PI * 2 + (b.attackTimer * 2);
                    b.projectiles.push({
                        x: b.x + b.width/2, y: b.y + b.height/2,
                        vx: Math.cos(ang) * 400, vy: Math.sin(ang) * 400,
                        radius: 8, life: 3, type: 'NORMAL'
                    });
                }
            }
            if (b.attackTimer <= 0) { b.state = 'IDLE'; b.attackTimer = 1.5; }
        } else if (b.state === 'CROSS_BEAM') {
            b.attackTimer -= effectiveDt;
            if (b.attackTimer > 0.5 && b.attackTimer < 1.8) {
                b.crossX = player.x + player.width/2;
                b.crossY = player.y + player.height/2;
            }
            if (b.attackTimer <= 0.5 && b.attackTimer > 0) {
                const px = player.x + player.width/2;
                const py = player.y + player.height/2;
                if (Math.abs(px - b.crossX) < 20 || Math.abs(py - b.crossY) < 20) {
                    playerTakeDamage();
                }
            }
            if (b.attackTimer <= 0) { b.state = 'IDLE'; b.attackTimer = 2.0; }
        } else if (b.state === 'STALACTITE') {
            b.attackTimer -= effectiveDt;
            if (Math.floor(b.attackTimer * 10) % 2 === 0 && b.attackTimer > 0) {
                b.projectiles.push({
                    x: Math.random() * canvas.width, y: 0,
                    vx: (Math.random() - 0.5) * 100, vy: 800,
                    radius: 12, life: 2, type: 'LARGE'
                });
            }
            if (b.attackTimer <= 0) { b.state = 'IDLE'; b.attackTimer = 1.5; }
        } else if (b.state === 'ORBITAL_STRIKE') {
            b.attackTimer -= dt;
            if (b.attackTimer <= 1.2 && Math.floor(b.attackTimer * 10) % 2 === 0) {
                 // Telegraph
            }
            if (b.attackTimer <= 0) {
                b.projectiles.push({
                    x: b.targetX, y: 0,
                    vx: 0, vy: 1200,
                    radius: 30, life: 1, type: 'LARGE'
                });
                b.state = 'IDLE'; b.attackTimer = 1.0;
                setShake(10, 0.2);
            }
        } else if (b.state === 'GRAVITY_WELL') {
            b.attackTimer -= dt;
            const dx = (b.x + b.width/2) - (player.x + player.width/2);
            const dy = (b.y + b.height/2) - (player.y + player.height/2);
            const dist = Math.sqrt(dx*dx + dy*dy);
            const force = 300 * dt;
            player.velX += (dx/dist) * force;
            player.velY += (dy/dist) * force;
            if (Math.floor(b.attackTimer * 10) % 2 === 0) {
                spawnParticles(b.x + b.width/2, b.y + b.height/2, b.color, 1);
            }
            if (b.attackTimer <= 0) { b.state = 'IDLE'; b.attackTimer = 1.5; }
        } else if (b.state === 'PHASE_SHIFT') {
            b.attackTimer -= dt;
            if (Math.floor(b.attackTimer * 10) % 3 === 0) {
                b.x = Math.random() * (canvas.width - 100) + 50;
                b.y = Math.random() * (canvas.height - 200) + 50;
                spawnParticles(b.x, b.y, b.color, 5);
            }
            if (b.attackTimer <= 0) { b.state = 'IDLE'; b.attackTimer = 1.0; }
        } else if (b.state === 'SLAM_PREP') {
            b.attackTimer -= dt;
            b.x += (b.targetX - b.x) * dt * 5;
            b.y += (b.targetY - b.y) * dt * 5;
            if (b.attackTimer <= 0) {
                b.state = 'SLAM_FALL';
                b.velY = 0;
            }
        } else if (b.state === 'SLAM_FALL') {
            b.velY += 3000 * dt;
            b.y += b.velY * dt;
            if (b.y >= 300) {
                b.y = 300;
                b.state = 'SLAM_GROUND';
                b.attackTimer = 1.0;
                setShake(20, 0.4);
                sfx.land();
                // Shockwave
                for (let i = -1; i <= 1; i += 2) {
                    b.projectiles.push({
                        x: b.x + b.width/2, y: 370,
                        vx: i * 600, vy: 0,
                        radius: 15, life: 1.5, type: 'LARGE'
                    });
                }
            }
        } else if (b.state === 'SLAM_GROUND') {
            b.attackTimer -= dt;
            if (b.attackTimer <= 0) { b.state = 'IDLE'; b.attackTimer = 1.5; }
        } else if (b.state === 'SUMMON') {
            b.attackTimer -= dt;
            if (b.attackTimer <= 0) {
                for (let i = 0; i < 3; i++) {
                    b.seekers.push({
                        x: b.x + b.width/2, y: b.y + b.height/2,
                        vx: (Math.random() - 0.5) * 200,
                        vy: (Math.random() - 0.5) * 200,
                        radius: 10, life: 5,
                        homingPower: 4.0 // High at first
                    });
                }
                b.state = 'IDLE'; b.attackTimer = 2.0;
            }
        } else if (b.state === 'SUMMON_MINION') {
            b.attackTimer -= dt;
            if (b.attackTimer <= 0) {
                const pool = ['BURST', 'TRIPLE_SHOT', 'SINE'][Math.floor(Math.random() * 3)];
                b.minions = b.minions || [];
                if (b.minions.length < 5) {
                    b.minions.push({
                        x: canvas.width/2 - 20, y: canvas.height/2 - 20, spawnX: canvas.width/2 - 20,
                        width: 40, height: 40,
                        health: 2, maxHealth: 2,
                        state: 'IDLE', attackTimer: 1.0, phase: 0,
                        color: '#e74c3c', name: 'MINION',
                        targetX: b.x + b.width/2 - 20, targetY: b.y + b.height/2 + 50,
                        projectiles: [], mines: [], seekers: [],
                        beam: { active: false, x1: 0, y1: 0, x2: 0, y2: 0, width: 0, timer: 0 },
                        lastSpiralTick: 0, hitResonance: 0, slowTimer: 0, isMinion: true,
                        phases: [{ threshold: 1.0, attacks: [pool] }]
                    });
                }
                b.state = 'IDLE'; b.attackTimer = 2.5;
            }
        } else if (b.state === 'LAVA_PREP') {
            b.attackTimer -= dt;
            lavaFlash = b.attackTimer;
            if (b.attackTimer <= 0) {
                b.state = 'LAVA_ACTIVE';
                b.attackTimer = 3.0;
                lavaTimer = 3.0;
                sfx.portal();
            }
        } else if (b.state === 'LAVA_ACTIVE') {
            b.attackTimer -= dt;
            if (b.attackTimer <= 0) { b.state = 'IDLE'; b.attackTimer = 2.0; }
        } else if (b.state === 'WAVE') {
            b.attackTimer -= dt;
            if (Math.floor(b.attackTimer * 20) % 2 === 0 && b.attackTimer > 0) {
                const angle = (gameTime * 4) % (Math.PI * 2);
                b.projectiles.push({
                    x: b.x + b.width/2, y: b.y + b.height/2,
                    vx: Math.cos(angle) * 400, vy: Math.sin(angle) * 400,
                    radius: 8, life: 4, type: 'NORMAL'
                });
            }
            if (b.attackTimer <= 0) { b.state = 'IDLE'; b.attackTimer = 1.0; }
        } else if (b.state === 'SINE') {
            b.attackTimer -= dt;
            if (Math.floor(b.attackTimer * 8) % 2 === 0 && b.attackTimer > 0) {
                const dx = (player.x + player.width/2) - (b.x + b.width/2);
                const dy = (player.y + player.height/2) - (b.y + b.height/2);
                const angle = Math.atan2(dy, dx);
                b.projectiles.push({
                    x: b.x + b.width/2, y: b.y + b.height/2,
                    vx: Math.cos(angle) * 300, vy: Math.sin(angle) * 300,
                    radius: 8, life: 5, type: 'SINE', time: gameTime
                });
            }
            if (b.attackTimer <= 0) { b.state = 'IDLE'; b.attackTimer = 1.2; }
        } else if (b.state === 'BOUNCE') {
            b.attackTimer -= dt;
            if (b.attackTimer <= 0) {
                for (let i = 0; i < 8; i++) {
                    const angle = (i / 8) * Math.PI * 2;
                    b.projectiles.push({
                        x: b.x + b.width/2, y: b.y + b.height/2,
                        vx: Math.cos(angle) * 350, vy: Math.sin(angle) * 350,
                        radius: 10, life: 6, type: 'BOUNCE'
                    });
                }
                b.state = 'IDLE'; b.attackTimer = 1.5;
            }
        } else if (b.state === 'WALL_STRIKE') {
            b.attackTimer -= dt;
            if (b.attackTimer <= 0) {
                const side = Math.random() > 0.5 ? 0 : 800; // Left or right
                for (let i = 0; i < 10; i++) {
                    b.projectiles.push({
                        x: side, y: i * 40,
                        vx: side === 0 ? 500 : -500, vy: 0,
                        radius: 12, life: 2, type: 'LARGE'
                    });
                }
                b.state = 'IDLE'; b.attackTimer = 1.5;
            }
        } else if (b.state === 'METEOR_SHOWER') {
            b.attackTimer -= dt;
            if (Math.floor(b.attackTimer * 10) % 3 === 0 && b.attackTimer > 0) {
                b.projectiles.push({
                    x: Math.random() * canvas.width, y: -50,
                    vx: (Math.random() - 0.5) * 50, vy: 500 + Math.random() * 300,
                    radius: 18, life: 3, type: 'LARGE'
                });
            }
            if (b.attackTimer <= 0) { b.state = 'IDLE'; b.attackTimer = 1.8; }
        } else if (b.state === 'LASER_GRID') {
            b.attackTimer -= dt;
            if (b.attackTimer <= 0) {
                for (let i = 0; i < 5; i++) {
                    b.projectiles.push({
                        x: 0, y: i * 80 + 40,
                        vx: 600, vy: 0,
                        radius: 8, life: 2, type: 'NORMAL'
                    });
                    b.projectiles.push({
                        x: i * 160 + 80, y: 0,
                        vx: 0, vy: 600,
                        radius: 8, life: 2, type: 'NORMAL'
                    });
                }
                b.state = 'IDLE'; b.attackTimer = 2.0;
            }
        } else if (b.state === 'BURST') {
            b.attackTimer -= dt;
            if (Math.floor(b.attackTimer * 10) % 2 === 0 && b.attackTimer > 0) {
                const angle = Math.random() * Math.PI * 2;
                b.projectiles.push({
                    x: b.x + b.width/2,
                    y: b.y + b.height/2,
                    vx: Math.cos(angle) * 350,
                    vy: Math.sin(angle) * 350,
                    radius: 8,
                    life: 3,
                    type: 'NORMAL'
                });
            }
            if (b.attackTimer <= 0) {
                b.state = 'IDLE';
                b.attackTimer = 1.0;
            }
        } else if (b.state === 'TRIPLE_SHOT') {
            b.attackTimer -= dt;
            if (b.attackTimer <= 0) {
                const dx = (player.x + player.width/2) - (b.x + b.width/2);
                const dy = (player.y + player.height/2) - (b.y + b.height/2);
                const baseAngle = Math.atan2(dy, dx);
                const id = b.id || 0;
                const shots = id === 1 ? 5 : 3; // Gamma fires more shots
                const spread = id === 1 ? 0.6 : 0.25;
                
                for (let i = 0; i < shots; i++) {
                    const angle = baseAngle + (i - (shots-1)/2) * (spread / (shots-1 || 1));
                    b.projectiles.push({
                        x: b.x + b.width/2,
                        y: b.y + b.height/2,
                        vx: Math.cos(angle) * 500,
                        vy: Math.sin(angle) * 500,
                        radius: 10,
                        life: 4,
                        type: 'LARGE'
                    });
                }
                b.state = 'IDLE';
                b.attackTimer = 0.8;
            }
        } else if (b.state === 'CHARGE') {
            b.attackTimer -= dt;
            if (b.attackTimer <= 0) {
                const dx = b.targetX - b.x;
                const dy = b.targetY - b.y;
                const dist = Math.sqrt(dx*dx+dy*dy);
                b.x += (dx/dist) * 900 * dt;
                b.y += (dy/dist) * 900 * dt;
                if (dist < 15) {
                    b.state = 'IDLE';
                    b.attackTimer = 1.2;
                    setShake(8, 0.2);
                }
            }
        } else if (b.state === 'BEAM_PREP') {
            b.attackTimer -= dt;
            const tx = player.x + player.width/2;
            const ty = player.y + player.height/2;
            // Gamma tracks player faster
            const trackSpeed = (b.id || 0) === 1 ? 4 : 2;
            b.beam.targetX += (tx - b.beam.targetX) * dt * trackSpeed;
            b.beam.targetY += (ty - b.beam.targetY) * dt * trackSpeed;
            b.beam.x1 = b.x + b.width/2;
            b.beam.y1 = b.y + b.height/2;
            
            if (b.attackTimer <= 0) {
                b.state = 'BEAM_FIRE';
                b.attackTimer = 1.2;
                sfx.portal();
                setShake(5, 1.0);
            }
        } else if (b.state === 'BEAM_FIRE') {
            b.attackTimer -= dt;
            b.beam.x1 = b.x + b.width/2;
            b.beam.y1 = b.y + b.height/2;
            
            const px = player.x + player.width/2;
            const py = player.y + player.height/2;
            const x1 = b.beam.x1, y1 = b.beam.y1;
            const x2 = b.beam.targetX, y2 = b.beam.targetY;
            const lenSq = (x2-x1)**2 + (y2-y1)**2;
            const t = Math.max(0, Math.min(1, ((px-x1)*(x2-x1) + (py-y1)*(y2-y1)) / lenSq));
            const projX = x1 + t * (x2-x1);
            const projY = y1 + t * (y2-y1);
            const dist = Math.sqrt((px-projX)**2 + (py-projY)**2);
            
            if (dist < 30) playerTakeDamage();

            if (b.attackTimer <= 0) {
                b.state = 'IDLE';
                b.attackTimer = 1.5;
            }
        } else if (b.state === 'MINES') {
            b.attackTimer -= dt;
            if (b.attackTimer <= 0) {
                const count = (b.id || 0) === 1 ? 5 : 3;
                for (let i = 0; i < count; i++) {
                    b.mines.push({
                        x: Math.random() * (canvas.width - 100) + 50,
                        y: Math.random() * (canvas.height - 100) + 50,
                        radius: 15,
                        timer: 3.5 + Math.random() * 2,
                        state: 'READY'
                    });
                }
                b.state = 'IDLE';
                b.attackTimer = 2.5;
            }
        } else if (b.state === 'SPIRAL') {
            b.attackTimer -= dt;
            // Throttle spiral fire rate
            const currentTick = Math.floor(gameTime * 15);
            if (currentTick !== b.lastSpiralTick && b.attackTimer > 0) {
                b.lastSpiralTick = currentTick;
                const angle = gameTime * 6;
                const count = (b.id || 0) === 1 ? 3 : 2; // More points for Gamma
                for (let i = 0; i < count; i++) {
                    const finalAngle = angle + (i * (Math.PI * 2 / count));
                    b.projectiles.push({
                        x: b.x + b.width/2,
                        y: b.y + b.height/2,
                        vx: Math.cos(finalAngle) * 450,
                        vy: Math.sin(finalAngle) * 450,
                        radius: 7,
                        life: 3,
                        type: 'NORMAL'
                    });
                }
            }
            if (b.attackTimer <= 0) {
                b.state = 'IDLE';
                b.attackTimer = 1.0;
            }
        } else if (b.state === 'DEPRESSED') {
            b.targetY = canvas.height - ARENA_FLOOR - b.height;
            b.y += (b.targetY - b.y) * dt * 5;
            b.x += (b.spawnX - b.x) * dt * 2;
            if (Math.random() < 0.05) spawnParticles(b.x + Math.random()*b.width, b.y, '#00d2ff', 1); // tears
        } else if (b.state === 'DYING') {
            b.attackTimer -= dt;
            spawnParticles(b.x + Math.random()*b.width, b.y + Math.random()*b.height, b.color, 2);
            if (b.attackTimer <= 0) {
                if (isSandboxMode) {
                    nextLevel();
                } else {
                    // Boss Defeated! Unlock exit doors in Boss Room
                    boss = null;
                    Object.keys(roomDoors).forEach(d => {
                        if (roomDoors[d].active && !roomDoors[d].isEntrance) {
                            roomDoors[d].isLocked = false;
                        }
                    });
                    buildRoomBoundaryWalls();
                    sfx.win();
                    setShake(15, 0.4);
                    sfx.portal();

                    if (currentFloor === 1) {
                        roomTransition.bannerText = "ALPHA CORE DEFEATED!";
                        roomTransition.bannerSubtext = "ENTER THE OPEN DOOR TO ASCEND TO FLOOR 2 🚪";
                    } else if (currentFloor === 2) {
                        roomTransition.bannerText = "BETA CORE DEFEATED!";
                        roomTransition.bannerSubtext = "ENTER THE OPEN DOOR TO ASCEND TO FLOOR 3 🔥";
                    } else {
                        roomTransition.bannerText = "GAMMA CORE DEFEATED!";
                        roomTransition.bannerSubtext = "YOU HAVE ESCAPED THE OVERCLOCKED REACTOR! 🏆";
                    }

                    for (let i = 0; i < 15; i++) {
                        xpOrbs.push({
                            x: b.x + b.width / 2,
                            y: b.y + b.height / 2,
                            vx: (Math.random() - 0.5) * 400,
                            vy: -Math.random() * 300 - 100,
                            value: 2,
                            homingDelay: 0.5 + Math.random() * 0.5
                        });
                    }
                }
            }
        }

        // Update Projectiles
        b.projectiles = b.projectiles.filter(p => {
            if (p.initialLife === undefined) {
                if (b.traits && b.traits.includes('BOOMERANG')) {
                    p.life *= 2.5; // Give more time to return
                }
                p.initialLife = p.life;
            }
            if (b.traits && b.traits.includes('HOMING')) {
                const pdx = (player.x + player.width/2) - p.x;
                const pdy = (player.y + player.height/2) - p.y;
                const pdist = Math.sqrt(pdx*pdx + pdy*pdy);
                if (pdist > 0) {
                    const speed = Math.sqrt(p.vx*p.vx + p.vy*p.vy);
                    const homingStrength = 600 * dt;
                    p.vx += (pdx/pdist) * homingStrength;
                    p.vy += (pdy/pdist) * homingStrength;
                    const newSpeed = Math.sqrt(p.vx*p.vx + p.vy*p.vy);
                    p.vx = (p.vx / newSpeed) * speed;
                    p.vy = (p.vy / newSpeed) * speed;
                }
            } else if (b.traits && b.traits.includes('BOOMERANG')) {
                if (p.life < p.initialLife * 0.6) {
                    const pdx = (b.x + b.width/2) - p.x;
                    const pdy = (b.y + b.height/2) - p.y;
                    const pdist = Math.sqrt(pdx*pdx + pdy*pdy);
                    if (pdist > 0) {
                        p.vx += (pdx/pdist) * 1200 * dt;
                        p.vy += (pdy/pdist) * 1200 * dt;
                    }
                }
            }

            if (p.type === 'SINE') {
                const elapsed = gameTime - p.time;
                const lateralX = -p.vy;
                const lateralY = p.vx;
                const norm = Math.sqrt(lateralX**2 + lateralY**2);
                const ox = (lateralX/norm) * Math.sin(elapsed * 10) * 5;
                const oy = (lateralY/norm) * Math.sin(elapsed * 10) * 5;
                p.x += (p.vx * dt) + ox;
                p.y += (p.vy * dt) + oy;
            } else {
                p.x += p.vx * dt;
                p.y += p.vy * dt;
            }

            if (p.type === 'BOUNCE') {
                if (p.x < 0 && p.vx < 0) { p.x = 0; p.vx *= -1; }
                else if (p.x > canvas.width && p.vx > 0) { p.x = canvas.width; p.vx *= -1; }
                if (p.y < 0 && p.vy < 0) { p.y = 0; p.vy *= -1; }
                else if (p.y > canvas.height && p.vy > 0) { p.y = canvas.height; p.vy *= -1; }
            } else if (b.traits && b.traits.includes('BOUNCY')) {
                let bounced = false;
                if (p.x < 0 && p.vx < 0) { p.x = 0; p.vx *= -1; bounced = true; }
                else if (p.x > canvas.width && p.vx > 0) { p.x = canvas.width; p.vx *= -1; bounced = true; }
                if (p.y < 0 && p.vy < 0) { p.y = 0; p.vy *= -1; bounced = true; }
                else if (p.y > canvas.height && p.vy > 0) { p.y = canvas.height; p.vy *= -1; bounced = true; }
                if (bounced) {
                    p.bounces = (p.bounces || 0) + 1;
                    if (p.bounces > 3) p.life = 0;
                }
            }

            // Check collision with breakable platforms (and non-breakable)
            if (!b.traits || (!b.traits.includes('GHOST') && !b.traits.includes('BOOMERANG'))) {
                let hitPlatform = false;
                for (let i = 0; i < worldObjects.length; i++) {
                    let obj = worldObjects[i];
                    if (obj.type === 'PLATFORM' && p.x > obj.currentX && p.x < obj.currentX + obj.width && p.y > obj.currentY && p.y < obj.currentY + obj.height) {
                        hitPlatform = true;
                        if (obj.isBreakable) {
                            obj.health--;
                            if (obj.health <= 0) obj.isBroken = true;
                        }
                        break;
                    }
                }
                if (hitPlatform) {
                    if (b.traits && b.traits.includes('BOUNCY') && (p.bounces || 0) < 3) {
                        p.vy *= -1;
                        p.vx *= -1;
                        p.bounces = (p.bounces || 0) + 1;
                    } else {
                        spawnParticles(p.x, p.y, b.color, 5);
                        return false;
                    }
                }
            }

            p.life -= dt;
            const dx = (player.x + player.width/2) - p.x;
            const dy = (player.y + player.height/2) - p.y;
            if (Math.sqrt(dx*dx + dy*dy) < p.radius + player.width/2) {
                playerTakeDamage();
                return false;
            }
            return p.life > 0;
        });

        // Update Seekers
        b.seekers = b.seekers.filter(s => {
            const dx = (player.x + player.width/2) - s.x;
            const dy = (player.y + player.height/2) - s.y;
            const dist = Math.sqrt(dx*dx + dy*dy);
            
            // Homing logic: strength decays over time
            s.homingPower = Math.max(0, s.homingPower - dt * 0.8);
            if (s.homingPower > 0) {
                s.vx += (dx/dist) * 800 * s.homingPower * dt;
                s.vy += (dy/dist) * 800 * s.homingPower * dt;
            }
            
            const speed = Math.sqrt(s.vx**2 + s.vy**2);
            const maxSpeed = 350;
            if (speed > maxSpeed) {
                s.vx = (s.vx/speed) * maxSpeed;
                s.vy = (s.vy/speed) * maxSpeed;
            }
            
            s.x += s.vx * dt;
            s.y += s.vy * dt;

            // Check collision with breakable platforms
            if (!b.traits || (!b.traits.includes('GHOST') && !b.traits.includes('BOOMERANG'))) {
                let hitPlatform = false;
                for (let i = 0; i < worldObjects.length; i++) {
                    let obj = worldObjects[i];
                    if (obj.type === 'PLATFORM' && s.x > obj.currentX && s.x < obj.currentX + obj.width && s.y > obj.currentY && s.y < obj.currentY + obj.height) {
                        hitPlatform = true;
                        if (obj.isBreakable) {
                            obj.health--;
                            if (obj.health <= 0) obj.isBroken = true;
                        }
                        break;
                    }
                }
                if (hitPlatform) {
                    spawnParticles(s.x, s.y, b.color, 5);
                    return false;
                }
            }

            s.life -= dt;
            
            if (dist < s.radius + player.width/2) {
                playerTakeDamage();
                return false;
            }
            return s.life > 0;
        });

        // Update Mines
        b.mines = b.mines.filter(m => {
            m.timer -= dt;
            if (m.timer <= 0) {
                if (m.state === 'READY') {
                    m.state = 'EXPLODING';
                    m.timer = 0.5;
                    setShake(5, 0.1);
                } else return false;
            }
            const dx = (player.x + player.width/2) - m.x;
            const dy = (player.y + player.height/2) - m.y;
            const dist = Math.sqrt(dx*dx + dy*dy);
            if (m.state === 'READY' && dist < m.radius + player.width/2) {
                playerTakeDamage();
                m.state = 'EXPLODING';
                m.timer = 0.5;
            } else if (m.state === 'EXPLODING' && dist < 60) playerTakeDamage();
            return true;
        });

        // Touch damage
        if (player.health > 0) {
            const bdx = (player.x + player.width/2) - (b.x + b.width/2);
            const bdy = (player.y + player.height/2) - (b.y + b.height/2);
            if (Math.abs(bdx) < (player.width + b.width)/2 && Math.abs(bdy) < (player.height + b.height)/2) {
                playerTakeDamage();
            }
        }
        dt = _dt; // restore dt
    }

    updateBossEntity(boss);
    
    // Update Minions
    if (boss && boss.minions) {
        boss.minions = boss.minions.filter(m => {
            updateBossEntity(m);
            if (m.isCheeseSub) {
                m.x = boss.x + boss.width/2 - m.width/2;
                m.y = boss.y + boss.height/2 - m.height/2;
                return true; 
            }
            // Minion take damage check
            player.bullets.forEach(p => {
                const dx = (m.x + m.width/2) - p.x;
                const dy = (m.y + m.height/2) - p.y;
                if (Math.sqrt(dx*dx + dy*dy) < p.radius + m.width/2) {
                    m.health--;
                    m.hitResonance = 0.2;
                    spawnParticles(m.x + m.width/2, m.y + m.height/2, m.color, 5);
                    p.life = 0; // Destroy bullet
                }
            });
            // Sword check for minions
            if (player.weaponType === 'SWORD' && player.isSwinging && !m.swordHit) {
                const dx = (m.x + m.width/2) - (player.x + player.width/2);
                const dy = (m.y + m.height/2) - (player.y + player.height/2);
                const dist = Math.sqrt(dx*dx + dy*dy);
                if (dist < (player.swordLength || 70) + 20) {
                    m.health = 0;
                    spawnParticles(m.x + m.width/2, m.y + m.height/2, m.color, 10);
                }
            }
            return m.health > 0;
        });
    }

    // Update Player Bullets
    player.bullets = player.bullets.filter(p => {
        if (p.isHypnoBeam) {
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.life -= dt;
            if (p.life <= 0) return false;

            for (let i = 0; i < enemies.length; i++) {
                const e = enemies[i];
                if (e.health > 0 && Math.hypot((e.x + e.width/2) - p.x, (e.y + e.height/2) - p.y) < p.radius + e.width/2) {
                    e.health = 0;
                    player.possessedForm = { type: e.type, color: e.color, width: e.width, height: e.height };
                    player.health = Math.min(player.maxHealth, player.health + 20);
                    updateHealthUI();
                    sfx.heal();
                    setShake(10, 0.2);
                    spawnParticles(e.x + e.width/2, e.y + e.height/2, '#fd79a8', 30);
                    roomTransition.bannerText = `POSSESSED ${e.type}!`;
                    roomTransition.bannerSubtext = `GAINED MOB ABILITIES & HEALED +20 HP`;
                    roomTransition.active = true;
                    roomTransition.phase = 'IN';
                    roomTransition.progress = 0.5;
                    setTimeout(() => { if (roomTransition.phase === 'IN') roomTransition.active = false; }, 1400);
                    return false;
                }
            }

            if (boss && boss.health > 0 && boss.state !== 'DYING') {
                if (Math.hypot((boss.x + boss.width/2) - p.x, (boss.y + boss.height/2) - p.y) < p.radius + boss.width/2) {
                    bossTakeDamage(boss, 65);
                    sfx.click();
                    spawnParticles(p.x, p.y, '#fd79a8', 20);
                    return false;
                }
            }
            return p.x > 0 && p.x < canvas.width && p.y > 0 && p.y < canvas.height;
        }

        if (p.isGrenade) {
            p.angle += dt * 10;
            p.vy += gravity * 0.8 * dt; 
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.timer -= dt;

            // Direct impact trigger
            if (p.timer > 0) {
                if (boss && boss.health > 0 && boss.state !== 'DYING') {
                    if (Math.hypot((boss.x + boss.width/2) - p.x, (boss.y + boss.height/2) - p.y) < p.radius + boss.width/2) p.timer = 0;
                }
                for (let i = 0; i < enemies.length; i++) {
                    const e = enemies[i];
                    if (e.health > 0 && Math.hypot((e.x + e.width/2) - p.x, (e.y + e.height/2) - p.y) < p.radius + e.width/2) {
                        p.timer = 0;
                        break;
                    }
                }
                if (boss && boss.minions) {
                    boss.minions.forEach(m => {
                        if (m.health > 0 && Math.hypot((m.x + m.width/2) - p.x, (m.y + m.height/2) - p.y) < p.radius + m.width/2) p.timer = 0;
                    });
                }
            }

            // Simple bounce
            if (p.y > canvas.height - 20) {
                if (p.bounces > 0) {
                    p.vy *= -0.5;
                    p.bounces--;
                    p.y = canvas.height - 21;
                } else p.timer = 0;
            }
            if (p.x < 0 || p.x > canvas.width) {
                 if (p.bounces > 0) {
                    p.vx *= -0.8;
                    p.bounces--;
                    p.x = Math.max(0, Math.min(canvas.width, p.x));
                 } else p.timer = 0;
            }

            if (p.timer <= 0) {
                setShake(10, 0.2);
                sfx.land();
                spawnParticles(p.x, p.y, '#f39c12', 30);
                const gRad = (player.grenadeRadius || 100);
                const gDmg = player.damage * 1.5;

                // Boss hit
                if (boss && boss.health > 0) {
                    const bdx = (boss.x + boss.width/2) - p.x;
                    const bdy = (boss.y + boss.height/2) - p.y;
                    if (Math.hypot(bdx, bdy) < gRad + boss.width/2) {
                        bossTakeDamage(boss, gDmg);
                    }
                }

                // Room enemies hit
                enemies.forEach(e => {
                    if (e.health > 0) {
                        const edx = (e.x + e.width/2) - p.x;
                        const edy = (e.y + e.height/2) - p.y;
                        if (Math.hypot(edx, edy) < gRad + e.width/2) {
                            e.health -= gDmg;
                            e.hitTimer = 0.2;
                            spawnParticles(e.x + e.width/2, e.y + e.height/2, e.color, 10);
                        }
                    }
                });

                // Minions hit
                if (boss && boss.minions) {
                    boss.minions.forEach(m => {
                        if (m.health > 0) {
                            const mdx = (m.x + m.width/2) - p.x;
                            const mdy = (m.y + m.height/2) - p.y;
                            if (Math.hypot(mdx, mdy) < gRad + m.width/2) {
                                m.health -= gDmg;
                                m.hitResonance = 0.2;
                                spawnParticles(m.x + m.width/2, m.y + m.height/2, m.color, 10);
                            }
                        }
                    });
                }

                if (player.grenadeFrags > 0) {
                    for(let i=0; i<player.grenadeFrags; i++) {
                        const ang = (i/player.grenadeFrags) * Math.PI * 2;
                        player.bullets.push({
                            x: p.x, y: p.y, vx: Math.cos(ang) * 500, vy: Math.sin(ang) * 500,
                            radius: 6, life: 1, isFrag: true
                        });
                    }
                }
                return false;
            }
            return true;
        }

        if (p.isBoomerang) {
            p.angle += dt * 15;
            if (p.state === 'OUT') {
                p.returnTimer -= dt;
                if (p.returnTimer <= 0) p.state = 'RETURN';
            } else if (p.state === 'RETURN') {
                const rdx = (player.x + player.width/2) - p.x;
                const rdy = (player.y + player.height/2) - p.y;
                const rdist = Math.sqrt(rdx*rdx + rdy*rdy);
                if (rdist < 20) return false; // Caught
                p.vx = (rdx/rdist) * player.boomerangReturnSpeed;
                p.vy = (rdy/rdist) * player.boomerangReturnSpeed;
            }
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            
            // Damage timer to avoid everyframe hit
            if (p.damageTimer > 0) p.damageTimer -= dt;
            
            if (p.damageTimer <= 0) {
                const bDmg = player.damage * 1.2;
                let hitTarget = false;

                // Collision with boss
                if (boss && boss.health > 0 && boss.state !== 'DYING') {
                     const bdx = (boss.x + boss.width/2) - p.x;
                     const bdy = (boss.y + boss.height/2) - p.y;
                     if (Math.hypot(bdx, bdy) < p.radius + boss.width/2) {
                         bossTakeDamage(boss, bDmg);
                         hitTarget = true;
                         if (player.boomerangFrost) {
                             boss.slowTimer = Math.max(boss.slowTimer || 0, player.boomerangFrost);
                         }
                     }
                }

                // Collision with room enemies
                enemies.forEach(e => {
                    if (e.health > 0) {
                        const edx = (e.x + e.width/2) - p.x;
                        const edy = (e.y + e.height/2) - p.y;
                        if (Math.hypot(edx, edy) < p.radius + e.width/2) {
                            e.health -= bDmg;
                            e.hitTimer = 0.15;
                            hitTarget = true;
                            spawnParticles(p.x, p.y, e.color, 8);
                        }
                    }
                });

                // Collision with minions
                if (boss && boss.minions) {
                    boss.minions.forEach(m => {
                        if (m.health > 0) {
                            const mdx = (m.x + m.width/2) - p.x;
                            const mdy = (m.y + m.height/2) - p.y;
                            if (Math.hypot(mdx, mdy) < p.radius + m.width/2) {
                                m.health -= bDmg;
                                m.hitResonance = 0.2;
                                hitTarget = true;
                                spawnParticles(p.x, p.y, m.color, 8);
                            }
                        }
                    });
                }

                if (hitTarget) p.damageTimer = 0.15;
            }
            return true;
        }

        if (p.isWand) {
            p.life -= dt;
            p.initialDelay -= dt;

            // Smooth homing towards nearest target if initial delay elapsed
            if (p.initialDelay <= 0) {
                let target = null;
                let minDist = 650;

                if (boss && boss.health > 0 && boss.state !== 'DYING') {
                    const bdx = (boss.x + boss.width/2) - p.x;
                    const bdy = (boss.y + boss.height/2) - p.y;
                    const dist = Math.hypot(bdx, bdy);
                    if (dist < minDist) { minDist = dist; target = boss; }
                }

                enemies.forEach(e => {
                    if (e.health > 0) {
                        const edx = (e.x + e.width/2) - p.x;
                        const edy = (e.y + e.height/2) - p.y;
                        const dist = Math.hypot(edx, edy);
                        if (dist < minDist) { minDist = dist; target = e; }
                    }
                });

                if (target) {
                    const tx = target.x + target.width/2;
                    const ty = target.y + target.height/2;
                    const dx = tx - p.x;
                    const dy = ty - p.y;
                    const dist = Math.hypot(dx, dy);
                    if (dist > 0) {
                        const curSpeed = Math.hypot(p.vx, p.vy) || 500;
                        p.vx += (dx / dist) * (p.homingPower || 0.8) * 600 * dt;
                        p.vy += (dy / dist) * (p.homingPower || 0.8) * 600 * dt;
                        const newSpeed = Math.hypot(p.vx, p.vy);
                        if (newSpeed > 0) {
                            p.vx = (p.vx / newSpeed) * curSpeed;
                            p.vy = (p.vy / newSpeed) * curSpeed;
                        }
                    }
                }
            }

            p.x += p.vx * dt;
            p.y += p.vy * dt;

            // Trail particles
            if (Math.random() < 0.5) {
                spawnParticles(p.x, p.y, p.color || '#00ffff', 1);
            }

            // Check if bullet should explode
            let shouldExplode = false;
            if (p.life <= 0) shouldExplode = true;

            // Platform / Wall collision check
            for (let i = 0; i < worldObjects.length; i++) {
                const obj = worldObjects[i];
                if (obj.type === 'PLATFORM' && p.x > obj.x && p.x < obj.x + obj.width &&
                    p.y > obj.y && p.y < obj.y + obj.height) {
                    shouldExplode = true;
                    if (obj.isBreakable) {
                        obj.health -= 2;
                        if (obj.health <= 0) obj.isBroken = true;
                    }
                    break;
                }
            }

            // Boss collision check
            if (!shouldExplode && boss && boss.health > 0 && boss.state !== 'DYING') {
                const bdx = (boss.x + boss.width/2) - p.x;
                const bdy = (boss.y + boss.height/2) - p.y;
                if (Math.hypot(bdx, bdy) < p.radius + boss.width/2) {
                    shouldExplode = true;
                }
            }

            // Room Enemy collision check
            if (!shouldExplode) {
                for (let i = 0; i < enemies.length; i++) {
                    const e = enemies[i];
                    if (e.health > 0 && Math.hypot((e.x + e.width/2) - p.x, (e.y + e.height/2) - p.y) < p.radius + e.width/2) {
                        shouldExplode = true;
                        break;
                    }
                }
            }

            // Minions collision check
            if (!shouldExplode && boss && boss.minions) {
                boss.minions.forEach(m => {
                    if (m.health > 0 && Math.hypot((m.x + m.width/2) - p.x, (m.y + m.height/2) - p.y) < p.radius + m.width/2) {
                        shouldExplode = true;
                    }
                });
            }

            if (shouldExplode) {
                const rad = p.explosionRadius || 80;
                const baseDmg = player.damage * (p.damageScale || 1.3);

                explosions.push({
                    x: p.x,
                    y: p.y,
                    radius: 0,
                    maxRadius: rad,
                    life: 0.4,
                    color: p.color || '#00ffff'
                });

                sfx.land();
                setShake(p.tier === 3 ? 18 : (p.tier === 2 ? 10 : 5), 0.25);
                spawnParticles(p.x, p.y, p.color || '#00ffff', p.tier === 3 ? 35 : (p.tier === 2 ? 22 : 14));

                // Deal AoE Damage
                if (boss && boss.health > 0 && boss.state !== 'DYING') {
                    if (Math.hypot((boss.x + boss.width/2) - p.x, (boss.y + boss.height/2) - p.y) < rad + boss.width/2) {
                        bossTakeDamage(boss, baseDmg);
                    }
                }
                enemies.forEach(e => {
                    if (e.health > 0 && Math.hypot((e.x + e.width/2) - p.x, (e.y + e.height/2) - p.y) < rad + e.width/2) {
                        e.health -= baseDmg;
                        e.hitTimer = 0.2;
                        spawnParticles(e.x + e.width/2, e.y + e.height/2, e.color, 8);
                    }
                });
                if (boss && boss.minions) {
                    boss.minions.forEach(m => {
                        if (m.health > 0 && Math.hypot((m.x + m.width/2) - p.x, (m.y + m.height/2) - p.y) < rad + m.width/2) {
                            m.health -= baseDmg;
                            m.hitResonance = 0.2;
                            spawnParticles(m.x + m.width/2, m.y + m.height/2, m.color, 8);
                        }
                    });
                }
                return false;
            }

            return true;
        }

        // Homing
        if (player.homing && boss && boss.health > 0) {
            const dx = (boss.x + boss.width/2) - p.x;
            const dy = (boss.y + boss.height/2) - p.y;
            const dist = Math.sqrt(dx*dx + dy*dy);
            p.vx += (dx/dist) * PLAYER_BULLET_SPEED * player.homing * dt;
            p.vy += (dy/dist) * PLAYER_BULLET_SPEED * player.homing * dt;
            // Cap speed
            const speed = Math.sqrt(p.vx**2 + p.vy**2);
            p.vx = (p.vx/speed) * PLAYER_BULLET_SPEED;
            p.vy = (p.vy/speed) * PLAYER_BULLET_SPEED;
        }

        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.life -= dt;

        // Bounce logic
        if (p.bounces && p.bounces > 0) {
            if (p.x < 0 || p.x > canvas.width) {
                p.vx *= -1;
                p.bounces--;
                p.x = Math.max(0, Math.min(canvas.width, p.x));
            }
            if (p.y < 0 || p.y > canvas.height) {
                p.vy *= -1;
                p.bounces--;
                p.y = Math.max(0, Math.min(canvas.height, p.y));
            }
        }
        
        // Check collision with boss
        if (boss && boss.health > 0 && boss.state !== 'DYING') {
            const dx = (boss.x + boss.width/2) - p.x;
            const dy = (boss.y + boss.height/2) - p.y;
            const dist = Math.sqrt(dx*dx + dy*dy);
            if (dist < p.radius + boss.width/2) {
                let dmg = player.damage * (p.damageScale || 1);
                
                if (player.sharpShooter) {
                    if (dist > 300) dmg *= 1.5;
                }

                if (player.crit && Math.random() < player.crit) {
                    dmg *= 3;
                    spawnParticles(p.x, p.y, '#fff', 20);
                }
                
                bossTakeDamage(boss, dmg);
                
                if (player.lifesteal && Math.random() < player.lifesteal) {
                    if (player.health < player.maxHealth) {
                        player.health++;
                        updateHealthUI();
                    }
                }

                if (player.explosive) {
                    explosions.push({ x: p.x, y: p.y, radius: 0, maxRadius: 80, life: 0.4, color: '#ff4757' });
                    bossTakeDamage(boss, player.damage * 0.5);
                    setShake(5, 0.1);
                }

                if (player.splitting && !p.isSplit) {
                    for (let i = -1; i <= 1; i++) {
                        const baseAngle = Math.atan2(p.vy, p.vx);
                        const angle = baseAngle + i * 0.5;
                        player.bullets.push({
                            x: p.x, y: p.y,
                            vx: Math.cos(angle) * PLAYER_BULLET_SPEED * 0.7,
                            vy: Math.sin(angle) * PLAYER_BULLET_SPEED * 0.7,
                            radius: p.radius * 0.75,
                            life: p.life * 0.8,
                            pierce: 0,
                            damageScale: p.damageScale * 0.5,
                            isSplit: true
                        });
                    }
                }

                if (p.pierce && p.pierce > 0) {
                    p.pierce--;
                } else {
                    return false;
                }
            }
        }

        // Check collision with room enemies
        for (let i = 0; i < enemies.length; i++) {
            const e = enemies[i];
            if (e.health <= 0) continue;
            const edx = (e.x + e.width / 2) - p.x;
            const edy = (e.y + e.height / 2) - p.y;
            const distToEnemy = Math.hypot(edx, edy);

            // Orbital Shield Check
            if (e.type === 'ORBITAL' && e.shields) {
                let hitShield = false;
                const bulletAngle = Math.atan2(p.y - (e.y + e.height / 2), p.x - (e.x + e.width / 2));
                for (let sIdx = 0; sIdx < e.shields.length; sIdx++) {
                    const sh = e.shields[sIdx];
                    if (sh.hp <= 0) continue;
                    const shAngle = (e.shieldAngle || 0) + (sIdx * Math.PI * 2 / 3);
                    let diff = Math.abs(bulletAngle - shAngle);
                    while (diff > Math.PI) diff -= Math.PI * 2;
                    diff = Math.abs(diff);
                    if (diff < 0.55 && distToEnemy < e.width * 0.95) {
                        sh.hp -= player.damage * (p.damageScale || 1);
                        spawnParticles(p.x, p.y, '#00d2ff', 10);
                        sfx.click();
                        hitShield = true;
                        return false;
                    }
                }
            }

            if (distToEnemy < p.radius + e.width / 2) {
                let dmg = player.damage * (p.damageScale || 1);
                if (player.crit && Math.random() < player.crit) dmg *= 2.5;
                e.health -= dmg;
                e.hitTimer = 0.15;
                spawnParticles(p.x, p.y, e.color, 8);
                if (player.explosive) {
                    explosions.push({ x: p.x, y: p.y, radius: 0, maxRadius: 60, life: 0.3, color: '#ff4757' });
                }
                return false;
            }
        }
        
        return p.life > 0 && p.x > -100 && p.x < canvas.width + 100 && p.y > -100 && p.y < canvas.height + 100;
    });

    // --- 1. UPDATE PLATFORM POSITIONS & ROTATION ---
    worldObjects.forEach(obj => {
        // Initialize lerp progress if missing
        if (obj.currentLerp === undefined) obj.currentLerp = 0;

        if (obj.channel !== undefined) {
            const isActive = !!channelStates[obj.channel];
            const target = isActive ? 1 : 0;
            // Smooth transition for channel-linked objects (speed 5.0)
            const speed = 5.0 * dt;
            if (obj.currentLerp < target) obj.currentLerp = Math.min(target, obj.currentLerp + speed);
            else if (obj.currentLerp > target) obj.currentLerp = Math.max(target, obj.currentLerp - speed);
        } else {
            // Default oscillation for non-channel moving objects
            obj.currentLerp = (Math.sin(gameTime * (obj.moveSpeed || 1)) + 1) / 2;
        }

        if (obj.isMoving) {
            obj.oldX = obj.currentX || obj.x;
            obj.oldY = obj.currentY || obj.y;
            obj.currentX = obj.x + (obj.tx - obj.x) * obj.currentLerp;
            obj.currentY = obj.y + (obj.ty - obj.y) * obj.currentLerp;
        } else {
            obj.currentX = obj.x;
            obj.currentY = obj.y;
        }

        if (obj.isSpinning) {
            // If channel linked, spin speed is modulated by lerp (or just on/off)
            const multiplier = (obj.channel !== undefined) ? obj.currentLerp : 1;
            obj.currentAngle = (obj.currentAngle || 0) + (obj.spinSpeed || 0) * dt * multiplier;
        } else {
            obj.currentAngle = obj.angle || 0;
        }
    });

    // Update Particles
    particles = particles.filter(p => {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.life -= dt;
        return p.life > 0;
    });

    // Update XP Orbs
    xpOrbs = xpOrbs.filter(orb => {
        orb.homingDelay -= dt;
        
        if (orb.homingDelay <= 0) {
            // Home towards player
            const dx = (player.x + player.width/2) - orb.x;
            const dy = (player.y + player.height/2) - orb.y;
            const dist = Math.sqrt(dx*dx + dy*dy);
            
            if (dist < player.radius + 15) {
                // Collect Coin
                const coinGain = Math.max(1, Math.round((orb.value || 1) * 2));
                playerCoins += coinGain;
                sfx.click();
                spawnParticles(orb.x, orb.y, '#f1c40f', 6);
                updateHealthUI();
                return false;
            }
            
            // Accelerated homing
            orb.vx += (dx / dist) * 2000 * dt;
            orb.vy += (dy / dist) * 2000 * dt;
            
            // Max speed limit
            let spd = Math.sqrt(orb.vx*orb.vx + orb.vy*orb.vy);
            if (spd > 800) {
                orb.vx = (orb.vx/spd) * 800;
                orb.vy = (orb.vy/spd) * 800;
            }
        } else {
            // Apply gravity and drag while bursting
            orb.vy += 800 * dt; 
            orb.vx *= 0.95;
        }
        
        // Floor collision
        if (orb.y > canvas.height - ARENA_FLOOR) {
            orb.y = canvas.height - ARENA_FLOOR;
            orb.vy *= -0.6;
        }

        orb.x += orb.vx * dt;
        orb.y += orb.vy * dt;
        
        return true;
    });

    // Update Trails
    trails = trails.filter(t => {
        t.life -= dt;
        return t.life > 0;
    });

    // Update Explosions
    explosions = explosions.filter(e => {
        e.life -= dt;
        e.radius = (1 - e.life / 0.4) * e.maxRadius;
        return e.life > 0;
    });

    // Update Shake
    if (shakeTime > 0) {
        shakeTime -= dt;
    } else {
        screenShake = 0;
    }

    // Update Lava
    if (lavaTimer > 0) {
        lavaTimer -= dt;
        if (player.y + player.height >= 370) { // Standing on floor or very close
            playerTakeDamage();
        }
    }
    if (lavaFlash > 0) lavaFlash -= dt;

    if (player.invuln > 0) player.invuln -= dt;
    if (player.fireCooldown > 0) player.fireCooldown -= dt;
    
    if (player.bleedTimer > 0) {
        let prevTick = Math.ceil(player.bleedTimer / 3);
        player.bleedTimer -= dt;
        let currTick = Math.ceil(player.bleedTimer / 3);
        // Will deal damage at 3 secs and 0 secs remaining
        if (currTick < prevTick && currTick >= 0) {
            let tmpInvuln = player.invuln;
            player.invuln = 0; // bypass invuln
            player.health = Math.max(0, player.health - 1);
            player.invuln = tmpInvuln;
            spawnParticles(player.x + player.width/2, player.y + player.height/2, '#ff0000', 10);
            updateHealthUI();
            if (player.health === 0) playerTakeDamage(); // Trigger last stand or death
        }
    }

    // Update Sword & Vampire Claws
    if ((player.weaponType === 'SWORD' || player.weaponType === 'VAMPIRE') && player.isSwinging) {
        player.swingProgress += dt * (1.0 / (PLAYER_FIRE_RATE || 0.4));
        if (player.swingProgress >= 1.0) {
            player.isSwinging = false;
            player.swingProgress = 0;
        }

        // Sword / Claws Collision
        if (boss && boss.health > 0 && !player.swingHasHit) {
            const dx = (boss.x + boss.width/2) - (player.x + player.width/2);
            const dy = (boss.y + boss.height/2) - (player.y + player.height/2);
            const dist = Math.sqrt(dx*dx + dy*dy);
            const reach = (player.swordLength || 70) * (player.multishot > 1 ? 1.2 : 1);
            
            if (dist < reach + boss.width/2) {
                const targetAng = Math.atan2(dy, dx);
                const mouseDx = mouseX - (player.x + player.width/2);
                const mouseDy = mouseY - (player.y + player.height/2);
                const mouseAng = Math.atan2(mouseDy, mouseDx);
                let diff = Math.abs(targetAng - mouseAng);
                while (diff > Math.PI) diff -= Math.PI * 2;
                diff = Math.abs(diff);

                const cone = 1.2 + (player.multishot - 1) * 0.5;
                if (diff < cone || player.whirlwind || player.weaponType === 'VAMPIRE') {
                    let dmg = player.damage * (1 + (player.currentSwingCharge || 0) * 2);
                    if (player.sharpShooter && dist > 300) dmg *= 1.5;
                    
                    if (player.crit && Math.random() < player.crit) {
                        dmg *= 3;
                        spawnParticles(boss.x + boss.width/2, boss.y + boss.height/2, '#fff', 20);
                    }

                    bossTakeDamage(boss, dmg);
                    player.swingHasHit = true;

                    if (player.weaponType === 'VAMPIRE' || (player.lifesteal && Math.random() < player.lifesteal)) {
                        if (player.health < player.maxHealth) {
                            player.health++;
                            updateHealthUI();
                            spawnParticles(player.x + player.width/2, player.y + player.height/2, '#ff4757', 12);
                        }
                    }

                    if (player.frostRounds) {
                        boss.slowTimer = Math.min(2.0, (boss.slowTimer || 0) + 0.4);
                    }

                    if (player.explosive) {
                        explosions.push({ x: boss.x + boss.width/2, y: boss.y + boss.height/2, radius: 0, maxRadius: 100, life: 0.4, color: '#ff4757' });
                        bossTakeDamage(boss, player.damage * 0.5);
                        setShake(5, 0.1);
                    }

                    if (player.homing) {
                        player.velX += Math.cos(targetAng) * 400;
                        player.velY += Math.sin(targetAng) * 400;
                    }
                }
            }
        }

        // Sword / Claws Collision with Room Enemies
        enemies.forEach(e => {
            if (e.health <= 0 || e.hitTimer > 0) return;
            const edx = (e.x + e.width/2) - (player.x + player.width/2);
            const edy = (e.y + e.height/2) - (player.y + player.height/2);
            const edist = Math.sqrt(edx*edx + edy*edy);
            const reach = (player.swordLength || 70) * (player.multishot > 1 ? 1.2 : 1);
            
            if (edist < reach + e.width/2) {
                const targetAng = Math.atan2(edy, edx);
                const mouseDx = mouseX - (player.x + player.width/2);
                const mouseDy = mouseY - (player.y + player.height/2);
                const mouseAng = Math.atan2(mouseDy, mouseDx);
                let diff = Math.abs(targetAng - mouseAng);
                while (diff > Math.PI) diff -= Math.PI * 2;
                diff = Math.abs(diff);

                const cone = 1.2 + (player.multishot - 1) * 0.5;
                if (diff < cone || player.whirlwind || player.weaponType === 'VAMPIRE') {
                    let dmg = player.damage * (1 + (player.currentSwingCharge || 0) * 2);
                    if (player.crit && Math.random() < player.crit) dmg *= 2.5;
                    e.health -= dmg;
                    e.hitTimer = 0.15;
                    spawnParticles(e.x + e.width/2, e.y + e.height/2, e.color, 10);
                    sfx.click();
                    if ((player.weaponType === 'VAMPIRE' || (player.lifesteal && Math.random() < player.lifesteal)) && player.health < player.maxHealth) {
                        player.health++;
                        updateHealthUI();
                        spawnParticles(player.x + player.width/2, player.y + player.height/2, '#ff4757', 12);
                    }
                }
            }
        });

        // Sword / Claws Collision with Boss Minions
        if (boss && boss.minions) {
            boss.minions.forEach(m => {
                if (m.health <= 0) return;
                const mdx = (m.x + m.width/2) - (player.x + player.width/2);
                const mdy = (m.y + m.height/2) - (player.y + player.height/2);
                const mdist = Math.sqrt(mdx*mdx + mdy*mdy);
                const reach = (player.swordLength || 70) * (player.multishot > 1 ? 1.2 : 1);
                if (mdist < reach + m.width/2) {
                    m.health = 0;
                    spawnParticles(m.x + m.width/2, m.y + m.height/2, m.color, 10);
                    if (player.weaponType === 'VAMPIRE' && player.health < player.maxHealth) {
                        player.health++;
                        updateHealthUI();
                        spawnParticles(player.x + player.width/2, player.y + player.height/2, '#ff4757', 12);
                    }
                }
            });
        }
    }

    // Update Necromancer Skeleton Minions
    if (player.skeletons && player.skeletons.length > 0) {
        player.skeletons = player.skeletons.filter(s => {
            s.life -= dt;
            if (s.life <= 0 || s.health <= 0) {
                spawnParticles(s.x + s.width/2, s.y + s.height/2, '#a29bfe', 10);
                return false;
            }

            s.vy = (s.vy || 0) + 900 * dt;
            s.y += s.vy * dt;

            // Platform collision
            worldObjects.forEach(obj => {
                if (obj.type === 'PLATFORM') {
                    if (s.x + s.width > obj.currentX && s.x < obj.currentX + obj.width) {
                        if (s.vy >= 0 && s.y + s.height >= obj.currentY && s.y + s.height - s.vy * dt <= obj.currentY + 16) {
                            s.y = obj.currentY - s.height;
                            s.vy = 0;
                        }
                    }
                }
            });

            // Target nearest enemy or boss
            let target = null;
            let minD = 999999;
            if (boss && boss.health > 0) {
                const bd = Math.hypot((boss.x + boss.width/2) - (s.x + s.width/2), (boss.y + boss.height/2) - (s.y + s.height/2));
                if (bd < minD) { minD = bd; target = boss; }
            }
            enemies.forEach(e => {
                if (e.health > 0) {
                    const ed = Math.hypot((e.x + e.width/2) - (s.x + s.width/2), (e.y + e.height/2) - (s.y + s.height/2));
                    if (ed < minD) { minD = ed; target = e; }
                }
            });

            if (target) {
                const targetX = target.x + target.width/2;
                const dir = Math.sign(targetX - (s.x + s.width/2));
                s.vx = dir * 160;
                s.x += s.vx * dt;

                if (!s.attackTimer) s.attackTimer = 0;
                s.attackTimer -= dt;
                if (minD < 50 && s.attackTimer <= 0) {
                    s.attackTimer = 0.5;
                    const dmg = player.damage * 1.5;
                    if (target === boss) {
                        bossTakeDamage(boss, dmg);
                    } else {
                        target.health -= dmg;
                        target.hitTimer = 0.15;
                    }
                    spawnParticles(target.x + target.width/2, target.y + target.height/2, '#a29bfe', 12);
                    sfx.click();
                }
            } else {
                s.vx = 0;
            }

            return true;
        });
    }

    // Berserker Logic
    let fireRateMod = 1.0;
    if (player.berserker) {
        fireRateMod = 0.5 + (player.health / player.maxHealth) * 0.5;
    }

    // Drone Update
    if (player.drones && player.drones.length > 0) {
        player.drones.forEach(d => {
            if (d.mk2) {
                // Free flying drone logic
                if (!d.vx) d.vx = 0;
                if (!d.vy) d.vy = 0;
                if (!d.targetX || Math.random() < 0.05) {
                    d.targetX = player.x + (Math.random() - 0.5) * 300;
                    d.targetY = player.y + (Math.random() - 0.5) * 200 - 100;
                }
                const dx = d.targetX - d.x;
                const dy = d.targetY - d.y;
                d.vx += dx * dt * 2;
                d.vy += dy * dt * 2;
                d.vx *= 0.95; d.vy *= 0.95;
                d.x += d.vx * dt;
                d.y += d.vy * dt;
            } else {
                d.angle += dt * 2;
                d.x = player.x + player.width/2 + Math.cos(d.angle) * 60;
                d.y = player.y + player.height/2 + Math.sin(d.angle) * 60;
            }
            d.fireCooldown -= dt;
            if (d.fireCooldown <= 0 && boss && boss.health > 0) {
                const dx = (boss.x + boss.width/2) - d.x;
                const dy = (boss.y + boss.height/2) - d.y;
                const ang = Math.atan2(dy, dx);
                if (d.mk2) {
                    player.bullets.push({x: d.x, y: d.y, vx: Math.cos(ang-0.1) * PLAYER_BULLET_SPEED, vy: Math.sin(ang-0.1) * PLAYER_BULLET_SPEED, radius: 4, life: 2, damageScale: 0.3});
                    player.bullets.push({x: d.x, y: d.y, vx: Math.cos(ang+0.1) * PLAYER_BULLET_SPEED, vy: Math.sin(ang+0.1) * PLAYER_BULLET_SPEED, radius: 4, life: 2, damageScale: 0.3});
                    d.fireCooldown = 0.3;
                } else {
                    player.bullets.push({x: d.x, y: d.y, vx: Math.cos(ang) * PLAYER_BULLET_SPEED, vy: Math.sin(ang) * PLAYER_BULLET_SPEED, radius: 4, life: 2, damageScale: 0.3});
                    d.fireCooldown = 0.5;
                }
            }
        });
    }

    // Glitch Class Mechanic - Every 10s, randomize player stats, weapon, and bought cards!
    if (player.isGlitch && gameState === 'PLAYING') {
        player.glitchTimer = (player.glitchTimer || 10.0) - dt;
        if (player.glitchTimer <= 0) {
            player.glitchTimer = 10.0;
            const availableWeapons = ['GUN', 'SWORD', 'BOOMERANG', 'GRENADE', 'WAND', 'SPEEDSTER', 'NECROMANCER', 'VAMPIRE', 'AEGIS', 'HYPNOTIST'];
            const randomWeapon = availableWeapons[Math.floor(Math.random() * availableWeapons.length)];
            player.weaponType = randomWeapon;
            player.damage = Math.floor(10 + Math.random() * 45);
            playerMoveSpeed = Math.floor(200 + Math.random() * 250);
            PLAYER_FIRE_RATE = 0.15 + Math.random() * 0.45;
            player.crit = Math.random() * 0.4;
            player.multishot = 1 + Math.floor(Math.random() * 3);

            const numUpgrades = 1 + Math.floor(Math.random() * 3);
            for (let i = 0; i < numUpgrades; i++) {
                const randomUpgrade = ALL_UPGRADES[Math.floor(Math.random() * ALL_UPGRADES.length)];
                if (randomUpgrade && randomUpgrade.run) randomUpgrade.run();
            }

            sfx.bossExplode();
            setShake(15, 0.35);
            spawnParticles(player.x + player.width/2, player.y + player.height/2, '#00ffcc', 40);
            roomTransition.bannerText = "👾 GLITCH RANDOMIZED!";
            roomTransition.bannerSubtext = `NEW WEAPON: ${randomWeapon} | DMG: ${player.damage}`;
            roomTransition.active = true;
            roomTransition.phase = 'IN';
            roomTransition.progress = 0.5;
            setTimeout(() => { if (roomTransition.phase === 'IN') roomTransition.active = false; }, 1500);
        }
    }

    // Aegis Class Mechanic - Shielding, projectile & mob catching, and catapult launching
    if (player.weaponType === 'AEGIS') {
        const isHoldingShield = (touchKeys.interact || isMouseDown || isShootKeyDown) && gameState === 'PLAYING' && !dialogueActive;
        player.isShielding = isHoldingShield;

        if (!player.heldProjectiles) player.heldProjectiles = [];
        if (!player.heldMobs) player.heldMobs = [];

        if (player.isShielding) {
            const aimAngle = Math.atan2(mouseY - (player.y + player.height/2), mouseX - (player.x + player.width/2));
            const shieldCenterX = player.x + player.width/2 + Math.cos(aimAngle) * 45;
            const shieldCenterY = player.y + player.height/2 + Math.sin(aimAngle) * 45;

            enemyProjectiles = enemyProjectiles.filter(p => {
                const dist = Math.hypot(p.x - shieldCenterX, p.y - shieldCenterY);
                if (dist < 45) {
                    player.heldProjectiles.push({ color: p.color || '#ff0055', radius: p.radius || 6 });
                    spawnParticles(p.x, p.y, '#f1c40f', 8);
                    sfx.click();
                    return false;
                }
                return true;
            });

            enemies.forEach(e => {
                if (e.health > 0 && !e.caughtInShield) {
                    const edx = (e.x + e.width/2) - shieldCenterX;
                    const edy = (e.y + e.height/2) - shieldCenterY;
                    if (Math.hypot(edx, edy) < 45) {
                        e.caughtInShield = true;
                        e.health = 0;
                        player.heldMobs.push({ type: e.type, color: e.color || '#e74c3c', width: e.width || 30, height: e.height || 30 });
                        spawnParticles(e.x + e.width/2, e.y + e.height/2, '#f1c40f', 15);
                        sfx.click();
                    }
                }
            });
        } else if (player.heldProjectiles.length > 0 || player.heldMobs.length > 0) {
            const aimAngle = Math.atan2(mouseY - (player.y + player.height/2), mouseX - (player.x + player.width/2));

            player.heldProjectiles.forEach(hp => {
                const spread = (Math.random() - 0.5) * 0.3;
                player.bullets.push({
                    x: player.x + player.width/2,
                    y: player.y + player.height/2,
                    vx: Math.cos(aimAngle + spread) * 900,
                    vy: Math.sin(aimAngle + spread) * 900,
                    radius: hp.radius * 1.5,
                    life: 2.5,
                    color: '#f1c40f',
                    damageScale: 2.5
                });
            });
            player.heldProjectiles = [];

            if (!player.launchedMobs) player.launchedMobs = [];
            player.heldMobs.forEach(hm => {
                player.launchedMobs.push({
                    x: player.x + player.width/2,
                    y: player.y + player.height/2,
                    vx: Math.cos(aimAngle + (Math.random() - 0.5) * 0.2) * 800,
                    vy: Math.sin(aimAngle + (Math.random() - 0.5) * 0.2) * 800,
                    width: hm.width,
                    height: hm.height,
                    color: hm.color,
                    life: 3.0
                });
            });
            player.heldMobs = [];

            sfx.shoot();
            setShake(10, 0.2);
        }

        if (player.launchedMobs && player.launchedMobs.length > 0) {
            player.launchedMobs = player.launchedMobs.filter(lm => {
                lm.x += lm.vx * dt;
                lm.y += lm.vy * dt;
                lm.life -= dt;

                let hitWall = false;
                if (lm.x <= 50 || lm.x + lm.width >= canvas.width - 50 || lm.y <= 50 || lm.y + lm.height >= canvas.height - 50) {
                    hitWall = true;
                }
                worldObjects.forEach(w => {
                    if (w.type === 'PLATFORM' && lm.x + lm.width > w.currentX && lm.x < w.currentX + w.width && lm.y + lm.height > w.currentY && lm.y < w.currentY + w.height) {
                        hitWall = true;
                    }
                });

                if (hitWall) {
                    spawnParticles(lm.x, lm.y, lm.color, 25);
                    setShake(8, 0.15);
                    sfx.bossExplode();

                    if (boss && boss.health > 0) {
                        if (Math.hypot((boss.x + boss.width/2) - lm.x, (boss.y + boss.height/2) - lm.y) < 100) {
                            bossTakeDamage(boss, 75);
                        }
                    }
                    enemies.forEach(e => {
                        if (e.health > 0 && Math.hypot((e.x + e.width/2) - lm.x, (e.y + e.height/2) - lm.y) < 100) {
                            e.health -= 60;
                            e.hitTimer = 0.2;
                        }
                    });
                    return false;
                }

                if (boss && boss.health > 0 && boss.state !== 'DYING') {
                    if (Math.hypot((boss.x + boss.width/2) - lm.x, (boss.y + boss.height/2) - lm.y) < lm.width/2 + boss.width/2) {
                        bossTakeDamage(boss, 90);
                        spawnParticles(lm.x, lm.y, '#f1c40f', 30);
                        sfx.bossExplode();
                        return false;
                    }
                }

                return lm.life > 0;
            });
        }
    }

    const isFiring = (touchKeys.interact || isMouseDown || isShootKeyDown) && gameState === 'PLAYING' && !dialogueActive;

    if (player.hasChargeShot) {
        if (isFiring && player.health > 0) {
            player.isCharging = true;
            player.chargeTime = Math.min(2.0, player.chargeTime + dt * (player.chargeSpeed || 1.0));
        } else {
            if (player.isCharging && player.chargeTime > 0.2) {
                shoot(player.chargeTime);
            }
            player.isCharging = false;
            player.chargeTime = 0;
        }
    } else if (isFiring && player.fireCooldown <= 0 && gameState === 'PLAYING' && !dialogueActive) {
        shoot();
        player.fireCooldown = PLAYER_FIRE_RATE * fireRateMod;
    }

    // --- 2. TIMER ---
    if (!timerRunning && !timerFinished) {
        if (keys[controls.jump] || keys[controls.left] || keys[controls.right] || touchKeys.jump || touchKeys.left || touchKeys.right) {
            startTime = Date.now();
            timerRunning = true;
        }
    }
    if (timerRunning) {
        elapsedTime = Date.now() - startTime;
        document.getElementById('timer-display').innerText = formatTime(elapsedTime);
    }

    // --- 3. INPUTS & PHYSICS ---
    currentInteractable = null;
    const prompt = document.getElementById('interaction-prompt');
    if (!dialogueActive) prompt.style.display = 'none';

    if (dialogueActive) {
        // Find the NPC we were talking to to keep position updated
        worldObjects.forEach(obj => {
            if (obj.type === 'NPC') {
                const dx = (player.x + player.width/2) - (obj.currentX + obj.width/2);
                const dy = (player.y + player.height/2) - (obj.currentY + obj.height/2);
                const dist = Math.sqrt(dx*dx + dy*dy);
                if (dist < 120) currentInteractable = obj; 
            }
        });

        if (currentInteractable) {
            prompt.style.display = 'block';
            prompt.style.left = (currentInteractable.currentX + currentInteractable.width / 2) + 'px';
            prompt.style.top = (currentInteractable.currentY - 30) - (prompt.offsetHeight/2) + 'px';
        }

        // Pause movement and timer when talking
        player.velX = 0;
    } else {
        let interactionCandidate = null;
        let interactionType = "TALK";

        worldObjects.forEach(obj => {
            const isNPC = obj.type === 'NPC';
            const isMannequin = obj.type === 'MANNEQUIN';
            const isLever = obj.type === 'LEVER';
            const isButton = obj.type === 'BUTTON';
            
            if (isNPC || isMannequin || isLever || isButton) {
                const ox = (obj.currentX !== undefined) ? obj.currentX : obj.x;
                const oy = (obj.currentY !== undefined) ? obj.currentY : obj.y;
                const dx = (player.x + player.width/2) - (ox + obj.width/2);
                const dy = (player.y + player.height/2) - (oy + obj.height/2);
                const dist = Math.sqrt(dx*dx + dy*dy);
                
                if (dist < 100) {
                    if (!interactionCandidate || dist < interactionCandidate.dist) {
                        interactionCandidate = { obj, dist };
                        if (isMannequin) interactionType = `EQUIP ${obj.className.toUpperCase()} (${obj.weaponName})`;
                        else if (isNPC) interactionType = obj.isCharlie ? "CHARLIE'S SHOP 🐔" : "TALK";
                        else if (isLever) interactionType = channelStates[obj.channel] ? "FLIP OFF" : "FLIP ON";
                        else if (isButton) interactionType = "PUSH";
                    }
                }
            }
        });

        const mobileBtn = document.getElementById('mobile-interact-btn');
        if (dialogueActive) {
            if (mobileBtn) {
                mobileBtn.style.display = 'block';
                mobileBtn.innerText = '❌ CLOSE';
            }
        }

        if (interactionCandidate) {
            currentInteractable = interactionCandidate.obj;
            prompt.style.display = 'block';
            const rawKey = controls.interact || 'E';
            const keyName = rawKey.replace('Key', '').replace('Digit', '');
            prompt.innerText = `[${keyName}] ${interactionType}`;

            prompt.style.left = (currentInteractable.currentX + currentInteractable.width / 2) + 'px';
            prompt.style.top = (currentInteractable.currentY - 30) + 'px';
            prompt.style.maxWidth = '200px';

            if (mobileBtn) {
                mobileBtn.style.display = 'block';
                if (currentInteractable.type === 'MANNEQUIN') mobileBtn.innerText = `🛡️ EQUIP ${currentInteractable.className.toUpperCase()}`;
                else if (currentInteractable.isCharlie) mobileBtn.innerText = '🐔 CHARLIE';
                else if (currentInteractable.type === 'NPC') mobileBtn.innerText = '💬 TALK';
                else mobileBtn.innerText = '⚙️ USE';
            }
        } else {
            currentInteractable = null;
            if (mobileBtn && !dialogueActive) mobileBtn.style.display = 'none';
        }
    }

        if ((keys[controls.jump] || touchKeys.jump) && player.coyoteCounter > 0) {
            player.velY = jumpForce;
            player.jumping = true;
            player.coyoteCounter = 0; 
            sfx.jump();
        }
        
        player.coyoteCounter -= dt;
        
        if (player.isDashing) {
            player.dashTimer -= dt;
            player.velX = player.dashVx;
            player.velY = player.dashVy;

            if (Math.random() < 0.7) {
                spawnParticles(player.x + player.width/2, player.y + player.height/2, '#00ffff', 2);
                addTrail(player.x, player.y, player.width, player.height, '#00ffff');
            }

            player.dashHitTargets = player.dashHitTargets || [];

            // Impact with Boss
            if (boss && boss.health > 0 && boss.state !== 'DYING' && !player.dashHitTargets.includes(boss)) {
                const pdx = (player.x + player.width/2) - (boss.x + boss.width/2);
                const pdy = (player.y + player.height/2) - (boss.y + boss.height/2);
                if (Math.hypot(pdx, pdy) < (player.width + boss.width)/1.8) {
                    let dmg = player.damage;
                    if (player.crit && Math.random() < player.crit) dmg *= 2.5;
                    bossTakeDamage(boss, dmg);
                    player.dashHitTargets.push(boss);
                    sfx.click();
                    setShake(8, 0.15);
                    spawnParticles(boss.x + boss.width/2, boss.y + boss.height/2, '#00ffff', 15);
                    if (player.dashExplosiveTrail) {
                        explosions.push({ x: boss.x + boss.width/2, y: boss.y + boss.height/2, radius: 0, maxRadius: 80, life: 0.3, color: '#00ffff' });
                    }
                }
            }

            // Impact with Room Enemies
            enemies.forEach(e => {
                if (e.health > 0 && !player.dashHitTargets.includes(e)) {
                    const pdx = (player.x + player.width/2) - (e.x + e.width/2);
                    const pdy = (player.y + player.height/2) - (e.y + e.height/2);
                    if (Math.hypot(pdx, pdy) < (player.width + e.width)/1.8) {
                        let dmg = player.damage;
                        if (player.crit && Math.random() < player.crit) dmg *= 2.5;
                        e.health -= dmg;
                        e.hitTimer = 0.2;
                        player.dashHitTargets.push(e);
                        sfx.click();
                        spawnParticles(e.x + e.width/2, e.y + e.height/2, '#00ffff', 12);
                        if (player.dashExplosiveTrail) {
                            explosions.push({ x: e.x + e.width/2, y: e.y + e.height/2, radius: 0, maxRadius: 80, life: 0.3, color: '#00ffff' });
                        }
                    }
                }
            });

            // Impact with Minions
            if (boss && boss.minions) {
                boss.minions.forEach(m => {
                    if (m.health > 0 && !player.dashHitTargets.includes(m)) {
                        const pdx = (player.x + player.width/2) - (m.x + m.width/2);
                        const pdy = (player.y + player.height/2) - (m.y + m.height/2);
                        if (Math.hypot(pdx, pdy) < (player.width + m.width)/1.8) {
                            m.health -= player.damage;
                            m.hitResonance = 0.2;
                            player.dashHitTargets.push(m);
                            spawnParticles(m.x + m.width/2, m.y + m.height/2, '#00ffff', 10);
                        }
                    }
                });
            }

            if (player.dashTimer <= 0) {
                player.isDashing = false;
                player.velX *= 0.3;
                player.velY *= 0.3;
            }
        } else {
            const isOnGround = player.coyoteCounter > 0;
            const accelMult = (player.weaponType === 'SPEEDSTER' && isOnGround) ? 1.30 : 1.0;
            let maxSpeed = playerMoveSpeed;
            if (player.weaponType === 'SPEEDSTER' && isOnGround) {
                maxSpeed *= 1.30;
            }

            if (keys[controls.left] || touchKeys.left) {
                player.velX -= acceleration * accelMult * dt;
                addTrail(player.x, player.y, player.width, player.height, player.color);
            } else if (keys[controls.right] || touchKeys.right) {
                player.velX += acceleration * accelMult * dt;
                addTrail(player.x, player.y, player.width, player.height, player.color);
            } else {
                player.velX *= Math.pow(friction, dt);
            }

            player.velY += gravity * dt;

            if (player.velX > maxSpeed) player.velX = maxSpeed;
            if (player.velX < -maxSpeed) player.velX = -maxSpeed;
        }

    // --- 4. Y-AXIS MOVE & COLLISION ---
    player.y += player.velY * dt; 
    
    worldObjects.forEach(obj => {
        if ((obj.currentAngle || 0) % 360 !== 0) {
            const overlap = getRotatedOverlap(player, obj);
            if (overlap) {
                if (obj.type === 'PLATFORM') {
                    if (obj.isSpinning) {
                        const cx = obj.currentX + obj.width / 2;
                        const cy = obj.currentY + obj.height / 2;
                        const rx = (player.x + player.width / 2) - cx;
                        const ry = (player.y + player.height / 2) - cy;
                        const deltaAngle = (obj.spinSpeed || 0) * dt * (Math.PI / 180);
                        player.x += (rx * Math.cos(deltaAngle) - ry * Math.sin(deltaAngle)) - rx;
                        player.y += (rx * Math.sin(deltaAngle) + ry * Math.cos(deltaAngle)) - ry;
                    }
                    const finalOverlap = getRotatedOverlap(player, obj);
                    if (finalOverlap) {
                        player.x += finalOverlap.x;
                        player.y += finalOverlap.y;
                        if (Math.abs(finalOverlap.y) > Math.abs(finalOverlap.x)) {
                            if (finalOverlap.y < 0) {
                                player.jumping = false;
                                player.coyoteCounter = coyoteTime;
                                player.velY = 0;
                            } else {
                                player.velY = 0;
                            }
                        } else {
                            player.velX = 0;
                        }
                    }
                }
                else if (obj.type === 'SPIKE') respawn();
                else if (obj.type === 'GOAL') nextLevel();
                else if (obj.type === 'PORTAL_SHRINK') setPlayerSize(15);
                else if (obj.type === 'PORTAL_NORMAL') setPlayerSize(30);
                else if (obj.type === 'PORTAL_GROW') setPlayerSize(45);
            }
        } else {
            const physX = obj.currentX;
            const physY = obj.currentY;
            if (player.x < physX + obj.width && player.x + player.width > physX &&
                player.y < physY + obj.height && player.y + player.height > physY) {
                if (obj.type === 'PLATFORM') {
                    if (player.velY >= 0 && (player.y + player.height) - (player.velY * dt) <= physY + 10) { 
                        if (obj.isBlueBounce) {
                            player.velY = -Math.abs(jumpForce * 1.35);
                            player.jumping = true;
                            sfx.jump();
                            spawnParticles(player.x + player.width/2, physY, '#00d2ff', 12);
                        } else {
                            if (player.jumping) {
                                spawnParticles(player.x + player.width/2, physY, '#fff', 5);
                                sfx.land();
                            }
                            player.jumping = false;
                            player.coyoteCounter = coyoteTime;
                            player.velY = 0;
                            player.y = physY - player.height;
                            if (obj.isMoving) player.y += (obj.currentY - obj.oldY);
                        }
                    } 
                    else if (player.velY < 0 && player.y - (player.velY * dt) >= physY + obj.height - 10) {
                        player.velY = 0;
                        player.y = physY + obj.height;
                    }
                } 
                else if (obj.type === 'SPIKE') respawn();
                else if (obj.type === 'GOAL') nextLevel();
                else if (obj.type === 'PORTAL_SHRINK') setPlayerSize(15);
                else if (obj.type === 'PORTAL_NORMAL') setPlayerSize(30);
                else if (obj.type === 'PORTAL_GROW') setPlayerSize(45);
            }
        }
    });

    // --- 5. X-AXIS MOVE & COLLISION ---
    player.x += player.velX * dt;
    
    worldObjects.forEach(obj => {
        if ((obj.currentAngle || 0) % 360 === 0) {
            const physX = obj.currentX;
            const physY = obj.currentY;
            if (obj.isMoving && !player.jumping && 
                player.x < physX + obj.width && player.x + player.width > physX &&
                player.y + player.height >= physY - 5 && player.y + player.height <= physY + 10) {
                player.x += (obj.currentX - obj.oldX);
            }
            if (player.x < physX + obj.width && player.x + player.width > physX &&
                player.y < physY + obj.height && player.y + player.height > physY) {
                if (obj.type === 'PLATFORM') {
                    if (player.y + player.height > physY + 5) {
                        if (player.velX > 0) { player.x = physX - player.width; player.velX = 0; }
                        else if (player.velX < 0) { player.x = physX + obj.width; player.velX = 0; }
                    }
                } else if (obj.type === 'SPIKE') respawn();
                else if (obj.type === 'GOAL') nextLevel();
            }
        }
    });

    // Room Transition Progress Engine
    if (roomTransition.active) {
        roomTransition.progress += dt / roomTransition.duration;
        if (roomTransition.phase === 'OUT' && roomTransition.progress >= 1.0) {
            const maxRooms = getMaxRoomsForFloor(currentFloor);
            if (roomTransition.nextRoomIndex > maxRooms) {
                if (currentFloor === 1) {
                    currentFloor = 2;
                    loadRoom(1, null);
                    roomTransition.phase = 'IN';
                    roomTransition.progress = 0;
                    roomTransition.bannerText = "FLOOR 2: HIGH SECURITY PRISON";
                    roomTransition.bannerSubtext = "15 ROOMS • CHARLIE'S SHOP • BETA CORE BOSS";
                } else if (currentFloor === 2) {
                    currentFloor = 3;
                    loadRoom(1, null);
                    roomTransition.phase = 'IN';
                    roomTransition.progress = 0;
                    roomTransition.bannerText = "FLOOR 3: THE OVERCLOCKED REACTOR 🔥";
                    roomTransition.bannerSubtext = "12 ROOMS • HEAT WAVES • BULLET HELL • GAMMA CORE";
                } else {
                    nextLevel();
                    roomTransition.active = false;
                    roomTransition.phase = 'IDLE';
                    isTransitioningRoom = false;
                }
            } else {
                loadRoom(roomTransition.nextRoomIndex, roomTransition.exitDir);
                roomTransition.phase = 'IN';
                roomTransition.progress = 0;

                const maxForThisFloor = getMaxRoomsForFloor(currentFloor);
                if (currentRoomType === 'STARTER') {
                    roomTransition.bannerText = `FLOOR ${currentFloor} - STARTER ROOM`;
                    roomTransition.bannerSubtext = "SAFE ZONE";
                } else if (currentRoomType === 'MERCHANT') {
                    roomTransition.bannerText = `FLOOR ${currentFloor} - ROOM ${currentRoomIndex}`;
                    roomTransition.bannerSubtext = "CHARLIE'S SHOP 🐔";
                } else if (currentRoomType === 'BOSS') {
                    roomTransition.bannerText = `FLOOR ${currentFloor} - ROOM ${maxForThisFloor}`;
                    roomTransition.bannerSubtext = currentFloor === 1 ? "ALPHA CORE BOSS LAIR 🏆" : (currentFloor === 2 ? "BETA CORE BOSS LAIR 🏆" : "GAMMA CORE BOSS LAIR 🏆");
                } else {
                    roomTransition.bannerText = `FLOOR ${currentFloor} - ROOM ${currentRoomIndex}`;
                    roomTransition.bannerSubtext = currentFloor === 3 ? "OVERCLOCKED REACTOR CELL 🔥" : (currentFloor === 2 ? "HIGH SECURITY PRISON CELL" : "DUNGEON ROOM");
                }
            }
        } else if (roomTransition.phase === 'IN' && roomTransition.progress >= 1.0) {
            roomTransition.active = false;
            roomTransition.phase = 'IDLE';
            roomTransition.progress = 0;
            isTransitioningRoom = false;
        }
    }

    // Entrance Door Closing Logic: Once player steps inward away from entrance door, close the door behind them!
    if (!entranceClosed && entranceDoorDir) {
        let inside = false;
        if (entranceDoorDir === 'left' && player.x > 50) inside = true;
        else if (entranceDoorDir === 'right' && player.x < canvas.width - player.width - 50) inside = true;
        else if (entranceDoorDir === 'top' && player.y > 50) inside = true;
        else if (entranceDoorDir === 'bottom' && player.y < canvas.height - player.height - 50) inside = true;

        if (inside) {
            entranceClosed = true;
            buildRoomBoundaryWalls();
            sfx.land();
            setShake(10, 0.2);
            const er = DOOR_RECTS[entranceDoorDir];
            spawnParticles(er.x + er.width / 2, er.y + er.height / 2, '#3498db', 20);
        }
    }

    // Exit Door Traversal Check: Walking into an active exit door triggers room transition!
    if (!isTransitioningRoom && gameState === 'PLAYING' && !roomTransition.active) {
        Object.keys(roomDoors).forEach(dir => {
            const door = roomDoors[dir];
            if (door.active && (!door.isEntrance || !entranceClosed)) {
                const rect = DOOR_RECTS[dir];
                if (player.x < rect.x + rect.width && player.x + player.width > rect.x &&
                    player.y < rect.y + rect.height && player.y + player.height > rect.y) {
                    
                    triggerRoomTransition(dir, currentRoomIndex + 1);
                }
            }
        });
    }

    // Dynamic Boundary Clamping (Pass-through allowed ONLY where an active open door exists)
    // Left boundary
    if (!roomDoors.left.active || (roomDoors.left.isEntrance && entranceClosed)) {
        if (player.x < 0) { player.x = 0; player.velX = 0; }
    } else {
        if (player.y < DOOR_RECTS.left.y || player.y + player.height > DOOR_RECTS.left.y + DOOR_RECTS.left.height) {
            if (player.x < 0) { player.x = 0; player.velX = 0; }
        }
    }

    // Right boundary
    if (!roomDoors.right.active || (roomDoors.right.isEntrance && entranceClosed)) {
        if (player.x > canvas.width - player.width) { player.x = canvas.width - player.width; player.velX = 0; }
    } else {
        if (player.y < DOOR_RECTS.right.y || player.y + player.height > DOOR_RECTS.right.y + DOOR_RECTS.right.height) {
            if (player.x > canvas.width - player.width) { player.x = canvas.width - player.width; player.velX = 0; }
        }
    }

    // Top boundary
    if (!roomDoors.top.active || (roomDoors.top.isEntrance && entranceClosed)) {
        if (player.y < 0) { player.y = 0; player.velY = 0; }
    } else {
        if (player.x < DOOR_RECTS.top.x || player.x + player.width > DOOR_RECTS.top.x + DOOR_RECTS.top.width) {
            if (player.y < 0) { player.y = 0; player.velY = 0; }
        }
    }

    // Bottom boundary
    if (!roomDoors.bottom.active || (roomDoors.bottom.isEntrance && entranceClosed)) {
        if (player.y > canvas.height - player.height) { player.y = canvas.height - player.height; player.velY = 0; }
    } else {
        if (player.x < DOOR_RECTS.bottom.x || player.x + player.width > DOOR_RECTS.bottom.x + DOOR_RECTS.bottom.width) {
            if (player.y > canvas.height - player.height) { player.y = canvas.height - player.height; player.velY = 0; }
        }
    }

    // Random platforms logic
    randomPlatformTimer -= dt;
    if (randomPlatformTimer <= 0) {
        randomPlatformTimer = 3 + Math.random() * 4; // Spawn every 3-7 seconds
        let breakableCount = worldObjects.filter(o => o.isBreakable && !o.isBroken).length;
        if (breakableCount < 4) { // Max 4 breakable platforms on screen
            let platW = 60 + Math.random() * 40;
            let platX = 150 + Math.random() * (500 - platW);
            let platY = 150 + Math.random() * 150;
            worldObjects.push({
                x: platX, y: platY, width: platW, height: 15,
                type: 'PLATFORM', isBreakable: true, health: 3 // Takes 3 hits to break
            });
            spawnParticles(platX + platW/2, platY + 7, '#3498db', 10);
            sfx.land();
        }
    }

    // Cleanup broken platforms
    worldObjects = worldObjects.filter(obj => !obj.isBroken);

    draw();
    requestAnimationFrame(update);
}

function drawCharlie(ctx, x, y, w, h) {
    ctx.save();
    const bob = Math.sin(gameTime * 6) * 3;
    const cx = x + w / 2;
    const cy = y + h / 2 + bob;

    // Shadow
    ctx.fillStyle = "rgba(0,0,0,0.3)";
    ctx.beginPath();
    ctx.ellipse(cx, y + h + 2, w * 0.4, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Body (White fluffy oval)
    ctx.fillStyle = "#ffffff";
    ctx.shadowBlur = 10;
    ctx.shadowColor = "#f1c40f";
    ctx.beginPath();
    ctx.ellipse(cx, cy, w * 0.45, h * 0.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    // Wing
    ctx.fillStyle = "#f5f6fa";
    ctx.beginPath();
    ctx.ellipse(cx - 5, cy + 2, w * 0.25, h * 0.2, -0.2, 0, Math.PI * 2);
    ctx.fill();

    // Red Comb on head
    ctx.fillStyle = "#e74c3c";
    ctx.beginPath();
    ctx.arc(cx - 4, cy - h * 0.38, 5, 0, Math.PI * 2);
    ctx.arc(cx, cy - h * 0.42, 6, 0, Math.PI * 2);
    ctx.arc(cx + 4, cy - h * 0.38, 5, 0, Math.PI * 2);
    ctx.fill();

    // Yellow Beak
    ctx.fillStyle = "#f1c40f";
    ctx.beginPath();
    ctx.moveTo(cx + 8, cy - h * 0.1);
    ctx.lineTo(cx + 18, cy - h * 0.05);
    ctx.lineTo(cx + 8, cy);
    ctx.closePath();
    ctx.fill();

    // Eye
    ctx.fillStyle = "#2c3e50";
    ctx.beginPath();
    ctx.arc(cx + 4, cy - h * 0.15, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(cx + 5, cy - h * 0.17, 1, 0, Math.PI * 2);
    ctx.fill();

    // Cute Merchant Apron
    ctx.fillStyle = "#e67e22";
    ctx.fillRect(cx - 10, cy + 5, 20, 10);

    // Label ABOVE Charlie
    ctx.fillStyle = "#f1c40f";
    ctx.font = "bold 12px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("Charlie 🐔", cx, cy - h * 0.55);

    ctx.restore();
}

function drawDoors() {
    Object.keys(roomDoors).forEach(dir => {
        const door = roomDoors[dir];
        const rect = DOOR_RECTS[dir];
        ctx.save();

        if (door.active) {
            if (door.isEntrance && !entranceClosed) {
                // Entrance door before closing: glowing blue doorway
                ctx.fillStyle = "rgba(52, 152, 219, 0.4)";
                ctx.shadowBlur = 20;
                ctx.shadowColor = "#3498db";
                ctx.fillRect(rect.x, rect.y, rect.width, rect.height);

                ctx.strokeStyle = "#3498db";
                ctx.lineWidth = 3;
                ctx.strokeRect(rect.x, rect.y, rect.width, rect.height);

                ctx.fillStyle = "#3498db";
                ctx.font = "bold 10px monospace";
                ctx.textAlign = "center";
                if (dir === 'left') ctx.fillText("ENTRANCE", rect.x + 35, rect.y - 8);
                else if (dir === 'right') ctx.fillText("ENTRANCE", rect.x - 20, rect.y - 8);
                else if (dir === 'top') ctx.fillText("ENTRANCE", rect.x + 50, rect.y + 35);
                else if (dir === 'bottom') ctx.fillText("ENTRANCE", rect.x + 50, rect.y - 8);
            } else if (door.isEntrance && entranceClosed) {
                // Entrance door slammed shut
                ctx.fillStyle = "#1e272e";
                ctx.fillRect(rect.x, rect.y, rect.width, rect.height);

                ctx.strokeStyle = "#ff4757";
                ctx.lineWidth = 3;
                ctx.strokeRect(rect.x, rect.y, rect.width, rect.height);

                ctx.beginPath();
                ctx.moveTo(rect.x, rect.y);
                ctx.lineTo(rect.x + rect.width, rect.y + rect.height);
                ctx.moveTo(rect.x + rect.width, rect.y);
                ctx.lineTo(rect.x, rect.y + rect.height);
                ctx.stroke();
            } else if (door.isLocked) {
                // Locked EXIT door until room enemies cleared!
                ctx.fillStyle = "rgba(231, 76, 60, 0.4)";
                ctx.shadowBlur = 20;
                ctx.shadowColor = "#e74c3c";
                ctx.fillRect(rect.x, rect.y, rect.width, rect.height);

                ctx.strokeStyle = "#e74c3c";
                ctx.lineWidth = 3;
                ctx.strokeRect(rect.x, rect.y, rect.width, rect.height);

                ctx.fillStyle = "#ff4757";
                ctx.font = "bold 11px monospace";
                ctx.textAlign = "center";
                if (dir === 'left') ctx.fillText("🔒 LOCKED", rect.x + 35, rect.y + 60);
                else if (dir === 'right') ctx.fillText("🔒 LOCKED", rect.x - 20, rect.y + 60);
                else if (dir === 'top') ctx.fillText("🔒 LOCKED", rect.x + 50, rect.y + 35);
                else if (dir === 'bottom') ctx.fillText("🔒 LOCKED", rect.x + 50, rect.y - 12);
            } else {
                // Active EXIT door: vibrant glowing doorway!
                ctx.fillStyle = "rgba(241, 196, 15, 0.5)";
                ctx.shadowBlur = 25;
                ctx.shadowColor = "#f1c40f";
                ctx.fillRect(rect.x, rect.y, rect.width, rect.height);

                ctx.strokeStyle = "#f1c40f";
                ctx.lineWidth = 4;
                ctx.strokeRect(rect.x, rect.y, rect.width, rect.height);

                ctx.fillStyle = "#fff";
                ctx.font = "bold 11px monospace";
                ctx.textAlign = "center";
                if (dir === 'left') ctx.fillText("EXIT 🚪", rect.x + 40, rect.y + 60);
                else if (dir === 'right') ctx.fillText("EXIT 🚪", rect.x - 20, rect.y + 60);
                else if (dir === 'top') ctx.fillText("EXIT 🚪", rect.x + 50, rect.y + 35);
                else if (dir === 'bottom') ctx.fillText("EXIT 🚪", rect.x + 50, rect.y - 12);
            }
        }
        ctx.restore();
    });
}

// 7. DRAWING FUNCTION
function draw() {
    ctx.save();
    
    // Background Grid
    ctx.fillStyle = currentFloor === 3 ? "#0f0206" : "#111";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Draw Room Exit/Entrance Doors
    drawDoors();

    // Lava Floor
    if (lavaTimer > 0) {
        ctx.fillStyle = '#ff4757';
        ctx.globalAlpha = 0.3 + Math.sin(gameTime * 10) * 0.2;
        ctx.fillRect(0, 380, canvas.width, 20);
        
        ctx.shadowBlur = 40;
        ctx.shadowColor = '#ff4757';
        ctx.fillRect(0, 375, canvas.width, 5);
        ctx.globalAlpha = 1;
        ctx.shadowBlur = 0;
    } else if (lavaFlash > 0) {
        ctx.fillStyle = '#ff4757';
        ctx.globalAlpha = 0.1 * (Math.floor(gameTime * 10) % 2);
        ctx.fillRect(0, 380, canvas.width, 20);
        ctx.globalAlpha = 1;
    }
    
    // Grid rendering with Floor 3 pulsing and heat wave warp
    if (currentFloor === 3) {
        ctx.strokeStyle = isHeatWaveActive ? "rgba(255, 0, 255, 0.4)" : "rgba(255, 0, 85, 0.18)";
        ctx.lineWidth = isHeatWaveActive ? 2 : 1;
        ctx.shadowBlur = isHeatWaveActive ? 15 : 0;
        ctx.shadowColor = '#ff0055';
    } else {
        ctx.strokeStyle = "rgba(255, 255, 255, 0.03)";
        ctx.lineWidth = 1;
        ctx.shadowBlur = 0;
    }

    const gridSize = 40;
    const warpAmt = (currentFloor === 3) ? (isHeatWaveActive ? 8 : 3) : 0;

    for (let x = 0; x < canvas.width; x += gridSize) {
        const warpX = warpAmt ? Math.sin(gameTime * 6 + x * 0.04) * warpAmt : 0;
        ctx.beginPath();
        ctx.moveTo(x + warpX, 0);
        ctx.lineTo(x - warpX, canvas.height);
        ctx.stroke();
    }
    for (let y = 0; y < canvas.height; y += gridSize) {
        const warpY = warpAmt ? Math.cos(gameTime * 6 + y * 0.04) * warpAmt : 0;
        ctx.beginPath();
        ctx.moveTo(0, y + warpY);
        ctx.lineTo(canvas.width, y - warpY);
        ctx.stroke();
    }
    ctx.shadowBlur = 0;

    // Heat wave active screen overlay & warning banner
    if (currentFloor === 3 && isHeatWaveActive) {
        ctx.fillStyle = "rgba(255, 0, 85, 0.12)";
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        ctx.save();
        ctx.fillStyle = '#ff0055';
        ctx.font = 'bold 13px monospace';
        ctx.textAlign = 'center';
        ctx.shadowBlur = 10;
        ctx.shadowColor = '#ff0055';
        const pulseAlpha = 0.7 + Math.sin(gameTime * 15) * 0.3;
        ctx.globalAlpha = pulseAlpha;
        ctx.fillText("🔥 HEAT WAVE ACTIVE — PROJECTILES 1.8x SPEED! 🔥", canvas.width / 2, 28);
        ctx.restore();
    }

    // Apply Shake
    if (shakeTime > 0) {
        ctx.translate((Math.random() - 0.5) * screenShake, (Math.random() - 0.5) * screenShake);
    }

    // Draw Trails
    trails.forEach(t => {
        ctx.globalAlpha = t.life * 2;
        ctx.fillStyle = t.color;
        ctx.fillRect(t.x, t.y, t.w, t.h);
    });
    ctx.globalAlpha = 1;

    // Draw Explosions
    explosions.forEach(e => {
        ctx.globalAlpha = e.life * 2;
        ctx.fillStyle = e.color;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2;
        ctx.stroke();
    });
    ctx.globalAlpha = 1;

    // Draw Coins
    xpOrbs.forEach(orb => {
        ctx.fillStyle = '#f1c40f'; // Golden coin
        ctx.shadowBlur = 10;
        ctx.shadowColor = '#f39c12';
        ctx.beginPath();
        let renderRad = orb.value >= 1 ? 6 : 4;
        renderRad += Math.sin(gameTime * 15 + orb.x) * 1;
        ctx.arc(orb.x, orb.y, renderRad, 0, Math.PI*2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1;
        ctx.stroke();
    });
    ctx.shadowBlur = 0;
    
    worldObjects.forEach(obj => {
        ctx.save();
        ctx.translate(obj.currentX + obj.width / 2, obj.currentY + obj.height / 2);
        ctx.rotate((obj.currentAngle || 0) * Math.PI / 180);
        
        let color = '#fff';
        let glow = false;
        
        if (obj.type === 'PLATFORM') {
            if (obj.isBlueBounce) {
                color = '#00d2ff';
                ctx.strokeStyle = '#00f0ff';
                glow = true;
            } else {
                color = obj.isBreakable ? (obj.health < 3 ? '#e74c3c' : '#3498db') : '#2f3542';
                ctx.strokeStyle = '#3f4552';
                if (obj.isBreakable) {
                    glow = true;
                    ctx.strokeStyle = '#fff';
                }
            }
            ctx.lineWidth = 1;
        }
        else if (obj.type === 'SPIKE') {
            color = '#ff4757';
            glow = true;
        }
        else if (obj.type === 'GOAL') {
            color = '#ffa502';
            glow = true;
        }
        else if (obj.type === 'SPAWN') color = '#2ed573';
        else if (obj.type === 'PORTAL_SHRINK') { color = '#9c88ff'; glow = true; }
        else if (obj.type === 'PORTAL_GROW') { color = '#e1b12c'; glow = true; }
        else if (obj.type === 'PORTAL_NORMAL') { color = '#00a8ff'; glow = true; }
        else if (obj.type === 'NPC') {
            color = '#fd79a8';
            glow = true;
        }
        
        if (glow) {
            ctx.shadowBlur = 15;
            ctx.shadowColor = color;
        }
        
        ctx.fillStyle = color;

        if (obj.type === 'LEVER' || obj.type === 'BUTTON') {
            const isActive = !!channelStates[obj.channel];
            const stateColor = isActive ? '#00d2ff' : '#2ed573';
            ctx.fillStyle = stateColor;
            ctx.shadowBlur = 10;
            ctx.shadowColor = stateColor;

            if (obj.type === 'LEVER') {
                // Base
                ctx.fillStyle = '#444';
                ctx.fillRect(-obj.width/2, obj.height/2 - 5, obj.width, 5);
                // Stick
                ctx.save();
                ctx.translate(0, obj.height/2 - 5);
                const stickAngle = isActive ? -Math.PI/4 : Math.PI/4;
                ctx.rotate(stickAngle);
                ctx.fillStyle = stateColor;
                ctx.fillRect(-2, -obj.height * 0.8, 4, obj.height * 0.8);
                ctx.beginPath();
                ctx.arc(0, -obj.height * 0.8, 5, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
            } else if (obj.type === 'BUTTON') {
                // Base
                ctx.fillStyle = '#444';
                ctx.fillRect(-obj.width/2, obj.height/2 - 5, obj.width, 5);
                // Button top
                ctx.fillStyle = stateColor;
                const topY = isActive ? obj.height/2 - 8 : obj.height/2 - 12;
                const topH = isActive ? 3 : 7;
                ctx.fillRect(-obj.width/3, topY, obj.width/1.5, topH);
            }
        } else if (obj.type === 'NPC') {
            if (obj.isCharlie) {
                drawCharlie(ctx, -obj.width/2, -obj.height/2, obj.width, obj.height);
            } else {
                // Generic NPC character drawing
                ctx.beginPath();
                ctx.arc(0, -obj.height/4, obj.width/3, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillRect(-obj.width/2.5, 0, obj.width/1.25, obj.height/2);
                
                // Eyes
                ctx.fillStyle = 'white';
                ctx.fillRect(-obj.width/8, -obj.height/4 - obj.height/10, obj.width/15, obj.height/15);
                ctx.fillRect(obj.width/15, -obj.height/4 - obj.height/10, obj.width/15, obj.height/15);
            }
        } else if (obj.type === 'MANNEQUIN') {
            drawMannequin(ctx, obj);
        } else {
            ctx.fillRect(-obj.width / 2, -obj.height / 2, obj.width, obj.height);
        }
        
        ctx.restore();
    });

    // Draw Particles
    particles.forEach(p => {
        ctx.fillStyle = p.color;
        ctx.globalAlpha = p.life;
        ctx.fillRect(p.x, p.y, p.size, p.size);
    });
    ctx.globalAlpha = 1;

    // Draw Player
    if (player.invuln > 0 && Math.floor(gameTime * 20) % 2 === 0) {
        // Blink
    } else {
        drawPlayerAvatar(ctx, player.x, player.y, player.width, player.height, player.color, player.eyeStyle);

        // Aegis Active Shield Visual
        if (player.isShielding && player.weaponType === 'AEGIS') {
            ctx.save();
            const aimAngle = Math.atan2(mouseY - (player.y + player.height/2), mouseX - (player.x + player.width/2));
            const sx = player.x + player.width/2 + Math.cos(aimAngle) * 45;
            const sy = player.y + player.height/2 + Math.sin(aimAngle) * 45;

            ctx.shadowBlur = 20;
            ctx.shadowColor = '#f1c40f';
            ctx.strokeStyle = '#f1c40f';
            ctx.lineWidth = 10;
            ctx.beginPath();
            ctx.arc(player.x + player.width/2, player.y + player.height/2, 50, aimAngle - 0.9, aimAngle + 0.9);
            ctx.stroke();

            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.arc(player.x + player.width/2, player.y + player.height/2, 50, aimAngle - 0.8, aimAngle + 0.8);
            ctx.stroke();

            ctx.fillStyle = 'rgba(241, 196, 15, 0.25)';
            ctx.beginPath();
            ctx.arc(sx, sy, 35, 0, Math.PI * 2);
            ctx.fill();

            const totalCaught = (player.heldProjectiles ? player.heldProjectiles.length : 0) + (player.heldMobs ? player.heldMobs.length : 0);
            ctx.fillStyle = '#fff';
            ctx.font = 'bold 12px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(`🛡️ ${totalCaught}`, sx, sy - 15);
            ctx.restore();
        }

        // Hypnotist Possessed Form Visual Aura
        if (player.possessedForm) {
            ctx.save();
            ctx.shadowBlur = 18;
            ctx.shadowColor = '#fd79a8';
            ctx.strokeStyle = '#fd79a8';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(player.x + player.width/2, player.y + player.height/2, player.width * 0.9, 0, Math.PI * 2);
            ctx.stroke();

            ctx.fillStyle = '#fd79a8';
            ctx.font = 'bold 10px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(`POSSESSED: ${player.possessedForm.type}`, player.x + player.width/2, player.y - 12);
            ctx.restore();
        }

        // Glitch Timer Floating Visual
        if (player.isGlitch && player.glitchTimer !== undefined) {
            ctx.save();
            ctx.fillStyle = '#00ffcc';
            ctx.font = 'bold 10px sans-serif';
            ctx.textAlign = 'center';
            ctx.shadowBlur = 10;
            ctx.shadowColor = '#00ffcc';
            ctx.fillText(`GLITCH: ${Math.ceil(player.glitchTimer)}s`, player.x + player.width/2, player.y - 15);
            ctx.restore();
        }

        // Charge indicator
        if (player.isCharging && player.chargeTime > 0.1) {
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 2;
            ctx.beginPath();
            const radius = 25 + Math.sin(gameTime * 20) * 5;
            ctx.arc(player.x + player.width/2, player.y + player.height/2, radius, 0, (player.chargeTime / 2.0) * Math.PI * 2);
            ctx.stroke();
            
            ctx.fillStyle = 'rgba(255, 255, 255, ' + (player.chargeTime/2) + ')';
            ctx.beginPath();
            ctx.arc(player.x + player.width/2, player.y + player.height/2, 5 + player.chargeTime * 10, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    // Draw Player Bullets
    player.bullets.forEach(p => {
        if (p.isGrenade) {
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(p.angle);
            ctx.fillStyle = '#f39c12';
            ctx.shadowBlur = 10;
            ctx.shadowColor = '#e67e22';
            ctx.beginPath();
            ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
            ctx.fill();
            // Fuse effect
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(0, -p.radius);
            ctx.lineTo(Math.cos(p.angle * 2) * 5, -p.radius - 5);
            ctx.stroke();
            ctx.restore();
        } else if (p.isWand) {
            ctx.save();
            ctx.translate(p.x, p.y);
            const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, p.radius * 1.5);
            grad.addColorStop(0, '#fff');
            grad.addColorStop(0.4, '#ff00ff');
            grad.addColorStop(1, 'rgba(255, 0, 255, 0)');
            ctx.fillStyle = grad;
            ctx.shadowBlur = 15;
            ctx.shadowColor = '#ff00ff';
            ctx.beginPath();
            ctx.arc(0, 0, p.radius * 1.5, 0, Math.PI * 2);
            ctx.fill();
            // Core
            ctx.fillStyle = '#fff';
            ctx.beginPath();
            ctx.arc(0, 0, p.radius * 0.4, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        } else if (p.isBoomerang) {
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(p.angle);
            ctx.fillStyle = '#fff';
            ctx.shadowBlur = 15;
            ctx.shadowColor = '#f1c40f';
            ctx.beginPath();
            ctx.lineWidth = 4;
            ctx.strokeStyle = '#fff';
            ctx.moveTo(-p.radius, -p.radius/2);
            ctx.lineTo(0, p.radius/2);
            ctx.lineTo(p.radius, -p.radius/2);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(0, 0, 4, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        } else if (player.throwingSword) {
            ctx.save();
            ctx.translate(p.x, p.y);
            const moveAngle = Math.atan2(p.vy, p.vx);
            ctx.rotate(moveAngle + gameTime * 15);
            const sl = (player.swordLength || 40) * (player.bulletSize/6) * (p.radius / 6);
            const sw = 6 * (player.bulletSize/6) * (p.radius / 6);
            ctx.fillStyle = '#fff';
            ctx.shadowBlur = 15;
            ctx.shadowColor = player.color;
            ctx.fillRect(-sw/2, -sl/2, sw, sl);
            ctx.fillStyle = '#444';
            ctx.fillRect(-sw*1.5, 0, sw*3, 4);
            ctx.restore();
        } else {
            ctx.fillStyle = '#fff';
            ctx.shadowBlur = 10;
            ctx.shadowColor = player.color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
            ctx.fill();
        }
    });

    // Draw Aegis Launched Flying Mobs
    if (player.launchedMobs) {
        player.launchedMobs.forEach(lm => {
            ctx.save();
            ctx.translate(lm.x, lm.y);
            ctx.rotate(gameTime * 20);
            ctx.fillStyle = lm.color || '#e74c3c';
            ctx.shadowBlur = 15;
            ctx.shadowColor = '#f1c40f';
            ctx.fillRect(-lm.width/2, -lm.height/2, lm.width, lm.height);
            ctx.strokeStyle = '#f1c40f';
            ctx.lineWidth = 3;
            ctx.strokeRect(-lm.width/2, -lm.height/2, lm.width, lm.height);
            ctx.restore();
        });
    }

    // Draw Necromancer Skeletons
    if (player.skeletons) {
        player.skeletons.forEach(s => {
            ctx.save();
            ctx.translate(s.x + s.width/2, s.y + s.height/2);
            ctx.fillStyle = '#ecf0f1';
            ctx.shadowBlur = 10;
            ctx.shadowColor = '#a29bfe';
            ctx.fillRect(-s.width/2, -s.height/2, s.width, s.height);
            // Skeleton face
            ctx.fillStyle = '#111';
            ctx.fillRect(-6, -8, 4, 4);
            ctx.fillRect(2, -8, 4, 4);
            ctx.fillRect(-4, 2, 8, 3);
            ctx.restore();
        });
    }

    // Draw Sword & Vampire Claws
    if ((player.weaponType === 'SWORD' || player.weaponType === 'VAMPIRE') && player.health > 0 && !player.throwingSword) {
        const dx = mouseX - (player.x + player.width/2);
        const dy = mouseY - (player.y + player.height/2);
        const angle = Math.atan2(dy, dx);
        ctx.save();
        ctx.translate(player.x + player.width/2, player.y + player.height/2);

        if (player.weaponType === 'VAMPIRE') {
            if (player.isSwinging) {
                ctx.beginPath();
                const reach = 65 + player.width/2;
                ctx.arc(0, 0, reach, angle - 0.7, angle + 0.7);
                ctx.strokeStyle = `rgba(255, 71, 87, ${1.0 - player.swingProgress})`;
                ctx.lineWidth = 14;
                ctx.shadowBlur = 20;
                ctx.shadowColor = '#ff4757';
                ctx.stroke();
            }
        } else if (player.weaponType === 'SWORD') {
            if (player.whirlwind && player.isSwinging) {
                ctx.beginPath();
                const reach = (player.swordLength || 70) * (player.multishot > 1 ? 1.2 : 1) + player.width/2;
                ctx.arc(0, 0, reach, 0, Math.PI * 2);
                ctx.fillStyle = `rgba(255, 255, 255, ${1.0 - player.swingProgress})`;
                ctx.fill();
            }

            let sr = -0.6;
            if (player.isSwinging) sr = -0.8 + (player.swingProgress * 1.6);
            ctx.rotate(angle + sr + Math.PI/2);
            const sl = (player.swordLength || 70) * (1 + player.swingProgress * 0.1) * (player.bulletSize/6);
            const sw = 8 * (player.bulletSize/6);
            ctx.fillStyle = '#fff';
            ctx.shadowBlur = 15;
            ctx.shadowColor = player.color;
            ctx.fillRect(-sw/2, -sl, sw, sl);
            ctx.fillStyle = '#444';
            ctx.fillRect(-sw * 2, -10, sw * 4, 5);
        }
        ctx.restore();
    }

    // Draw Drones
    if (player.drones) {
        player.drones.forEach(d => {
            ctx.fillStyle = '#2ed573';
            ctx.shadowBlur = 15;
            ctx.shadowColor = '#2ed573';
            ctx.fillRect(d.x - 4, d.y - 4, 8, 8);
            // Engine glow
            ctx.fillStyle = '#fff';
            ctx.fillRect(d.x - 2, d.y - 2, 4, 4);
        });
    }

    // Draw Bosses
    function drawBossEntity(b) {
        if (!b) return;
        if (b.health <= 0 && b.state !== 'DYING') return;

        ctx.save();
        ctx.translate(b.x + b.width/2, b.y + b.height/2);
        
        // Attack Telegraphs
        if ((b.state === 'CHARGE' || b.state === 'BEAM_PREP' || b.state === 'ORBITAL_STRIKE') && b.attackTimer > 0) {
            ctx.strokeStyle = (b.state === 'BEAM_PREP' || b.state === 'ORBITAL_STRIKE') ? 'rgba(255, 255, 255, 0.4)' : 'rgba(255, 71, 87, 0.3)';
            ctx.setLineDash([5, 5]);
            ctx.beginPath();
            ctx.moveTo(0, 0);
            
            if (b.state === 'ORBITAL_STRIKE') {
                const screenTargetX = b.targetX - (b.x + b.width/2);
                ctx.moveTo(screenTargetX, -b.y - b.height/2);
                ctx.lineTo(screenTargetX, canvas.height);
            } else {
                const targetX = b.state === 'BEAM_PREP' ? b.beam.targetX : b.targetX;
                const targetY = b.state === 'BEAM_PREP' ? b.beam.targetY : b.targetY;
                ctx.lineTo(targetX - (b.x + b.width/2), targetY - (b.y + b.height/2));
            }
            ctx.stroke();
            ctx.setLineDash([]);
        }

        if (b.state === 'CROSS_BEAM') {
            ctx.strokeStyle = 'rgba(255, 0, 0, 0.3)';
            ctx.lineWidth = 1;
            ctx.setLineDash([10, 5]);
            // Horizontal line
            ctx.beginPath();
            ctx.moveTo(-b.x - b.width/2, b.crossY - (b.y + b.height/2));
            ctx.lineTo(canvas.width, b.crossY - (b.y + b.height/2));
            ctx.stroke();
            // Vertical line
            ctx.beginPath();
            ctx.moveTo(b.crossX - (b.x + b.width/2), -b.y - b.height/2);
            ctx.lineTo(b.crossX - (b.x + b.width/2), canvas.height);
            ctx.stroke();
            ctx.setLineDash([]);
            
            if (b.attackTimer <= 0.5 && b.attackTimer > 0) {
                ctx.lineWidth = 40 * (b.attackTimer / 0.5);
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
                ctx.beginPath();
                ctx.moveTo(-b.x - b.width/2, b.crossY - (b.y + b.height/2));
                ctx.lineTo(canvas.width, b.crossY - (b.y + b.height/2));
                ctx.stroke();
                ctx.beginPath();
                ctx.moveTo(b.crossX - (b.x + b.width/2), -b.y - b.height/2);
                ctx.lineTo(b.crossX - (b.x + b.width/2), canvas.height);
                ctx.stroke();
            }
        }

        if (b.state === 'STALACTITE' && b.attackTimer > 0) {
            ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
            ctx.fillRect(-b.x - b.width/2, -b.y - b.height/2, canvas.width, 10);
            if (Math.floor(gameTime * 10) % 2 === 0) {
                ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
                ctx.fillRect(-b.x - b.width/2, -b.y - b.height/2, canvas.width, 4);
            }
        }

        if (b.state === 'GRAVITY_WELL') {
            ctx.strokeStyle = b.color;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(0, 0, 150 + Math.sin(gameTime * 15) * 30, 0, Math.PI * 2);
            ctx.stroke();
            ctx.globalAlpha = 0.1;
            ctx.fillStyle = b.color;
            ctx.fill();
            ctx.globalAlpha = 1.0;
        }

        // Minions draw handled recursively or via loop below but keeping the legacy box rendering as fallback (wait, we shouldn't keep the legacy box rendering if we call drawBossEntity)
        if (b.minions) {
            b.minions.forEach(m => {
                drawBossEntity(m); // Recursively call the draw function to render all minions properties the exact same way like projectiles and seekers!
            });
        }

        // Beam Attack
        if (b.state === 'BEAM_FIRE') {
            ctx.save();
            ctx.strokeStyle = b === boss ? '#00d2ff' : '#ffa502';
            ctx.lineWidth = 40 * (b.attackTimer / 1.2);
            ctx.globalAlpha = 0.8;
            ctx.shadowBlur = 30;
            ctx.shadowColor = ctx.strokeStyle;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(b.beam.targetX - (b.x + b.width/2), b.beam.targetY - (b.y + b.height/2));
            ctx.stroke();
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = ctx.lineWidth * 0.4;
            ctx.stroke();
            ctx.restore();
        }

        ctx.fillStyle = b.color;
        ctx.shadowBlur = 20;
        ctx.shadowColor = b.color;
        
        if (b.state === 'DYING') {
            ctx.globalAlpha = Math.random();
        } else if (b.traits && b.traits.includes('GHOST')) {
            ctx.globalAlpha = 0.5;
        }
        
        if (b.traits && b.traits.includes('TELEPORT')) {
            ctx.translate((Math.random()-0.5)*10, (Math.random()-0.5)*10);
            if (Math.random() < 0.1) ctx.globalAlpha *= 0.5;
        }
        
        // Animation based on state (Squash, stretch, rotation)
        let stateScaleX = 1;
        let stateScaleY = 1;
        let stateAngle = 0;
        
        if (b.state === 'BURST' || b.state === 'SLAM_PREP' || b.state === 'CHARGE') {
            stateScaleX = 1.2;
            stateScaleY = 0.8;
            if (b.state === 'SLAM_PREP' && b.attackTimer < 0.5) stateScaleY = 1.5;
        } else if (b.state === 'TRIPLE_SHOT' || b.state === 'SINE') {
            stateScaleX = 0.9;
            stateScaleY = 1.1;
        } else if (b.state === 'WAVE' || b.state === 'SPIRAL') {
            stateAngle = gameTime * 5;
        } else if (b.state === 'BOUNCE' || b.state === 'DEPRESSED') {
            stateScaleX = 1.3;
            stateScaleY = 0.7;
        }

        ctx.rotate(stateAngle);

        // Hit resonance flash
        if (b.hitResonance > 0) {
            ctx.fillStyle = '#fff';
            ctx.shadowColor = '#fff';
        } else {
            let bodyColor = b.color;
            if (b.traits) {
                if (b.traits.includes('RAGE')) bodyColor = '#ff4757';
                else if (b.traits.includes('STONE')) bodyColor = '#7f8c8d';
                else if (b.traits.includes('HEAL')) bodyColor = '#2ecc71';
                else if (b.traits.includes('CHILL')) bodyColor = '#00d2ff';
                else if (b.traits.includes('GHOST')) bodyColor = 'rgba(255,255,255,0.8)';
            }
            ctx.fillStyle = bodyColor;
            ctx.shadowColor = bodyColor;
        }

        // Rhythmic Core
        const scale = 1 + Math.sin(gameTime * 5) * 0.1;
        ctx.scale(scale * stateScaleX, scale * stateScaleY);
        
        if (!b.isCheeseSub) {
            ctx.fillRect(-b.width/2, -b.height/2, b.width, b.height);
            
            // Inner flair and visual state adjustments
            ctx.fillStyle = b.state === 'BEAM_PREP' || b.state === 'BEAM_FIRE' ? (b === boss ? '#00d2ff' : '#ffa502') : '#fff';
            ctx.fillRect(-b.width/4, -b.height/4, b.width/2, b.height/2);

            // Cheese Lord visuals
            if (b.isCheeseLord) {
                // Crown
                ctx.fillStyle = '#f39c12';
                ctx.beginPath();
                ctx.moveTo(-b.width/2, -b.height/2);
                ctx.lineTo(-b.width/2, -b.height/2 - 30);
                ctx.lineTo(-b.width/4, -b.height/2 - 15);
                ctx.lineTo(0, -b.height/2 - 35);
                ctx.lineTo(b.width/4, -b.height/2 - 15);
                ctx.lineTo(b.width/2, -b.height/2 - 30);
                ctx.lineTo(b.width/2, -b.height/2);
                ctx.fill();
                // Scepter
                ctx.fillStyle = '#8e44ad';
                ctx.fillRect(b.width/2 + 5, -b.height/2 - 20, 10, b.height + 40);
                ctx.fillStyle = '#ff4757';
                ctx.beginPath();
                ctx.arc(b.width/2 + 10, -b.height/2 - 20, 15, 0, Math.PI * 2);
                ctx.fill();
            }

            // Traits Face visuals
        if (b.traits) {
            ctx.fillStyle = '#000';
            ctx.strokeStyle = '#000';
            ctx.lineWidth = 2;
            ctx.save();
            ctx.shadowBlur = 0;
            const ts = b.traits;
            
            if (ts.includes('DEPRESSED')) {
                ctx.beginPath();
                ctx.arc(-b.width/6, -b.height/6, 3, 0, Math.PI, true);
                ctx.arc(b.width/6, -b.height/6, 3, 0, Math.PI, true);
                ctx.stroke();
                ctx.fillStyle = '#00d2ff'; // tear
                ctx.fillRect(-b.width/6, 0, 3, 6);
                ctx.fillRect(b.width/6, 2, 3, 6);
            } else if (ts.includes('TRIUMVIRATE')) {
                ctx.beginPath();
                ctx.arc(-b.width/5, -b.height/6, 4, 0, Math.PI*2);
                ctx.arc(b.width/5, -b.height/6, 4, 0, Math.PI*2);
                ctx.arc(0, -b.height/3, 4, 0, Math.PI*2);
                ctx.fill();
            } else if (ts.includes('RAGE')) {
                ctx.beginPath();
                ctx.moveTo(-b.width/4, -b.height/3); ctx.lineTo(-b.width/8, -b.height/6);
                ctx.moveTo(b.width/4, -b.height/3); ctx.lineTo(b.width/8, -b.height/6);
                ctx.stroke();
                ctx.fillRect(-b.width/6, -b.height/5, 4, 4);
                ctx.fillRect(b.width/6 - 4, -b.height/5, 4, 4);
            } else if (ts.includes('HOMING')) {
                ctx.beginPath();
                ctx.arc(-b.width/6, -b.height/8, 5, 0, Math.PI*2);
                ctx.arc(b.width/6, -b.height/8, 5, 0, Math.PI*2);
                ctx.stroke();
                ctx.fillStyle = '#ff0000';
                ctx.fillRect(-b.width/6 - 1, -b.height/8 - 1, 2, 2);
                ctx.fillRect(b.width/6 - 1, -b.height/8 - 1, 2, 2);
            } else if (ts.includes('BOOMERANG')) {
                ctx.beginPath();
                ctx.arc(-b.width/6, -b.height/8, 5, 0, Math.PI, true);
                ctx.arc(b.width/6, -b.height/8, 5, 0, Math.PI, true);
                ctx.stroke();
            } else if (ts.includes('STONE')) {
                ctx.fillStyle = '#555';
                ctx.fillRect(-b.width/6, -b.height/6, 6, 6);
                ctx.fillRect(b.width/6 - 6, -b.height/6, 6, 6);
                ctx.fillRect(-b.width/4, b.height/8, b.width/2, 4);
            } else if (ts.includes('SHARP')) {
                ctx.beginPath();
                ctx.moveTo(-b.width/6, -b.height/6); ctx.lineTo(-b.width/8, -b.height/4); ctx.lineTo(-b.width/10, -b.height/6);
                ctx.moveTo(b.width/6, -b.height/6); ctx.lineTo(b.width/8, -b.height/4); ctx.lineTo(b.width/10, -b.height/6);
                ctx.fill();
            } else if (ts.includes('HEAL')) {
                ctx.fillStyle = '#2ecc71';
                ctx.fillRect(-b.width/6, -b.height/6 - 2, 4, 8);
                ctx.fillRect(-b.width/6 - 2, -b.height/6, 8, 4);
                ctx.fillRect(b.width/6, -b.height/6 - 2, 4, 8);
                ctx.fillRect(b.width/6 - 2, -b.height/6, 8, 4);
            } else if (ts.includes('CHILL')) {
                ctx.fillStyle = '#000';
                ctx.fillRect(-b.width/3, -b.height/4, b.width*0.66, 8);
            } else if (ts.includes('BOUNCY')) {
                ctx.beginPath();
                ctx.arc(-b.width/6, -b.height/6, 5, 0, Math.PI*2);
                ctx.arc(b.width/6, -b.height/6, 5, 0, Math.PI*2);
                ctx.stroke();
                ctx.fillStyle = '#e67e22';
                ctx.fill();
            } else if (ts.includes('GHOST')) {
                ctx.globalAlpha = 0.6;
                ctx.fillStyle = '#000';
                ctx.beginPath();
                ctx.arc(-b.width/6, -b.height/6, 4, 0, Math.PI*2);
                ctx.arc(b.width/6, -b.height/6, 4, 0, Math.PI*2);
                ctx.fill();
                ctx.fillRect(-b.width/4, b.height/4, b.width/2, b.height/4);
                ctx.globalAlpha = 1.0;
            }

            if (ts.includes('REACTIVE')) {
                ctx.fillStyle = '#ff4757';
                for (let i = 0; i < 4; i++) {
                    ctx.save();
                    ctx.rotate(i * Math.PI / 2);
                    ctx.fillRect(-2, -b.height/2 - 10, 4, 15);
                    ctx.restore();
                }
            }
            if (ts.includes('STATIC')) {
                ctx.strokeStyle = '#00d2ff';
                ctx.lineWidth = 2;
                ctx.beginPath();
                for (let i = 0; i < 6; i++) {
                    const ang = (i/6) * Math.PI * 2 + gameTime * 10;
                    ctx.moveTo(Math.cos(ang) * b.width/2, Math.sin(ang) * b.width/2);
                    ctx.lineTo(Math.cos(ang) * (b.width/2 + 15), Math.sin(ang) * (b.width/2 + 15));
                }
                ctx.stroke();
            }
            if (ts.includes('ORBITAL')) {
                if (b.orbitPoints) {
                    b.orbitPoints.forEach(orb => {
                        ctx.save();
                        ctx.rotate(orb.angle - stateAngle); 
                        ctx.fillStyle = '#ffa502';
                        ctx.shadowBlur = 10;
                        ctx.shadowColor = '#ffa502';
                        ctx.beginPath();
                        ctx.arc(b.width * 0.8 + 20, 0, 8, 0, Math.PI * 2);
                        ctx.fill();
                        ctx.restore();
                    });
                }
            }
            
            ctx.restore();
        }
        }

        // State-specific visual changes
        ctx.save();
        if (b.state === 'BURST') {
            const charge = 1.5 - b.attackTimer; 
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.arc(0, 0, b.width * (0.5 + charge), 0, Math.PI * 2);
            ctx.stroke();
        } else if (b.state === 'TRIPLE_SHOT') {
            ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
            ctx.beginPath();
            ctx.moveTo(0, -b.height/2 - 10);
            ctx.lineTo(-20, -b.height/2 - 30);
            ctx.lineTo(20, -b.height/2 - 30);
            ctx.fill();
        } else if (b.state === 'WAVE' || b.state === 'SPIRAL') {
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 3;
            ctx.beginPath();
            const timeAng = gameTime * 10;
            for(let i=0; i<3; i++) {
                ctx.arc(0, 0, b.width/2 + 10 + i*5, timeAng + i, timeAng + i + Math.PI);
            }
            ctx.stroke();
        } else if (b.state === 'SINE') {
            ctx.strokeStyle = 'cyan';
            ctx.lineWidth = 2;
            ctx.beginPath();
            for(let i = -b.width/2; i <= b.width/2; i+=5) {
                ctx.lineTo(i, Math.sin(gameTime * 20 + i*0.2) * 20);
            }
            ctx.stroke();
        } else if (b.state === 'BOUNCE') {
            ctx.fillStyle = '#00d2ff';
            ctx.fillRect(-b.width/3, -b.height/3 - Math.sin(gameTime*20)*10, b.width/1.5, b.height/1.5);
        } else if (b.state === 'WALL_STRIKE' || b.state === 'LASER_GRID' || b.state === 'CROSS_BEAM') {
            ctx.strokeStyle = 'yellow';
            ctx.lineWidth = 5;
            ctx.beginPath();
            ctx.moveTo(0, -b.height); ctx.lineTo(0, b.height);
            ctx.moveTo(-b.width, 0); ctx.lineTo(b.width, 0);
            ctx.stroke();
        } else if (b.state === 'CHARGE' || b.state === 'SLAM_PREP' || b.state === 'SLAM') {
            ctx.strokeStyle = '#ff4757';
            ctx.lineWidth = Math.random() * 5 + 2;
            ctx.strokeRect(-b.width/2 - 10, -b.height/2 - 10, b.width + 20, b.height + 20);
        } else if (b.state === 'MINES' || b.state === 'SUMMON' || b.state === 'SUMMON_MINION') {
            // Draw a magic wand!
            ctx.save();
            ctx.rotate(Math.sin(gameTime * 10) * 0.5);
            ctx.fillStyle = '#8e44ad';
            ctx.fillRect(b.width/2, -b.height/2, 5, 40);
            ctx.fillStyle = '#f1c40f';
            ctx.beginPath();
            ctx.arc(b.width/2 + 2.5, -b.height/2, 10, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        } else if (b.state === 'LAVA_PREP' || b.state === 'METEOR_SHOWER' || b.state === 'STALACTITE') {
            ctx.fillStyle = '#e67e22';
            ctx.beginPath();
            ctx.moveTo(0, -b.height/2 - 20 - Math.random() * 10);
            ctx.lineTo(-15, -b.height/2);
            ctx.lineTo(15, -b.height/2);
            ctx.fill();
        } else if (b.state === 'GRAVITY_WELL' || b.state === 'MAGNET' || b.state === 'RING_SHOCK') {
            ctx.strokeStyle = '#a29bfe';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.arc(0, 0, b.width/2 + Math.abs(Math.sin(gameTime*5))*20, 0, Math.PI * 2);
            ctx.stroke();
        } else if (b.state === 'PHASE_SHIFT' || b.state === 'ORBITAL_STRIKE') {
            ctx.globalAlpha = 0.5 + Math.sin(gameTime*20)*0.5;
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(-b.width, -b.height, b.width*2, b.height*2);
            ctx.globalAlpha = 1.0;
        }

        ctx.restore();
        
        ctx.restore();

        // Determine opacity
        const projAlpha = (b.traits && b.traits.includes('GHOST')) ? 0.4 : 1.0;
        
        ctx.globalAlpha = projAlpha;

        // Projectiles
        b.projectiles.forEach(p => {
            ctx.fillStyle = p.type === 'LARGE' ? '#ffa502' : b.color;
            ctx.shadowBlur = 10;
            ctx.shadowColor = ctx.fillStyle;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
            ctx.fill();
        });

        // Mines
        b.mines.forEach(m => {
            ctx.save();
            ctx.translate(m.x, m.y);
            if (m.state === 'READY') {
                ctx.fillStyle = b.color;
                ctx.shadowBlur = 15;
                ctx.shadowColor = b.color;
                const scale = 0.8 + Math.sin(gameTime * 8) * 0.2;
                ctx.scale(scale, scale);
                ctx.beginPath();
                ctx.arc(0, 0, m.radius, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = '#fff';
                ctx.beginPath();
                ctx.arc(0, 0, m.radius/2, 0, Math.PI * 2);
                ctx.fill();
            } else {
                ctx.fillStyle = 'rgba(255, 255, 255, ' + (m.timer / 0.5) + ')';
                ctx.shadowBlur = 40;
                ctx.shadowColor = '#fff';
                ctx.beginPath();
                ctx.arc(0, 0, 60, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.restore();
        });
        
        ctx.globalAlpha = 1.0;
    }

function drawRoomEnemies(ctx) {
    if (gameState !== 'PLAYING') return;

    // Draw enemy projectiles
    enemyProjectiles.forEach(p => {
        ctx.save();
        if (p.type === 'SHOCKWAVE_RING') {
            ctx.strokeStyle = p.color || '#ff0055';
            ctx.lineWidth = isHeatWaveActive ? 6 : 4;
            ctx.shadowBlur = 20;
            ctx.shadowColor = p.color || '#ff0055';
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
            ctx.stroke();
        } else {
            ctx.fillStyle = p.color || '#9b59b6';
            ctx.shadowBlur = 12;
            ctx.shadowColor = p.color || '#9b59b6';
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
    });

    // Draw room enemies
    enemies.forEach(e => {
        ctx.save();
        ctx.translate(e.x + e.width / 2, e.y + e.height / 2);

        if (e.hitTimer > 0) {
            ctx.fillStyle = '#ffffff';
        } else {
            ctx.fillStyle = e.color;
        }

        ctx.shadowBlur = 10;
        ctx.shadowColor = e.color;

        if (e.type === 'MELEE_CHASER') {
            ctx.beginPath();
            ctx.arc(0, -2, e.width / 2, Math.PI, 0, false);
            ctx.lineTo(e.width / 2, e.height / 2);
            ctx.lineTo(-e.width / 2, e.height / 2);
            ctx.closePath();
            ctx.fill();

            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.arc(-5, -2, 3, 0, Math.PI * 2);
            ctx.arc(5, -2, 3, 0, Math.PI * 2);
            ctx.fill();
        } else if (e.type === 'RANGED_TURRET') {
            ctx.beginPath();
            ctx.moveTo(0, -e.height / 2);
            ctx.lineTo(e.width / 2, 0);
            ctx.lineTo(0, e.height / 2);
            ctx.lineTo(-e.width / 2, 0);
            ctx.closePath();
            ctx.fill();

            ctx.fillStyle = '#e74c3c';
            ctx.beginPath();
            ctx.arc(0, 0, 5, 0, Math.PI * 2);
            ctx.fill();
        } else if (e.type === 'RUSHING_SKELETON') {
            ctx.fillRect(-e.width / 2, -e.height / 2, e.width, e.height);

            ctx.fillStyle = '#000';
            ctx.fillRect(-e.width / 3, -e.height / 3, 6, 6);
            ctx.fillRect(e.width / 3 - 6, -e.height / 3, 6, 6);
        } else if (e.type === 'FLYING_BAT') {
            const wingY = Math.sin(e.wingTimer || 0) * 8;
            ctx.beginPath();
            ctx.ellipse(0, 0, 10, 8, 0, 0, Math.PI * 2);
            ctx.fill();

            ctx.beginPath();
            ctx.moveTo(-8, 0);
            ctx.quadraticCurveTo(-18, -12 + wingY, -24, 0);
            ctx.quadraticCurveTo(-14, 6, -8, 0);
            ctx.fill();

            ctx.beginPath();
            ctx.moveTo(8, 0);
            ctx.quadraticCurveTo(18, -12 + wingY, 24, 0);
            ctx.quadraticCurveTo(14, 6, 8, 0);
            ctx.fill();

            ctx.fillStyle = '#ff4757';
            ctx.beginPath();
            ctx.arc(-3, -2, 2, 0, Math.PI * 2);
            ctx.arc(3, -2, 2, 0, Math.PI * 2);
            ctx.fill();
        } else if (e.type === 'TETHER') {
            // Core
            ctx.beginPath();
            ctx.moveTo(0, -e.height / 2);
            ctx.lineTo(e.width / 2, 0);
            ctx.lineTo(0, e.height / 2);
            ctx.lineTo(-e.width / 2, 0);
            ctx.closePath();
            ctx.fill();

            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(0, 0, 5, 0, Math.PI * 2);
            ctx.fill();

            // Draw Laser Line across arena
            ctx.restore();
            ctx.save();
            ctx.strokeStyle = '#e74c3c';
            ctx.lineWidth = 4 + Math.sin(gameTime * 15) * 2;
            ctx.shadowBlur = 15;
            ctx.shadowColor = '#ff4757';
            ctx.beginPath();
            if (e.laserOrientation === 'HORIZONTAL') {
                ctx.moveTo(0, e.y + e.height / 2);
                ctx.lineTo(canvas.width, e.y + e.height / 2);
            } else {
                ctx.moveTo(e.x + e.width / 2, 0);
                ctx.lineTo(e.x + e.width / 2, canvas.height);
            }
            ctx.stroke();
        } else if (e.type === 'ORBITAL') {
            // Core
            ctx.beginPath();
            ctx.arc(0, 0, e.width / 2 - 4, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(0, 0, 6, 0, Math.PI * 2);
            ctx.fill();

            // Shields
            if (e.shields) {
                e.shields.forEach((sh, idx) => {
                    if (sh.hp <= 0) return;
                    const ang = (e.shieldAngle || 0) + (idx * Math.PI * 2 / 3);
                    const shieldRadius = 28;
                    const sx = Math.cos(ang) * shieldRadius;
                    const sy = Math.sin(ang) * shieldRadius;

                    ctx.save();
                    ctx.strokeStyle = '#00d2ff';
                    ctx.lineWidth = 5;
                    ctx.shadowBlur = 12;
                    ctx.shadowColor = '#00d2ff';
                    ctx.beginPath();
                    ctx.arc(0, 0, shieldRadius, ang - 0.4, ang + 0.4);
                    ctx.stroke();
                    ctx.restore();
                });
            }
        } else if (e.type === 'HEX_SPLITTER') {
            // Hexagon brawler
            const sides = 6;
            const r = e.width / 2;
            ctx.beginPath();
            for (let s = 0; s < sides; s++) {
                const a = (s / sides) * Math.PI * 2;
                const hx = Math.cos(a) * r;
                const hy = Math.sin(a) * r;
                if (s === 0) ctx.moveTo(hx, hy);
                else ctx.lineTo(hx, hy);
            }
            ctx.closePath();
            ctx.fill();

            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 2;
            ctx.stroke();

            ctx.fillStyle = '#e74c3c';
            ctx.beginPath();
            ctx.arc(-6, -4, 4, 0, Math.PI * 2);
            ctx.arc(6, -4, 4, 0, Math.PI * 2);
            ctx.fill();
        } else if (e.type === 'HEX_SHARD') {
            ctx.beginPath();
            ctx.moveTo(0, -e.height / 2);
            ctx.lineTo(e.width / 2, 0);
            ctx.lineTo(0, e.height / 2);
            ctx.lineTo(-e.width / 2, 0);
            ctx.closePath();
            ctx.fill();
        } else if (e.type === 'SPARK') {
            ctx.beginPath();
            ctx.arc(0, 0, e.width / 2, 0, Math.PI * 2);
            ctx.fill();

            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 2;
            ctx.beginPath();
            for (let k = 0; k < 4; k++) {
                const ka = (k / 4) * Math.PI * 2 + gameTime * 20;
                ctx.moveTo(Math.cos(ka) * (e.width/2), Math.sin(ka) * (e.width/2));
                ctx.lineTo(Math.cos(ka) * (e.width/2 + 8), Math.sin(ka) * (e.width/2 + 8));
            }
            ctx.stroke();
        } else if (e.type === 'SHOCKWAVE_BRUTE') {
            ctx.fillRect(-e.width / 2, -e.height / 2, e.width, e.height);
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 2;
            ctx.strokeRect(-e.width / 2, -e.height / 2, e.width, e.height);

            const pulse = Math.abs(Math.sin(gameTime * 8)) * 6;
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(0, 0, 8 + pulse, 0, Math.PI * 2);
            ctx.fill();
        } else if (e.type === 'DIAMOND_SENTRY') {
            ctx.save();
            ctx.rotate(gameTime * 3);
            ctx.beginPath();
            ctx.moveTo(0, -e.height / 2);
            ctx.lineTo(e.width / 2, 0);
            ctx.lineTo(0, e.height / 2);
            ctx.lineTo(-e.width / 2, 0);
            ctx.closePath();
            ctx.fill();

            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 2;
            ctx.stroke();

            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(0, 0, 5, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        } else if (e.type === 'BARRICADE') {
            ctx.fillRect(-e.width / 2, -e.height / 2, e.width, e.height);
            ctx.strokeStyle = '#333333';
            ctx.lineWidth = 3;
            ctx.strokeRect(-e.width / 2, -e.height / 2, e.width, e.height);

            ctx.beginPath();
            ctx.moveTo(-e.width / 2, -e.height / 2);
            ctx.lineTo(e.width / 2, e.height / 2);
            ctx.moveTo(e.width / 2, -e.height / 2);
            ctx.lineTo(-e.width / 2, e.height / 2);
            ctx.stroke();

            if (e.health < e.maxHealth) {
                const hpPct = Math.max(0, e.health / e.maxHealth);
                ctx.fillStyle = 'rgba(0,0,0,0.6)';
                ctx.fillRect(-e.width / 2, -e.height / 2 - 10, e.width, 5);
                ctx.fillStyle = '#2ecc71';
                ctx.fillRect(-e.width / 2, -e.height / 2 - 10, e.width * hpPct, 5);
            }
        } else if (e.type === 'PHANTOM') {
            ctx.globalAlpha = 0.7 + Math.sin(gameTime * 15) * 0.3;
            ctx.beginPath();
            ctx.arc(0, -4, e.width / 2, Math.PI, 0, false);
            ctx.lineTo(e.width / 2, e.height / 2);
            ctx.lineTo(0, e.height / 3);
            ctx.lineTo(-e.width / 2, e.height / 2);
            ctx.closePath();
            ctx.fill();

            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(-4, -4, 3, 0, Math.PI * 2);
            ctx.arc(4, -4, 3, 0, Math.PI * 2);
            ctx.fill();
        } else if (e.type === 'TRI_DART') {
            const ang = Math.atan2(e.vy, e.vx);
            ctx.save();
            ctx.rotate(ang + Math.PI / 2);
            ctx.beginPath();
            ctx.moveTo(0, -e.height / 2);
            ctx.lineTo(e.width / 2, e.height / 2);
            ctx.lineTo(0, e.height / 4);
            ctx.lineTo(-e.width / 2, e.height / 2);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
        }

        ctx.restore();
    });
}

    drawRoomEnemies(ctx);
    drawBossEntity(boss);

    // Draw Seekers
    if (boss) {
        ctx.globalAlpha = (boss.traits && boss.traits.includes('GHOST')) ? 0.4 : 1.0;
        boss.seekers.forEach(s => {
            ctx.fillStyle = '#fff';
            ctx.shadowBlur = 15;
            ctx.shadowColor = boss.color;
            ctx.beginPath();
            ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
            ctx.fill();
            
            // Trail
            addTrail(s.x - s.radius, s.y - s.radius, s.radius*2, s.radius*2, boss.color);
        });
        ctx.globalAlpha = 1.0;
    }

    drawRoomTransition(ctx);
    
    ctx.restore();
}

function drawRoomTransition(ctx) {
    if (!roomTransition.active && roomTransition.progress <= 0) return;

    ctx.save();
    let alpha = 0;
    if (roomTransition.phase === 'OUT') {
        alpha = Math.min(1.0, roomTransition.progress);
    } else if (roomTransition.phase === 'IN') {
        alpha = Math.max(0.0, 1.0 - roomTransition.progress);
    }

    // 1. Dark overlay curtain
    ctx.fillStyle = `rgba(10, 12, 20, ${alpha * 0.95})`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // 2. Dynamic Iris Spotlight effect centered on player
    if (alpha > 0.05) {
        const radius = Math.max(0, (1 - alpha) * (canvas.width * 0.7));
        ctx.save();
        ctx.globalCompositeOperation = 'destination-out';
        ctx.beginPath();
        ctx.arc(player.x + player.width / 2, player.y + player.height / 2, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }

    // 3. Room Banner display during transition peak
    if (alpha > 0.3 && roomTransition.bannerText) {
        ctx.save();
        ctx.textAlign = 'center';

        // Title text
        ctx.fillStyle = `rgba(241, 196, 15, ${alpha})`;
        ctx.font = 'bold 26px sans-serif';
        ctx.shadowBlur = 15;
        ctx.shadowColor = '#f1c40f';
        ctx.fillText(roomTransition.bannerText, canvas.width / 2, canvas.height / 2 - 8);

        // Subtext
        ctx.fillStyle = `rgba(255, 255, 255, ${alpha * 0.9})`;
        ctx.font = 'bold 15px sans-serif';
        ctx.shadowBlur = 10;
        ctx.shadowColor = '#ffffff';
        ctx.fillText(roomTransition.bannerSubtext, canvas.width / 2, canvas.height / 2 + 22);
        ctx.restore();
    }

    ctx.restore();
}

// --- CHARACTER CREATION & ONBOARDING ---
let creationStep = 1;
let creationStats = {
    speed: 0,
    jump: 0,
    damage: 0,
    crit: 0,
    firerate: 0
};
let creationPointsRemaining = 508;

window.nextCreationStep = function() {
    if (creationStep === 1) {
        document.getElementById('creation-step-1').style.display = 'none';
        document.getElementById('creation-step-2').style.display = 'block';
        creationStep = 2;
    } else if (creationStep === 2) {
        document.getElementById('creation-step-1').style.display = 'block';
        document.getElementById('creation-step-2').style.display = 'none';
        creationStep = 1;
    }
};

window.updateCreationStats = function() {
    const stats = ['speed', 'jump', 'damage', 'crit', 'firerate'];
    let total = 0;
    
    // First pass: calculate total
    stats.forEach(s => {
        total += parseInt(document.getElementById(`slider-${s}`).value);
    });

    // If over limit, we need to adjust the sliders
    if (total > 508) {
        // We find which slider was just changed or simply cap the values logic
        // For simplicity with sliders, we can just prevent the overflow
        // Find which one was bumped? Actually easier to just cap the slider values manually in a more "clamped" way
        // But a standard pattern is: if sum > total, subtract from others or just clamp current.
        // Let's just track old values to see which one changed.
    }
    
    // Re-calculating based on values
    // Using a simple logic: as you move a slider, if you're out of points, it pushes the others down OR just stops moving.
    // "Stopped moving" is usually better for users.
    
    let currentSum = 0;
    stats.forEach(s => {
        let val = parseInt(document.getElementById(`slider-${s}`).value);
        if (currentSum + val > 508) {
             val = 508 - currentSum;
             document.getElementById(`slider-${s}`).value = val;
        }
        currentSum += val;
        creationStats[s] = val;
        document.getElementById(`val-${s}`).innerText = val;
    });

    creationPointsRemaining = 508 - currentSum;
    document.getElementById('stat-points-remaining').innerText = creationPointsRemaining;
    
    // SFX on change
    if (Math.random() < 0.2) sfx.click();
};

function adminResetStats() {
    if (confirm("THIS WILL COMPLETELY WIPE ALL DATA: Stats, Progress, Highscores, and Customization. The app will act as if you've never visited before. Are you sure?")) {
        localStorage.clear();
        alert("Memory purged. Restarting initial sequence...");
        window.location.reload();
    }
}
window.adminResetStats = adminResetStats;

window.finalizeCreation = function() {
    // Save stats to localStorage
    localStorage.setItem('stat_speed', creationStats.speed);
    localStorage.setItem('stat_jump', creationStats.jump);
    localStorage.setItem('stat_damage', creationStats.damage);
    localStorage.setItem('stat_crit', creationStats.crit);
    localStorage.setItem('stat_firerate', creationStats.firerate);
    
    if (creationStats.speed >= 10 || creationStats.jump >= 10 || creationStats.damage >= 10 || creationStats.crit >= 10 || creationStats.firerate >= 10) {
        unlockAchievement('STAT_MAX');
    }

    localStorage.setItem('firstTimeSetupComplete', 'true');
    
    // Apply stats to current player instance
    player.damage += creationStats.damage;
    player.crit += creationStats.crit / 100;
    playerMoveSpeed += creationStats.speed * 2;
    jumpForce -= creationStats.jump * 5;
    PLAYER_FIRE_RATE *= (1 - (creationStats.firerate / 1000));
    
    document.getElementById('creation-screen').style.display = 'none';
    gameState = 'START';
    showTitle();
    sfx.win();
};

window.cycleColor = function() {
    const colors = ['#3498db', '#e74c3c', '#2ecc71', '#f1c40f', '#9b59b6', '#ecf0f1', '#e67e22', '#34495e'];
    let idx = colors.indexOf(player.color);
    player.color = colors[(idx + 1) % colors.length];
    localStorage.setItem('playerColor', player.color);
    renderAvatarPreview();
    sfx.click();
};

window.cycleEyes = function() {
    let idx = EYE_STYLES.indexOf(player.eyeStyle);
    player.eyeStyle = EYE_STYLES[(idx + 1) % EYE_STYLES.length];
    localStorage.setItem('playerEyeStyle', player.eyeStyle);
    renderAvatarPreview();
    sfx.click();
};

window.cycleHat = function() {
    let idx = HAT_STYLES.indexOf(player.hat);
    player.hat = HAT_STYLES[(idx + 1) % HAT_STYLES.length];
    localStorage.setItem('playerHat', player.hat);
    renderAvatarPreview();
    sfx.click();
};

function checkOnboarding() {
    // Remove creation screen and proceed straight to title menu
    localStorage.setItem('firstTimeSetupComplete', 'true');
    
    // Auto-detect mobile device if not explicitly set in settings
    const isMobileDevice = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) || 
                           (('ontouchstart' in window || navigator.maxTouchPoints > 0) && window.innerWidth <= 1024);
    
    if (localStorage.getItem('platformer_mobile') === null) {
        mobileMode = isMobileDevice;
        localStorage.setItem('platformer_mobile', mobileMode);
    } else {
        mobileMode = localStorage.getItem('platformer_mobile') === 'true';
    }

    // Load stats if they exist
    player.damage += parseInt(localStorage.getItem('stat_damage')) || 0;
    player.crit += (parseInt(localStorage.getItem('stat_crit')) || 0) / 100;
    playerMoveSpeed += (parseInt(localStorage.getItem('stat_speed')) || 0) * 2;
    jumpForce -= (parseInt(localStorage.getItem('stat_jump')) || 0) * 5;
    PLAYER_FIRE_RATE *= (1 - ((parseInt(localStorage.getItem('stat_firerate')) || 0) / 1000));

    gameState = 'TITLE';
    showTitle();
}

// Expose functions for inline HTML event handlers
window.startGame = startGame;
window.resetRun = resetRun;
window.showControls = showControls;
window.showTitle = showTitle;
window.showAvatarEditor = showAvatarEditor;
window.remapKey = remapKey;
window.showAdminPanel = showAdminPanel;
window.postAnnouncement = postAnnouncement;
window.clearAnnouncement = clearAnnouncement;
window.adminLogin = adminLogin;
window.adminResetStats = adminResetStats;
window.toggleMobileMode = toggleMobileMode;
window.toggleSFX = toggleSFX;
window.setPlayerSize = setPlayerSize;
window.openDialogue = openDialogue;
window.closeDialogue = closeDialogue;

// Initialization
checkOnboarding();
requestAnimationFrame(update);
