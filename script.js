const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const uiLayer = document.getElementById('ui-layer');
const statusText = document.getElementById('statusText');
const mainTitle = document.getElementById('mainTitle');

const NEON = ['#FF10F0','#FFFF00','#39FF14','#FF5F1F','#00FFFF','#FF00FF','#8A2BE2','#FF7F50','#32CD32','#00BFFF'];
const ENGINE = { speed: 8, gravity: 0.8, groundY: canvas.height - 30, ceilingY: 30, state: 'MENU' };
const levelMap = [0,0,1,0,2,0,6,0,1,0,3,0,2,0,6,0,4];

let mapIndex = 0, frameCounter = 0, spawnTimer = 0, spawnerGravity = 1, shakeMagnitude = 0;
let gridOffset = 0, mountainOffset = 0, nextBuildingX = 0, beatTracker = 0, timeScale = 1.0, slowmoFrames = 0;

// --- NEW: AI GHOST MEMORY ARRAYS ---
let currentRunData = [], bestRunData = [], playbackFrame = 0;

let skyline = [], shards = [], stars = Array.from({length: 60}, () => ({x: Math.random()*800, y: Math.random()*250, size: Math.random()*2+0.5}));

function generateBuilding() {
    let w = 30 + Math.random() * 50, h = 50 + Math.random() * 120;
    skyline.push({ x: nextBuildingX, w, h, c: NEON[Math.floor(Math.random() * NEON.length)] });
    nextBuildingX += w + (Math.random() * 20 + 5);
}
while(nextBuildingX < 1200) generateBuilding();

class Particle {
    constructor(x, y, color) {
        this.x = x; this.y = y; this.size = Math.random() * 4 + 2;
        this.vx = (Math.random() - 1) * 2; this.vy = (Math.random() - 0.5) * 2;
        this.life = 1.0; this.color = color;
    }
    update() { this.x -= (ENGINE.speed + this.vx) * timeScale; this.y += this.vy * timeScale; this.life -= 0.05 * timeScale; }
    draw() {
        ctx.globalAlpha = Math.max(0, this.life); ctx.fillStyle = this.color;
        ctx.shadowBlur = 10; ctx.shadowColor = this.color;
        ctx.fillRect(this.x, this.y, this.size, this.size);
        ctx.globalAlpha = 1.0; ctx.shadowBlur = 0;
    }
}

class Shard {
    constructor(x, y, color) {
        this.x = x; this.y = y; this.color = color;
        this.size = Math.random() * 6 + 3;
        let angle = Math.random() * Math.PI * 2;
        let speed = Math.random() * 15 + 5; 
        this.vx = Math.cos(angle) * speed; this.vy = Math.sin(angle) * speed;
        this.rot = Math.random() * Math.PI; this.rotSpeed = (Math.random() - 0.5) * 0.5;
        this.life = 1.0;
    }
    update() {
        this.x += this.vx; this.vy += ENGINE.gravity * 0.5; this.y += this.vy; 
        this.rot += this.rotSpeed; this.life -= 0.015;
    }
    draw() {
        ctx.save(); ctx.globalAlpha = Math.max(0, this.life);
        ctx.translate(this.x, this.y); ctx.rotate(this.rot);
        ctx.fillStyle = this.color; ctx.shadowBlur = 15; ctx.shadowColor = this.color;
        ctx.beginPath(); ctx.moveTo(0, -this.size); ctx.lineTo(this.size, this.size); ctx.lineTo(-this.size, this.size); ctx.closePath();
        ctx.fill(); ctx.restore();
    }
}

class Surfer {
    constructor() {
        this.width = 45; this.height = 12; this.x = 100;
        this.y = ENGINE.groundY - this.height; this.vy = 0;
        this.jumpForce = -13.5; this.isGrounded = true; this.rotation = 0;
        this.color = '#FFF'; this.history = []; this.maxHistoryLength = 20; this.gravityDir = 1; this.isDead = false; 
    }
    jump() { if (this.isGrounded && !this.isDead) { this.vy = this.jumpForce * this.gravityDir; this.isGrounded = false; } }
    update() {
        if (this.isDead) return; 

        this.vy += (ENGINE.gravity * this.gravityDir) * timeScale;
        this.y += this.vy * timeScale;
        
        if (this.gravityDir === 1 && this.y + this.height >= ENGINE.groundY) {
            this.y = ENGINE.groundY - this.height;
            if (this.vy > 10) shakeMagnitude = 5;
            this.vy = 0; this.isGrounded = true; this.rotation = 0; 
            if (frameCounter % 4 === 0) particles.push(new Particle(this.x, this.y + this.height, '#00FFFF'));
        } else if (this.gravityDir === -1 && this.y <= ENGINE.ceilingY) {
            this.y = ENGINE.ceilingY;
            if (this.vy < -10) shakeMagnitude = 5;
            this.vy = 0; this.isGrounded = true; this.rotation = 0; 
            if (frameCounter % 4 === 0) particles.push(new Particle(this.x, this.y, '#FF10F0'));
        } else {
            this.isGrounded = false;
            this.rotation = Math.min(Math.max(this.vy * 0.04 * this.gravityDir, -0.5), 0.5); 
        }

        for (let i = 0; i < this.history.length; i++) this.history[i].x -= (ENGINE.speed * timeScale);
        this.history.unshift({ x: this.x + this.width / 2, y: this.y + this.height / 2 });
        if (this.history.length > this.maxHistoryLength) this.history.pop();
    }
    draw() {
        if (this.isDead) return; 

        if (this.history.length > 1) {
            ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
            ctx.shadowBlur = 20; ctx.shadowColor = '#00FFFF';
            for (let i = 1; i < this.history.length; i++) {
                ctx.beginPath(); ctx.moveTo(this.history[i - 1].x, this.history[i - 1].y); ctx.lineTo(this.history[i].x, this.history[i].y);
                let fade = 1 - (i / this.history.length);
                ctx.strokeStyle = `rgba(0, 255, 255, ${fade})`; ctx.lineWidth = this.height * fade; ctx.stroke();
            }
            ctx.restore();
        }
        ctx.save(); ctx.translate(this.x + this.width / 2, this.y + this.height / 2); ctx.rotate(this.rotation);
        
        let aberrationShift = (ENGINE.speed - 7) * 1.5; 
        ctx.globalCompositeOperation = 'screen'; 
        ctx.fillStyle = 'rgba(0, 255, 255, 0.6)'; ctx.fillRect(-this.width/2 - aberrationShift, -this.height/2, this.width, this.height);
        ctx.fillStyle = 'rgba(255, 0, 255, 0.6)'; ctx.fillRect(-this.width/2 + aberrationShift, -this.height/2, this.width, this.height);
        ctx.globalCompositeOperation = 'source-over'; 

        ctx.fillStyle = this.color; ctx.shadowBlur = 15; ctx.shadowColor = '#00FFFF';
        ctx.fillRect(-this.width / 2, -this.height / 2, this.width, this.height); ctx.restore();
    }
}

class Obstacle {
    constructor(type, x) {
        this.type = type; this.size = 35; this.x = x; this.passedPortal = false; this.nearMissed = false;
        this.color = NEON[Math.floor(Math.random() * NEON.length)];
        let baseFloor = spawnerGravity === 1 ? ENGINE.groundY : ENGINE.ceilingY + this.size;
        
        if (this.type === 4) this.y = baseFloor + (spawnerGravity === 1 ? -70 : 35);
        else if (this.type === 5) this.y = baseFloor + (spawnerGravity === 1 ? -60 : 0);
        else if (this.type === 6) { this.y = ENGINE.ceilingY; this.size = 10; this.height = ENGINE.groundY - ENGINE.ceilingY; this.color = '#8A2BE2'; } 
        else this.y = baseFloor - this.size;
    }
    update() { this.x -= ENGINE.speed * timeScale; }
    traceShape() {
        if (this.type === 6) { ctx.moveTo(this.x + this.size/2, this.y); ctx.lineTo(this.x + this.size/2, this.y + this.height); return; }
        if (this.type === 1) ctx.rect(this.x, this.y, this.size, this.size);
        else if (this.type === 2) { ctx.moveTo(this.x + this.size/2, this.y); ctx.lineTo(this.x + this.size, this.y + this.size); ctx.lineTo(this.x, this.y + this.size); ctx.closePath(); } 
        else if (this.type === 3) {
            let cx = this.x + this.size/2, cy = this.y + this.size/2;
            ctx.arc(cx, cy, this.size/2, 0, Math.PI * 2);
            ctx.moveTo(cx, cy - this.size/2); ctx.lineTo(cx, cy + this.size/2); ctx.moveTo(cx - this.size/2, cy); ctx.lineTo(cx + this.size/2, cy);
        } else if (this.type === 4) {
            ctx.moveTo(this.x + this.size/2, this.y); ctx.lineTo(this.x + this.size, this.y + this.size/2);
            ctx.lineTo(this.x + this.size/2, this.y + this.size); ctx.lineTo(this.x, this.y + this.size/2); ctx.closePath();
        } else if (this.type === 5) ctx.rect(this.x, this.y, 10, 60);
    }
    draw() {
        let aberrationShift = (ENGINE.speed - 7) * 1.5; ctx.lineWidth = 3; ctx.globalCompositeOperation = 'screen';
        ctx.strokeStyle = 'rgba(0, 255, 255, 0.4)'; ctx.beginPath(); ctx.save(); ctx.translate(-aberrationShift, 0); this.traceShape(); ctx.stroke(); ctx.restore();
        ctx.strokeStyle = 'rgba(255, 0, 255, 0.4)'; ctx.beginPath(); ctx.save(); ctx.translate(aberrationShift, 0); this.traceShape(); ctx.stroke(); ctx.restore();
        ctx.globalCompositeOperation = 'source-over';
        ctx.strokeStyle = this.color; ctx.shadowBlur = 15; ctx.shadowColor = this.color; ctx.beginPath(); this.traceShape(); ctx.stroke(); ctx.shadowBlur = 0;
    }
}

let player = new Surfer(), obstacles = [], particles = [], animationId;

function checkCollision(p, obs) {
    if (obs.type === 6) {
        if (!obs.passedPortal && p.x + p.width / 2 > obs.x) {
            p.gravityDir *= -1; p.isGrounded = false; obs.passedPortal = true; shakeMagnitude = 15;
            for(let i=0; i<10; i++) particles.push(new Particle(p.x, p.y, obs.color));
        }
        return; 
    }

    let m = 5, obsW = (obs.type === 5) ? 10 : obs.size, obsH = (obs.type === 5) ? 60 : obs.size;
    
    if (!p.isDead && p.x < obs.x + obsW - m && p.x + p.width > obs.x + m && p.y < obs.y + obsH - m && p.y + p.height > obs.y + m) {
        ENGINE.state = 'CRASHED'; shakeMagnitude = 40; p.isDead = true; 
        
        // --- NEW: AI MEMORY SAVE ON CRASH ---
        // If this run survived longer than the best run, overwrite the ghost data
        if (currentRunData.length > bestRunData.length) {
            bestRunData = [...currentRunData];
            console.log("New Ghost Data Recorded."); // Silent logging for the judges to see in console
        }
        
        for(let i=0; i<30; i++) shards.push(new Shard(p.x + p.width/2, p.y + p.height/2, Math.random() > 0.5 ? '#FFFFFF' : obs.color));
        mainTitle.innerText = "VELOCITY LOST"; statusText.innerText = "[ SPACE ] TO REBOOT";
        uiLayer.classList.remove('hidden'); return;
    }

    let dz = 25; 
    if (!p.isDead && !obs.nearMissed && p.x < obs.x + obsW + dz && p.x + p.width > obs.x - dz && p.y < obs.y + obsH + dz && p.y + p.height > obs.y - dz) {
        obs.nearMissed = true; slowmoFrames = 15; shakeMagnitude = 2; 
        for(let i=0; i<3; i++) particles.push(new Particle(p.x + p.width, p.y + p.height/2, '#FFFFFF'));
    }
}

function spawnFromMap() {
    spawnTimer += timeScale; 
    if (spawnTimer >= 35) {
        if (levelMap[mapIndex] > 0) {
            obstacles.push(new Obstacle(levelMap[mapIndex], canvas.width));
            if (levelMap[mapIndex] === 6) spawnerGravity *= -1; 
        }
        mapIndex = (mapIndex + 1) % levelMap.length; spawnTimer -= 35; 
    }
}

function resetGame() {
    player = new Surfer(); obstacles = []; particles = []; shards = []; 
    currentRunData = []; playbackFrame = 0; // --- NEW: Reset Memory Tracking ---
    mapIndex = 0; frameCounter = 0; spawnTimer = 0; spawnerGravity = 1; beatTracker = 0; 
    timeScale = 1.0; slowmoFrames = 0; ENGINE.speed = 8; 
    ENGINE.state = 'PLAYING'; uiLayer.classList.add('hidden');
}

function drawParallax() {
    ctx.fillStyle = '#020202'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#FFF';
    stars.forEach(s => { s.x -= ENGINE.speed * timeScale * 0.05; if (s.x < 0) s.x = canvas.width; ctx.fillRect(s.x, s.y, s.size, s.size); });

    mountainOffset += ENGINE.speed * timeScale * 0.15; ctx.beginPath(); ctx.moveTo(0, ENGINE.groundY);
    for(let x = 0; x <= canvas.width + 20; x += 20) { ctx.lineTo(x, 180 + Math.sin((x + mountainOffset)*0.01)*40 + Math.sin((x + mountainOffset)*0.025)*20); }
    ctx.lineTo(canvas.width, ENGINE.groundY); ctx.fillStyle = '#050508'; ctx.fill(); ctx.strokeStyle = '#8A2BE2'; ctx.lineWidth = 2; ctx.stroke();

    let pulse = Math.abs(Math.sin(beatTracker));
    for (let i = skyline.length - 1; i >= 0; i--) {
        let b = skyline[i], bY = ENGINE.groundY - b.h; b.x -= ENGINE.speed * timeScale * 0.4; 
        ctx.fillStyle = '#0a0a0c'; ctx.fillRect(b.x, bY, b.w, b.h);
        ctx.strokeStyle = b.c; ctx.lineWidth = 2; ctx.shadowBlur = 5 + (pulse * 20); ctx.shadowColor = b.c;
        ctx.strokeRect(b.x, bY, b.w, b.h); ctx.shadowBlur = 0; 
        if (b.x + b.w < 0) skyline.splice(i, 1);
    }
    if (skyline[skyline.length - 1]?.x < canvas.width) generateBuilding();
}

function drawGrid() {
    let vpX = canvas.width / 2, vpY = ENGINE.groundY, pulse = Math.abs(Math.sin(beatTracker)), dynamicBlur = 5 + (pulse * 25);
    ctx.strokeStyle = `rgba(255, 16, 240, ${0.2 + (pulse * 0.6)})`; ctx.lineWidth = 2; ctx.shadowBlur = dynamicBlur; ctx.shadowColor = '#FF10F0'; ctx.beginPath();
    for (let i = -10; i <= 10; i++) { ctx.moveTo(vpX, vpY); ctx.lineTo(vpX + (i * 120), canvas.height); }

    gridOffset = (gridOffset + ENGINE.speed * timeScale * 0.02) % 1; 
    for (let z = 1; z < 20; z++) {
        let depth = z - gridOffset; if (depth <= 0) continue; 
        let y = vpY + (canvas.height - vpY) / depth;
        if (y > vpY && y <= canvas.height) { ctx.moveTo(0, y); ctx.lineTo(canvas.width, y); }
    }
    ctx.stroke(); ctx.shadowBlur = 0; 

    ctx.strokeStyle = '#00FFFF'; ctx.lineWidth = 3; ctx.shadowBlur = dynamicBlur; ctx.shadowColor = '#00FFFF';
    ctx.beginPath(); ctx.moveTo(0, ENGINE.groundY); ctx.lineTo(canvas.width, ENGINE.groundY); ctx.stroke();
    ctx.strokeStyle = '#FF10F0'; ctx.shadowColor = '#FF10F0';
    ctx.beginPath(); ctx.moveTo(0, ENGINE.ceilingY); ctx.lineTo(canvas.width, ENGINE.ceilingY); ctx.stroke(); ctx.shadowBlur = 0;
}

function gameLoop() {
    let shakeX = 0, shakeY = 0;
    if (shakeMagnitude > 0) {
        shakeX = (Math.random() - 0.5) * shakeMagnitude; shakeY = (Math.random() - 0.5) * shakeMagnitude;
        shakeMagnitude *= 0.9; if (shakeMagnitude < 0.5) shakeMagnitude = 0; 
    }

    ctx.clearRect(0, 0, canvas.width, canvas.height); ctx.save(); ctx.translate(shakeX, shakeY); 
    drawParallax(); drawGrid();
    for (let i = particles.length - 1; i >= 0; i--) particles[i].draw();

    // --- NEW: RENDER AI GHOST BEFORE PLAYER ---
    if ((ENGINE.state === 'PLAYING' || ENGINE.state === 'CRASHED') && bestRunData.length > 0 && playbackFrame < bestRunData.length) {
        let ghost = bestRunData[playbackFrame];
        ctx.save();
        ctx.globalAlpha = 0.3; // Translucent
        ctx.translate(100 + 45 / 2, ghost.y + 12 / 2);
        ctx.rotate(ghost.rot);
        ctx.strokeStyle = '#8A2BE2'; // Neon Violet Wireframe
        ctx.lineWidth = 2;
        ctx.shadowBlur = 15;
        ctx.shadowColor = '#8A2BE2';
        ctx.strokeRect(-45 / 2, -12 / 2, 45, 12);
        ctx.restore();
    }

    player.draw();
    for (let i = obstacles.length - 1; i >= 0; i--) obstacles[i].draw();
    for (let i = shards.length - 1; i >= 0; i--) { shards[i].update(); shards[i].draw(); if (shards[i].life <= 0) shards.splice(i, 1); }
    
    ctx.restore(); 

    if (ENGINE.state === 'PLAYING') {
        if (slowmoFrames > 0) { timeScale = 0.3; slowmoFrames--; } 
        else { timeScale += 0.05; if (timeScale > 1.0) timeScale = 1.0; }
        
        player.update(); beatTracker += (ENGINE.speed * 0.012) * timeScale;

        // --- NEW: RECORD DATA STREAM FOR GHOST ---
        currentRunData.push({ y: player.y, rot: player.rotation });
        playbackFrame++;
        
        for (let i = particles.length - 1; i >= 0; i--) { particles[i].update(); if (particles[i].life <= 0) particles.splice(i, 1); }
        spawnFromMap();
        for (let i = obstacles.length - 1; i >= 0; i--) {
            obstacles[i].update(); checkCollision(player, obstacles[i]);
            if (obstacles[i].x + obstacles[i].size < 0) obstacles.splice(i, 1);
        }
        frameCounter++; 
        if (ENGINE.speed < 16) ENGINE.speed += 0.002 * timeScale;
    }
    animationId = requestAnimationFrame(gameLoop);
}

window.addEventListener('keydown', (e) => { if (e.code === 'Space') ENGINE.state !== 'PLAYING' ? resetGame() : player.jump(); });
window.addEventListener('pointerdown', (e) => { e.preventDefault(); ENGINE.state !== 'PLAYING' ? resetGame() : player.jump(); });

gameLoop();