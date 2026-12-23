// --- CORE ARCHITECTURE ROUTER & SYSTEM LAYER ---
const arcadeApp = {
    activeGame: 'arcade-lobby',
    titles: {
        'arcade-lobby': { title: 'MGames', sub: 'Select a game to play' },
        'game-flag': { title: 'Guess the Flag', sub: 'Identify the country' },
        'game-ttt': { title: 'Tic-Tac-Toe', sub: 'Get 3 in a row' },
        'game-memory': { title: 'Memory Match', sub: 'Find the pairs' },
        'game-snake': { title: 'Retro Snake', sub: 'Eat apples, avoid walls' },
        'game-highlow': { title: 'High-Low', sub: 'Guess the number' },
        'game-flappy': { title: 'Flappy Pixel', sub: 'Flap through obstacle pipes' },
        'game-echo': { title: 'Pattern Echo', sub: 'Watch, then repeat' },
        'game-2048': { title: '2048', sub: 'Merge tiles to reach 2048' },
        'game-reaction': { title: 'Reaction Test', sub: 'Tap when it turns green' }
    },

    init() {
        this.themeToggle = document.getElementById('theme-toggle');
        this.homeBtn = document.getElementById('home-btn');
        this.titleEl = document.getElementById('app-title');
        this.subtitleEl = document.getElementById('app-subtitle');
        this.lobbyCards = document.querySelectorAll('.lobby-card');
        this.sections = document.querySelectorAll('.game-section');

        this.initTheme();
        this.bindGlobalEvents();
        flagGame.preloadInitial(); 
        
        // Push initial state so going back from first game works
        history.replaceState({ page: 'arcade-lobby' }, "", "#arcade-lobby");
    },

    initTheme() {
        const savedTheme = localStorage.getItem('arcade_theme') || 'dark';
        document.documentElement.setAttribute('data-theme', savedTheme);
        this.themeToggle.textContent = savedTheme === 'dark' ? '☀️' : '🌙';
        this.syncCanvasTheme();
    },

    // Caches the current --canvas-bg custom property so canvas-based games (Snake, Flappy)
    // can repaint with the correct theme color without querying computed styles every frame.
    syncCanvasTheme() {
        this.canvasBg = getComputedStyle(document.documentElement).getPropertyValue('--canvas-bg').trim() || '#050507';
    },

    bindGlobalEvents() {
        this.themeToggle.addEventListener('click', () => {
            const current = document.documentElement.getAttribute('data-theme');
            const target = current === 'dark' ? 'light' : 'dark';
            document.documentElement.setAttribute('data-theme', target);
            this.themeToggle.textContent = target === 'dark' ? '☀️' : '🌙';
            localStorage.setItem('arcade_theme', target);
            this.syncCanvasTheme();
        });

        this.homeBtn.addEventListener('click', () => {
            this.navigate('arcade-lobby');
        });

        this.lobbyCards.forEach(card => {
            card.addEventListener('click', () => {
                const target = card.getAttribute('data-target');
                this.navigate(target);
            });
        });

        // Mobile gesture swipe-back compatibility
        window.addEventListener('popstate', (e) => {
            if (e.state && e.state.page) {
                this.switchView(e.state.page);
            } else {
                this.switchView('arcade-lobby');
            }
        });
    },

    navigate(targetId) {
        history.pushState({ page: targetId }, "", `#${targetId}`);
        this.switchView(targetId);
    },

    switchView(targetId) {
        this.cleanupActiveLoops();
        this.activeGame = targetId;

        this.sections.forEach(sec => sec.classList.add('hidden'));
        const activeSection = document.getElementById(targetId);
        activeSection.classList.remove('hidden');
        
        // Trigger structural hardware animation re-flow
        activeSection.classList.remove('animate-fade-in');
        void activeSection.offsetWidth; 
        activeSection.classList.add('animate-fade-in');

        this.titleEl.textContent = this.titles[targetId].title;
        this.subtitleEl.textContent = this.titles[targetId].sub;

        if (targetId === 'arcade-lobby') {
            this.homeBtn.classList.add('hidden');
        } else {
            this.homeBtn.classList.remove('hidden');
            this.bootstrapGame(targetId);
        }
    },

    bootstrapGame(id) {
        if (id === 'game-flag') flagGame.start();
        if (id === 'game-ttt') tttGame.start();
        if (id === 'game-memory') memoryGame.start();
        if (id === 'game-snake') snakeGame.start();
        if (id === 'game-highlow') highLowGame.start();
        if (id === 'game-flappy') flappyGame.start();
        if (id === 'game-echo') echoGame.start();
        if (id === 'game-2048') game2048.start();
        if (id === 'game-reaction') reactionGame.start();
    },

    cleanupActiveLoops() {
        snakeGame.teardown();
        flappyGame.teardown();
        echoGame.teardown();
        reactionGame.teardown();
    }
};

// --- GAME 1: GUESS THE FLAG ---
const flagGame = {
    countryPool: [], remainingCountries: [], currentQuestion: null, score: 0, loaded: false,
    fallbackCountries: [
        { name: "Argentina", code: "ar" }, { name: "Australia", code: "au" }, 
        { name: "Brazil", code: "br" }, { name: "Canada", code: "ca" }, 
        { name: "France", code: "fr" }, { name: "Germany", code: "de" }, 
        { name: "India", code: "in" }, { name: "Japan", code: "jp" }, 
        { name: "Mexico", code: "mx" }, { name: "Pakistan", code: "pk" }, 
        { name: "United Kingdom", code: "gb" }, { name: "United States", code: "us" }
    ].map(item => ({ name: item.name, acceptedNames: [item.name.toLowerCase()], flagUrl: `https://flagcdn.com/w320/${item.code}.png` })),

    preloadInitial() {
        this.els = {
            image: document.getElementById('flag-image'), loading: document.getElementById('loading-container'),
            overlay: document.getElementById('completion-overlay'), input: document.getElementById('country-input'),
            submitBtn: document.getElementById('submit-btn'), nextBtn: document.getElementById('next-btn'),
            feedbackBox: document.getElementById('feedback-box'), feedbackText: document.getElementById('feedback-text'),
            closestMatch: document.getElementById('closest-match-text'), score: document.getElementById('score'),
            progFill: document.getElementById('progress-fill'), progCount: document.getElementById('progress-count'),
            form: document.getElementById('guess-form')
        };
        
        this.els.form.addEventListener('submit', (e) => { e.preventDefault(); this.submit(); });
        this.els.nextBtn.addEventListener('click', () => this.nextRound());
        this.fetchData();
    },

    async fetchData() {
        try {
            const res = await fetch('https://restcountries.com/v3.1/all');
            if (!res.ok) throw new Error();
            const data = await res.json();
            this.countryPool = data.map(item => ({
                name: item.name.common,
                acceptedNames: [
                    item.name.common.toLowerCase(), 
                    ...(item.name.official ? [item.name.official.toLowerCase()] : []), 
                    ...(item.altSpellings ? item.altSpellings.map(s => s.toLowerCase()) : [])
                ],
                flagUrl: item.flags.png || item.flags.svg
            })).filter(c => c.name && c.flagUrl && c.name.toLowerCase() !== 'israel');
        } catch {
            this.countryPool = [...this.fallbackCountries];
        } finally {
            this.loaded = true;
            this.els.loading.classList.add('hidden');
            this.els.image.classList.remove('hidden-opacity');
            this.resetPool();
            
            // Fix: Kickstart the round if the user is already on the flag game view
            if (arcadeApp.activeGame === 'game-flag') {
                this.start();
            }
        }
    },

    resetPool() {
        this.remainingCountries = [...this.countryPool];
        for (let i = this.remainingCountries.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [this.remainingCountries[i], this.remainingCountries[j]] = [this.remainingCountries[j], this.remainingCountries[i]];
        }
    },

    start() {
        if (this.loaded && !this.currentQuestion) this.nextRound();
    },

    nextRound() {
        this.els.feedbackBox.className = "feedback-box hidden";
        this.els.nextBtn.classList.add('hidden'); this.els.submitBtn.classList.remove('hidden');
        this.els.overlay.classList.add('hidden');
        this.els.input.disabled = false; this.els.input.value = "";
        this.els.submitBtn.disabled = false;
        
        if (window.innerWidth > 600) this.els.input.focus();

        if (this.remainingCountries.length === 0) {
            this.els.overlay.classList.remove('hidden'); this.resetPool();
            setTimeout(() => this.nextRound(), 1800); return;
        }

        this.currentQuestion = this.remainingCountries.pop();
        this.els.image.classList.add('hidden-opacity');
        this.els.image.onload = () => this.els.image.classList.remove('hidden-opacity');
        this.els.image.src = this.currentQuestion.flagUrl;

        const seenCount = this.countryPool.length - this.remainingCountries.length;
        this.els.progCount.textContent = `${seenCount}/${this.countryPool.length}`;
        this.els.progFill.style.width = `${(seenCount / this.countryPool.length) * 100}%`;
    },

    similarity(str1, str2) {
        const s1 = str1.toLowerCase().trim(), s2 = str2.toLowerCase().trim();
        const track = Array(s2.length + 1).fill(null).map(() => Array(s1.length + 1).fill(null));
        for (let i = 0; i <= s1.length; i++) track[0][i] = i;
        for (let j = 0; j <= s2.length; j++) track[j][0] = j;
        for (let j = 1; j <= s2.length; j++) {
            for (let i = 1; i <= s1.length; i++) {
                const ind = s1[i - 1] === s2[j - 1] ? 0 : 1;
                track[j][i] = Math.min(track[j][i - 1] + 1, track[j - 1][i] + 1, track[j - 1][i - 1] + ind);
            }
        }
        const maxLen = Math.max(s1.length, s2.length);
        return maxLen === 0 ? 1.0 : (maxLen - track[s2.length][s1.length]) / maxLen;
    },

    submit() {
        const guess = this.els.input.value.trim();
        if (!guess || this.els.input.disabled) return;

        this.els.input.disabled = true;
        this.els.submitBtn.classList.add('hidden'); this.els.nextBtn.classList.remove('hidden');

        let bestAcc = 0;
        this.currentQuestion.acceptedNames.forEach(n => bestAcc = Math.max(bestAcc, this.similarity(guess, n)));

        if (bestAcc >= 0.82) {
            this.score++; this.els.score.textContent = this.score;
            this.els.feedbackBox.className = "feedback-box correct"; this.els.feedbackText.textContent = "✓ Correct!";
            this.els.closestMatch.textContent = bestAcc < 1.0 ? `Accepted: ${this.currentQuestion.name}` : "";
        } else {
            this.score = 0; this.els.score.textContent = this.score;
            this.els.feedbackBox.className = "feedback-box wrong"; this.els.feedbackText.textContent = "✕ Wrong";
            this.els.closestMatch.textContent = `It was: ${this.currentQuestion.name}`;
        }
    }
};

// --- GAME 2: TIC-TAC-TOE ---
const tttGame = {
    board: Array(9).fill(null), player: 'X', active: true, mode: 'pvp', binded: false,

    start() {
        if (!this.binded) {
            this.cells = document.querySelectorAll('.ttt-cell');
            this.feedback = document.getElementById('ttt-feedback');
            this.modeSelect = document.getElementById('ttt-mode');
            document.getElementById('ttt-reset').addEventListener('click', () => this.reset());
            this.modeSelect.addEventListener('change', (e) => { this.mode = e.target.value; this.reset(); });
            this.cells.forEach(c => c.addEventListener('click', () => this.cellClick(c.dataset.index)));
            this.binded = true;
        }
        this.reset();
    },

    cellClick(idx) {
        if (!this.active || this.board[idx]) return;
        
        // Block interaction if bot processing loop is active
        if (this.mode !== 'pvp' && this.player === 'O') return;
        
        this.commitMove(idx, this.player);
        
        if (this.active && this.mode !== 'pvp' && this.player === 'O') {
            setTimeout(() => this.engineMove(), 280);
        }
    },

    commitMove(idx, symbol) {
        this.board[idx] = symbol;
        this.cells[idx].textContent = symbol;
        this.cells[idx].classList.add(symbol.toLowerCase());

        if (this.checkWin(this.board, symbol)) {
            let winBanner = this.mode === 'pvp' ? `Player ${symbol} Won! 🎉` : (symbol === 'X' ? 'You Won! 🎉' : 'Bot Won! 🤖');
            this.end(winBanner, symbol === 'X' ? 'correct' : 'wrong');
        } else if (this.board.every(b => b !== null)) {
            this.end("Draw! 🤝", "wrong");
        } else {
            this.player = this.player === 'X' ? 'O' : 'X';
        }
    },

    engineMove() {
        if (!this.active) return;
        let choice;
        const available = this.board.map((v, i) => v === null ? i : null).filter(v => v !== null);
        
        if (this.mode === 'easy') {
            choice = available[Math.floor(Math.random() * available.length)];
        } else {
            choice = this.minimax([...this.board], 'O').index;
        }
        if (choice !== undefined && choice !== null) this.commitMove(choice, 'O');
    },

    minimax(virtualBoard, currentAgent) {
        const free = virtualBoard.map((v, i) => v === null ? i : null).filter(v => v !== null);
        if (this.checkWin(virtualBoard, 'X')) return { score: -10 };
        if (this.checkWin(virtualBoard, 'O')) return { score: 10 };
        if (free.length === 0) return { score: 0 };

        const scenarios = [];
        for (let i = 0; i < free.length; i++) {
            const index = free[i];
            const originalValue = virtualBoard[index];
            virtualBoard[index] = currentAgent;

            const scoreOutcome = currentAgent === 'O' 
                ? this.minimax(virtualBoard, 'X').score 
                : this.minimax(virtualBoard, 'O').score;

            virtualBoard[index] = originalValue; 
            scenarios.push({ index, score: scoreOutcome });
        }

        let dynamicIndex = currentAgent === 'O' ? -10000 : 10000;
        let targetedMove = 0;

        for (let i = 0; i < scenarios.length; i++) {
            if (currentAgent === 'O') {
                if (scenarios[i].score > dynamicIndex) { dynamicIndex = scenarios[i].score; targetedMove = i; }
            } else {
                if (scenarios[i].score < dynamicIndex) { dynamicIndex = scenarios[i].score; targetedMove = i; }
            }
        }
        return scenarios[targetedMove];
    },

    checkWin(b, p) {
        const paths = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
        return paths.some(path => path.every(cellIdx => b[cellIdx] === p));
    },

    end(msg, statusClass) {
        this.active = false;
        this.feedback.textContent = msg;
        this.feedback.className = `feedback-box ${statusClass}`;
        this.feedback.classList.remove('hidden');
    },

    reset() {
        this.board.fill(null); this.player = 'X'; this.active = true;
        this.feedback.className = "feedback-box hidden";
        this.cells.forEach(c => { c.textContent = ""; c.className = "ttt-cell"; });
    }
};

// --- GAME 3: MEMORY MATCH ---
const memoryGame = {
    icons: ['🚀','🎮','🔥','🍕','🎸','👻','🥑','👽'],
    deck: [], open: [], resolved: 0, actions: 0, lock: false, binded: false,

    start() {
        if (!this.binded) {
            this.grid = document.getElementById('memory-grid');
            this.movesEl = document.getElementById('memory-moves');
            this.feedback = document.getElementById('memory-feedback');
            document.getElementById('memory-reset').addEventListener('click', () => this.start());
            this.binded = true;
        }
        this.buildDeck();
    },

    buildDeck() {
        this.grid.innerHTML = ""; this.open = []; this.resolved = 0; this.actions = 0; this.lock = false;
        this.movesEl.textContent = "0"; this.feedback.classList.add('hidden');
        this.deck = [...this.icons, ...this.icons].sort(() => Math.random() - 0.5);

        this.deck.forEach((emoji, index) => {
            const element = document.createElement('div');
            element.className = "memory-card"; element.dataset.index = index;
            element.innerHTML = `
                <div class="memory-face memory-front"></div>
                <div class="memory-face memory-back">${emoji}</div>
            `;
            element.addEventListener('click', () => this.reveal(element, emoji));
            this.grid.appendChild(element);
        });
    },

    reveal(card, symbol) {
        if (this.lock || card.classList.contains('flipped') || this.open.length >= 2) return;
        card.classList.add('flipped');
        this.open.push({ card, symbol });

        if (this.open.length === 2) {
            this.actions++; this.movesEl.textContent = this.actions;
            this.lock = true;
            setTimeout(() => this.evaluate(), 600);
        }
    },

    evaluate() {
        const [first, second] = this.open;
        if (first.symbol === second.symbol) {
            this.resolved += 2;
            if (this.resolved === this.deck.length) this.feedback.classList.remove('hidden');
        } else {
            first.card.classList.remove('flipped'); second.card.classList.remove('flipped');
        }
        this.open = []; this.lock = false;
    }
};

// --- GAME 4: RETRO SNAKE ---
const snakeGame = {
    ctx: null, pulse: null, trail: [], apple: {}, dx: 15, dy: 0, points: 0, size: 15, binded: false,
    touchStartX: 0, touchStartY: 0,

    start() {
        if (!this.binded) {
            this.canvas = document.getElementById('snake-canvas');
            this.ctx = this.canvas.getContext('2d');
            this.boardScore = document.getElementById('snake-score');
            this.overlay = document.getElementById('snake-overlay');
            
            document.getElementById('snake-start').addEventListener('click', () => this.launch());
            document.addEventListener('keydown', (e) => this.interceptKeys(e));

            // On-screen D-pad controls (touch/mobile-friendly alternative to keyboard arrows)
            const dpadMap = { 'snake-up': 'UP', 'snake-down': 'DOWN', 'snake-left': 'LEFT', 'snake-right': 'RIGHT' };
            Object.keys(dpadMap).forEach(btnId => {
                document.getElementById(btnId).addEventListener('click', () => {
                    if (this.overlay.classList.contains('hidden') === false) return;
                    this.redirect(dpadMap[btnId]);
                });
            });

            // Swipe Input System for Touch Devices
            this.canvas.addEventListener('touchstart', (e) => {
                if (this.overlay.classList.contains('hidden') === false) return;
                this.touchStartX = e.touches[0].clientX;
                this.touchStartY = e.touches[0].clientY;
            }, { passive: true });

            this.canvas.addEventListener('touchmove', (e) => {
                // Blocks vertical browser bounce scrolls ONLY inside the running canvas frame
                if (this.overlay.classList.contains('hidden') && e.cancelable) {
                    e.preventDefault();
                }
            }, { passive: false });

            this.canvas.addEventListener('touchend', (e) => {
                if (this.overlay.classList.contains('hidden') === false) return;
                
                const diffX = e.changedTouches[0].clientX - this.touchStartX;
                const diffY = e.changedTouches[0].clientY - this.touchStartY;
                const threshold = 35; // Min distance requirement for a swipe registration

                if (Math.max(Math.abs(diffX), Math.abs(diffY)) < threshold) return;

                if (Math.abs(diffX) > Math.abs(diffY)) {
                    if (diffX > 0) this.redirect('RIGHT');
                    else this.redirect('LEFT');
                } else {
                    if (diffY > 0) this.redirect('DOWN');
                    else this.redirect('UP');
                }
            }, { passive: true });

            this.binded = true;
        }
        this.clearCanvas();
        this.overlay.classList.remove('hidden');
    },

    launch() {
        this.overlay.classList.add('hidden');
        this.trail = [{ x: 150, y: 150 }, { x: 135, y: 150 }, { x: 120, y: 150 }];
        this.dx = 15; this.dy = 0; this.points = 0; this.boardScore.textContent = "0";
        this.dropApple();
        
        if (this.pulse) clearInterval(this.pulse);
        this.pulse = setInterval(() => this.renderTick(), 100);
    },

    dropApple() {
        this.apple = {
            x: Math.floor(Math.random() * (this.canvas.width / this.size)) * this.size,
            y: Math.floor(Math.random() * (this.canvas.height / this.size)) * this.size
        };
    },

    interceptKeys(e) {
        if (arcadeApp.activeGame !== 'game-snake' || this.overlay.classList.contains('hidden') === false) return;
        if (['ArrowUp', 'KeyW'].includes(e.code)) { e.preventDefault(); this.redirect('UP'); }
        if (['ArrowDown', 'KeyS'].includes(e.code)) { e.preventDefault(); this.redirect('DOWN'); }
        if (['ArrowLeft', 'KeyA'].includes(e.code)) { e.preventDefault(); this.redirect('LEFT'); }
        if (['ArrowRight', 'KeyD'].includes(e.code)) { e.preventDefault(); this.redirect('RIGHT'); }
    },

    redirect(heading) {
        if (heading === 'UP' && this.dy !== 15) { this.dx = 0; this.dy = -15; }
        if (heading === 'DOWN' && this.dy !== -15) { this.dx = 0; this.dy = 15; }
        if (heading === 'LEFT' && this.dx !== 15) { this.dx = -15; this.dy = 0; }
        if (heading === 'RIGHT' && this.dx !== -15) { this.dx = 15; this.dy = 0; }
    },

    renderTick() {
        const head = { x: this.trail[0].x + this.dx, y: this.trail[0].y + this.dy };

        if (head.x < 0 || head.x >= this.canvas.width || head.y < 0 || head.y >= this.canvas.height || this.trail.some(t => t.x === head.x && t.y === head.y)) {
            this.teardown(); return;
        }

        this.trail.unshift(head);
        if (head.x === this.apple.x && head.y === this.apple.y) {
            this.points += 10; this.boardScore.textContent = this.points; this.dropApple();
        } else {
            this.trail.pop();
        }

        this.clearCanvas();
        this.ctx.fillStyle = '#ef4444'; this.ctx.fillRect(this.apple.x, this.apple.y, this.size - 1, this.size - 1);
        this.ctx.fillStyle = '#22c55e'; this.trail.forEach(t => this.ctx.fillRect(t.x, t.y, this.size - 1, this.size - 1));
    },

    clearCanvas() {
        this.ctx.fillStyle = arcadeApp.canvasBg || '#050507'; this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    },

    teardown() {
        if (this.pulse) clearInterval(this.pulse);
        if (this.overlay) this.overlay.classList.remove('hidden');
    }
};

// --- GAME 5: HIGH-LOW ---
const highLowGame = {
    target: 0, left: 7, binded: false,

    start() {
        if (!this.binded) {
            this.form = document.getElementById('hl-form');
            this.input = document.getElementById('hl-input');
            this.submitBtn = document.getElementById('hl-submit');
            this.resetBtn = document.getElementById('hl-reset');
            this.leftEl = document.getElementById('hl-attempts');
            this.feedback = document.getElementById('hl-feedback');
            this.historyLog = document.getElementById('hl-log');

            this.form.addEventListener('submit', (e) => { e.preventDefault(); this.process(); });
            this.resetBtn.addEventListener('click', () => this.start());
            this.binded = true;
        }
        this.target = Math.floor(Math.random() * 100) + 1;
        this.left = 7; this.leftEl.textContent = this.left;
        this.historyLog.innerHTML = ""; this.input.value = "";
        this.input.disabled = false; this.submitBtn.disabled = false;
        this.resetBtn.classList.add('hidden');
        this.feedback.className = "feedback-box"; this.feedback.textContent = "Guess a number between 1 and 100";
    },

    process() {
        const val = parseInt(this.input.value);
        if (isNaN(val) || val < 1 || val > 100) return;
        this.input.value = ""; this.left--; this.leftEl.textContent = this.left;

        const row = document.createElement('div'); row.className = "log-item";

        if (val === this.target) {
            row.className += " log-correct"; row.innerHTML = `<span>Guess: ${val}</span><span>🎉 Correct!</span>`;
            this.historyLog.prepend(row); this.stop(true);
        } else if (this.left === 0) {
            row.className += " log-high"; row.innerHTML = `<span>Guess: ${val}</span><span>Game Over</span>`;
            this.historyLog.prepend(row); this.stop(false);
        } else {
            const isHigh = val > this.target;
            row.className += isHigh ? " log-high" : " log-low";
            row.innerHTML = `<span>Guess: ${val}</span><span>${isHigh ? 'Too High ⬇️' : 'Too Low ⬆️'}</span>`;
            this.feedback.textContent = isHigh ? "Too High!" : "Too Low!";
            this.historyLog.prepend(row);
        }
    },

    stop(victory) {
        this.input.disabled = true; this.submitBtn.disabled = true;
        this.resetBtn.classList.remove('hidden');
        this.feedback.className = `feedback-box ${victory ? 'correct' : 'wrong'}`;
        this.feedback.textContent = victory ? `Correct! The number was ${this.target}.` : `Out of tries! The number was ${this.target}.`;
    }
};

// --- GAME 6: FLAPPY PIXEL ---
const flappyGame = {
    ctx: null, pulse: null, bird: { y: 150, velocity: 0 }, pipes: [], points: 0, binded: false,
    gravity: 0.35, jumpForce: -5.5, pipeWidth: 40, pipeGap: 95, pipeSpeed: 2.5,

    start() {
        if (!this.binded) {
            this.canvas = document.getElementById('flappy-canvas');
            this.ctx = this.canvas.getContext('2d');
            this.boardScore = document.getElementById('flappy-score');
            this.overlay = document.getElementById('flappy-overlay');

            document.getElementById('flappy-start').addEventListener('click', () => this.launch());
            
            const handleAction = (e) => {
                if (arcadeApp.activeGame !== 'game-flappy' || this.overlay.classList.contains('hidden') === false) return;
                if (e.cancelable) e.preventDefault();
                this.flap();
            };

            this.canvas.addEventListener('touchstart', handleAction, { passive: false });
            this.canvas.addEventListener('mousedown', handleAction);
            document.addEventListener('keydown', (e) => {
                if (arcadeApp.activeGame !== 'game-flappy' || this.overlay.classList.contains('hidden') === false) return;
                if (['Space', 'ArrowUp', 'KeyW'].includes(e.code)) {
                    e.preventDefault();
                    this.flap();
                }
            });

            this.binded = true;
        }
        this.clearCanvas();
        this.overlay.classList.remove('hidden');
    },

    launch() {
        this.overlay.classList.add('hidden');
        this.bird = { y: 120, velocity: 0 };
        this.pipes = [];
        this.points = 0;
        this.boardScore.textContent = "0";
        this.spawnPipe(300);
        this.spawnPipe(460);

        if (this.pulse) clearInterval(this.pulse);
        this.pulse = setInterval(() => this.renderTick(), 20);
    },

    flap() {
        this.bird.velocity = this.jumpForce;
    },

    spawnPipe(startX) {
        const minH = 40;
        const maxH = 300 - this.pipeGap - minH;
        const topHeight = Math.floor(Math.random() * (maxH - minH + 1)) + minH;
        this.pipes.push({ x: startX, top: topHeight, passed: false });
    },

    renderTick() {
        this.bird.velocity += this.gravity;
        this.bird.y += this.bird.velocity;

        if (this.bird.y - 8 < 0 || this.bird.y + 8 > this.canvas.height) {
            this.teardown(); return;
        }

        this.pipes.forEach(p => p.x -= this.pipeSpeed);

        if (this.pipes.length > 0 && this.pipes[this.pipes.length - 1].x < this.canvas.width - 160) {
            this.spawnPipe(this.canvas.width);
        }

        if (this.pipes.length > 0 && this.pipes[0].x < -this.pipeWidth) {
            this.pipes.shift();
        }

        const bX = 60;
        const bY = this.bird.y;
        const bRadius = 8;

        for (let i = 0; i < this.pipes.length; i++) {
            const p = this.pipes[i];
            if (bX + bRadius > p.x && bX - bRadius < p.x + this.pipeWidth) {
                if (bY - bRadius < p.top || bY + bRadius > p.top + this.pipeGap) {
                    this.teardown(); return;
                }
            }
            if (!p.passed && p.x + this.pipeWidth < bX) {
                p.passed = true;
                this.points++;
                this.boardScore.textContent = this.points;
            }
        }

        this.clearCanvas();

        // Draw obstacle pipes
        this.ctx.fillStyle = '#3b82f6';
        this.pipes.forEach(p => {
            this.ctx.fillRect(p.x, 0, this.pipeWidth, p.top);
            this.ctx.fillRect(p.x, p.top + this.pipeGap, this.pipeWidth, this.canvas.height - (p.top + this.pipeGap));
        });

        // Draw bird 
        this.ctx.fillStyle = '#f59e0b';
        this.ctx.beginPath();
        this.ctx.arc(bX, bY, bRadius, 0, Math.PI * 2);
        this.ctx.fill();
        
        // Face detail expressions
        this.ctx.fillStyle = '#ffffff';
        this.ctx.fillRect(bX + 2, bY - 4, 3, 3);
        this.ctx.fillStyle = '#000000';
        this.ctx.fillRect(bX + 4, bY - 4, 1, 1);
        this.ctx.fillStyle = '#ef4444';
        this.ctx.fillRect(bX + 5, bY, 4, 3);
    },

    clearCanvas() {
        this.ctx.fillStyle = arcadeApp.canvasBg || '#050507';
        this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    },

    teardown() {
        if (this.pulse) clearInterval(this.pulse);
        if (this.overlay) this.overlay.classList.remove('hidden');
    }
};

// --- GAME 7: PATTERN ECHO ---
const echoGame = {
    sequence: [], step: 0, round: 0, best: 0, state: 'idle', // idle | showing | input | over
    timers: [], audioCtx: null, muted: false, binded: false,
    tones: [261.63, 329.63, 392.00, 523.25], // C4, E4, G4, C5

    start() {
        if (!this.binded) {
            this.pads = document.querySelectorAll('.echo-pad');
            this.board = document.getElementById('echo-board');
            this.status = document.getElementById('echo-status');
            this.roundEl = document.getElementById('echo-round');
            this.bestEl = document.getElementById('echo-best');
            this.startBtn = document.getElementById('echo-start');
            this.muteBtn = document.getElementById('echo-mute');

            try {
                this.best = parseInt(localStorage.getItem('echo_best'), 10) || 0;
                this.muted = localStorage.getItem('echo_muted') === '1';
            } catch { /* storage unavailable: keep defaults */ }

            this.pads.forEach(pad => {
                pad.addEventListener('pointerdown', (e) => {
                    e.preventDefault();
                    this.press(Number(pad.dataset.pad));
                });
            });
            this.startBtn.addEventListener('click', () => this.begin());
            this.muteBtn.addEventListener('click', () => this.toggleMute());

            // Keyboard: keys 1-4 map to the four pads
            document.addEventListener('keydown', (e) => {
                if (arcadeApp.activeGame !== 'game-echo' || e.key.length !== 1) return;
                const idx = '1234'.indexOf(e.key);
                if (idx > -1) this.press(idx);
            });

            this.binded = true;
        }

        this.clearTimers();
        this.sequence = []; this.step = 0; this.round = 0; this.state = 'idle';
        this.roundEl.textContent = '0'; this.bestEl.textContent = this.best;
        this.board.classList.add('locked');
        this.pads.forEach(p => p.classList.remove('lit'));
        this.setStatus('Watch the pattern, then repeat it', '');
        this.startBtn.textContent = 'Start Game'; this.startBtn.disabled = false;
        this.renderMute();
    },

    begin() {
        this.ensureAudio();
        this.clearTimers();
        this.sequence = []; this.round = 0;
        this.startBtn.textContent = 'Playing...'; this.startBtn.disabled = true;
        this.nextRound();
    },

    nextRound() {
        this.round++;
        this.roundEl.textContent = this.round;
        this.sequence.push(Math.floor(Math.random() * 4));
        this.step = 0; this.state = 'showing';
        this.board.classList.add('locked');
        this.setStatus('Watch closely...', '');

        // The sequence gets faster as rounds go on
        const dur = Math.max(180, 460 - this.round * 20);
        const gap = Math.max(100, 200 - this.round * 8);
        const lead = 700;

        this.sequence.forEach((pad, i) => {
            this.later(() => this.flash(pad, dur), lead + i * (dur + gap));
        });
        this.later(() => {
            this.state = 'input';
            this.board.classList.remove('locked');
            this.setStatus('Your turn!', '');
        }, lead + this.sequence.length * (dur + gap));
    },

    press(i) {
        if (this.state !== 'input') return;
        this.ensureAudio();

        if (i !== this.sequence[this.step]) {
            this.pads[i].classList.add('lit');
            this.later(() => this.pads[i].classList.remove('lit'), 250);
            this.gameOver();
            return;
        }

        this.flash(i, 220);
        this.step++;

        if (this.step === this.sequence.length) {
            this.state = 'showing';
            this.board.classList.add('locked');
            if (this.round > this.best) {
                this.best = this.round;
                this.bestEl.textContent = this.best;
                try { localStorage.setItem('echo_best', String(this.best)); } catch { /* ignore */ }
            }
            this.setStatus('✓ Nice!', 'correct');
            this.later(() => this.nextRound(), 1000);
        }
    },

    gameOver() {
        this.state = 'over';
        this.board.classList.add('locked');
        this.board.classList.remove('shake');
        void this.board.offsetWidth; // restart the shake animation
        this.board.classList.add('shake');
        this.tone(110, 0.45, 'sawtooth', 0.12);

        const cleared = this.round - 1;
        this.setStatus(
            cleared > 0 ? `Game over! You cleared ${cleared} round${cleared === 1 ? '' : 's'}` : 'Game over! Give it another go',
            'wrong'
        );
        this.startBtn.textContent = 'Play Again'; this.startBtn.disabled = false;
    },

    flash(i, ms) {
        this.pads[i].classList.add('lit');
        this.tone(this.tones[i], ms / 1000);
        this.later(() => this.pads[i].classList.remove('lit'), ms);
    },

    setStatus(msg, cls) {
        this.status.textContent = msg;
        this.status.className = `feedback-box ${cls}`.trim();
    },

    // --- timers ---
    later(fn, ms) { this.timers.push(setTimeout(fn, ms)); },
    clearTimers() { this.timers.forEach(clearTimeout); this.timers = []; },

    // --- sound (Web Audio, no files needed) ---
    ensureAudio() {
        try {
            const Ctx = window.AudioContext || window.webkitAudioContext;
            if (!Ctx) return;
            if (!this.audioCtx) this.audioCtx = new Ctx();
            if (this.audioCtx.state === 'suspended') this.audioCtx.resume();
        } catch { /* audio unavailable */ }
    },

    tone(freq, seconds, type = 'sine', volume = 0.18) {
        if (this.muted || !this.audioCtx) return;
        try {
            const ctx = this.audioCtx, t = ctx.currentTime;
            const osc = ctx.createOscillator(), gain = ctx.createGain();
            osc.type = type; osc.frequency.value = freq;
            gain.gain.setValueAtTime(0.0001, t);
            gain.gain.exponentialRampToValueAtTime(volume, t + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
            osc.connect(gain); gain.connect(ctx.destination);
            osc.start(t); osc.stop(t + seconds + 0.05);
        } catch { /* ignore */ }
    },

    toggleMute() {
        this.muted = !this.muted;
        try { localStorage.setItem('echo_muted', this.muted ? '1' : '0'); } catch { /* ignore */ }
        this.renderMute();
    },

    renderMute() {
        this.muteBtn.textContent = this.muted ? '🔇' : '🔊';
        this.muteBtn.setAttribute('aria-label', this.muted ? 'Turn sound on' : 'Turn sound off');
    },

    teardown() {
        this.clearTimers();
        this.state = 'idle';
    }
};

// --- GAME 8: 2048 ---
const game2048 = {
    grid: [], score: 0, best: 0, won: false, over: false,
    tiles: [], pending: [], timer: null, binded: false,
    startX: 0, startY: 0, tracking: false,
    slideMs: 110, // keep in sync with the .g2048-tile transition

    start() {
        if (!this.binded) {
            this.boardEl = document.getElementById('g2048-board');
            this.scoreEl = document.getElementById('g2048-score');
            this.bestEl = document.getElementById('g2048-best');
            this.feedback = document.getElementById('g2048-feedback');

            try { this.best = parseInt(localStorage.getItem('g2048_best'), 10) || 0; } catch { /* ignore */ }

            // Static background of 16 empty slots
            const bg = document.createElement('div');
            bg.className = 'g2048-bg';
            for (let i = 0; i < 16; i++) bg.appendChild(document.createElement('div'));
            this.boardEl.appendChild(bg);

            document.getElementById('g2048-reset').addEventListener('click', () => this.newGame());

            // Keyboard: arrow keys or WASD
            const keyMap = {
                ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
                ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right'
            };
            document.addEventListener('keydown', (e) => {
                if (arcadeApp.activeGame !== 'game-2048' || !keyMap[e.code]) return;
                e.preventDefault();
                if (!e.repeat) this.move(keyMap[e.code]);
            });

            // Swipe / drag: the move fires as soon as the gesture is clear, without waiting for release
            this.boardEl.addEventListener('pointerdown', (e) => {
                this.startX = e.clientX; this.startY = e.clientY; this.tracking = true;
                if (this.boardEl.setPointerCapture) this.boardEl.setPointerCapture(e.pointerId);
            });
            const swipe = (e) => {
                if (!this.tracking) return;
                const dx = e.clientX - this.startX, dy = e.clientY - this.startY;
                if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
                this.tracking = false;
                if (Math.abs(dx) > Math.abs(dy)) this.move(dx > 0 ? 'right' : 'left');
                else this.move(dy > 0 ? 'down' : 'up');
            };
            this.boardEl.addEventListener('pointermove', swipe);
            this.boardEl.addEventListener('pointerup', (e) => { swipe(e); this.tracking = false; });
            this.boardEl.addEventListener('pointercancel', () => { this.tracking = false; });

            this.binded = true;
        }
        this.newGame();
    },

    newGame() {
        this.settle();
        this.grid = Array.from({ length: 4 }, () => Array(4).fill(0));
        this.score = 0; this.won = false; this.over = false;
        this.feedback.className = 'feedback-box hidden';
        this.spawn(); this.spawn();
        this.syncTiles();
        this.updateScore(0);
    },

    // Rebuild all tile elements from the grid
    syncTiles() {
        this.tiles.flat().forEach(tile => tile && tile.el.remove());
        this.tiles = this.grid.map((row, r) => row.map((v, c) => v ? this.createTile(v, r, c) : null));
    },

    createTile(value, r, c) {
        const el = document.createElement('div');
        const face = document.createElement('div');
        el.className = 'g2048-tile';
        el.appendChild(face);
        const tile = { el, face };
        this.paint(tile, value, 'pop');
        this.place(tile, r, c);
        this.boardEl.appendChild(el);
        return tile;
    },

    paint(tile, value, effect) {
        const digits = String(value).length;
        tile.face.textContent = value;
        tile.face.className = `g2048-face t${value > 2048 ? 'super' : value}`
            + (digits >= 3 ? ` d${digits}` : '') + ` ${effect}`;
    },

    place(tile, r, c) {
        tile.el.style.transform = `translate(calc(${c} * (100% + var(--gap))), calc(${r} * (100% + var(--gap))))`;
    },

    // Finish any merge that is still animating (so fast input never gets blocked)
    settle() {
        clearTimeout(this.timer);
        this.pending.forEach(finish => finish());
        this.pending = [];
    },

    spawn() {
        const empty = [];
        for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) if (this.grid[r][c] === 0) empty.push([r, c]);
        if (empty.length === 0) return null;
        const [r, c] = empty[Math.floor(Math.random() * empty.length)];
        this.grid[r][c] = Math.random() < 0.9 ? 2 : 4;
        return [r, c];
    },

    // Cell coordinates for position j along line i, where j = 0 is the edge tiles slide toward
    coord(dir, i, j) {
        if (dir === 'left') return [i, j];
        if (dir === 'right') return [i, 3 - j];
        if (dir === 'up') return [j, i];
        return [3 - j, i];
    },

    // "from" lists which original positions ended up in each output slot
    slideLine(line) {
        const src = [0, 1, 2, 3].filter(j => line[j] !== 0);
        const out = [], from = [];
        let gained = 0;
        for (let k = 0; k < src.length; k++) {
            const v = line[src[k]];
            if (k + 1 < src.length && line[src[k + 1]] === v) {
                out.push(v * 2); from.push([src[k], src[k + 1]]); gained += v * 2; k++;
            } else {
                out.push(v); from.push([src[k]]);
            }
        }
        while (out.length < 4) out.push(0);
        return { line: out, gained, from };
    },

    move(dir) {
        if (this.over) return;
        this.settle();

        let moved = false, gained = 0;
        const next = Array.from({ length: 4 }, () => Array(4).fill(null));
        const merges = [];

        for (let i = 0; i < 4; i++) {
            const coords = [0, 1, 2, 3].map(j => this.coord(dir, i, j));
            const res = this.slideLine(coords.map(([r, c]) => this.grid[r][c]));

            res.from.forEach((sources, k) => {
                const [r, c] = coords[k];
                const [first, second] = sources.map(j => this.tiles[coords[j][0]][coords[j][1]]);
                if (sources.length > 1 || sources[0] !== k) moved = true;
                this.place(first, r, c);
                next[r][c] = first;
                if (second) {
                    this.place(second, r, c);
                    merges.push({ keep: first, drop: second, value: res.line[k] });
                }
            });
            res.line.forEach((v, j) => { const [r, c] = coords[j]; this.grid[r][c] = v; });
            gained += res.gained;
        }
        if (!moved) return;

        this.tiles = next;
        this.pending = merges.map(m => () => {
            m.drop.el.remove();
            this.paint(m.keep, m.value, 'merge');
        });
        this.timer = setTimeout(() => this.settle(), this.slideMs);

        const spot = this.spawn();
        if (spot) this.tiles[spot[0]][spot[1]] = this.createTile(this.grid[spot[0]][spot[1]], spot[0], spot[1]);

        this.score += gained;
        this.updateScore(gained);

        if (!this.won && this.grid.some(row => row.some(v => v >= 2048))) {
            this.won = true;
            this.feedback.className = 'feedback-box correct';
            this.feedback.textContent = '🎉 You made 2048! Keep going for a higher score.';
        }
        if (!this.canMove()) {
            this.over = true;
            this.feedback.className = 'feedback-box wrong';
            this.feedback.textContent = `Game over! No moves left. Score: ${this.score}`;
        }
    },

    canMove() {
        for (let r = 0; r < 4; r++) {
            for (let c = 0; c < 4; c++) {
                const v = this.grid[r][c];
                if (v === 0) return true;
                if (c < 3 && v === this.grid[r][c + 1]) return true;
                if (r < 3 && v === this.grid[r + 1][c]) return true;
            }
        }
        return false;
    },

    updateScore(gained) {
        if (this.score > this.best) {
            this.best = this.score;
            try { localStorage.setItem('g2048_best', String(this.best)); } catch { /* ignore */ }
        }
        this.scoreEl.textContent = this.score;
        this.bestEl.textContent = this.best;
        if (gained > 0) {
            const pop = document.createElement('span');
            pop.className = 'g2048-gain';
            pop.textContent = `+${gained}`;
            this.scoreEl.parentElement.appendChild(pop);
            setTimeout(() => pop.remove(), 600);
        }
    }
};

// --- GAME 9: REACTION TEST ---
const reactionGame = {
    state: 'idle', timer: null, readyAt: 0, lockUntil: 0,
    attempts: [], best: null, binded: false,

    start() {
        if (!this.binded) {
            this.pad = document.getElementById('rt-pad');
            this.mainEl = document.getElementById('rt-main');
            this.subEl = document.getElementById('rt-sub');
            this.bestEl = document.getElementById('rt-best');
            this.avgEl = document.getElementById('rt-avg');
            this.historyEl = document.getElementById('rt-history');

            try {
                const saved = parseInt(localStorage.getItem('reaction_best'), 10);
                this.best = saved > 0 ? saved : null;
            } catch { /* ignore */ }

            this.pad.addEventListener('pointerdown', (e) => {
                e.preventDefault();
                this.tap(e.timeStamp || performance.now());
            });
            document.addEventListener('keydown', (e) => {
                if (arcadeApp.activeGame !== 'game-reaction') return;
                if (e.target && e.target.closest && e.target.closest('button')) return;
                if (e.code === 'Space' || e.code === 'Enter') {
                    e.preventDefault();
                    if (!e.repeat) this.tap(e.timeStamp || performance.now());
                }
            });
            document.getElementById('rt-reset').addEventListener('click', () => this.resetStats());

            this.binded = true;
        }
        this.teardown();
        this.attempts = [];
        this.setState('idle');
        this.updateStats();
    },

    tap(now) {
        if (this.state === 'wait') {
            clearTimeout(this.timer);
            this.lockUntil = now + 300;
            this.setState('early');
        } else if (this.state === 'go') {
            const ms = Math.max(1, Math.round(now - this.readyAt));
            this.record(ms);
            this.lockUntil = now + 300;
            this.setState('result', ms);
        } else if (now >= this.lockUntil) {
            this.beginWait();
        }
    },

    beginWait() {
        this.setState('wait');
        const delay = 1500 + Math.random() * 3000;
        this.timer = setTimeout(() => {
            this.setState('go');
            this.readyAt = performance.now();
        }, delay);
    },

    record(ms) {
        this.attempts.push(ms);
        if (this.attempts.length > 5) this.attempts.shift();
        if (this.best === null || ms < this.best) {
            this.best = ms;
            try { localStorage.setItem('reaction_best', String(ms)); } catch { /* ignore */ }
        }
        this.updateStats();
    },

    setState(state, ms) {
        this.state = state;
        const classes = { idle: 'rt-idle', wait: 'rt-wait', go: 'rt-go', early: 'rt-early', result: 'rt-idle' };
        this.pad.className = `reaction-pad ${classes[state]}`;

        if (state === 'idle') {
            this.mainEl.textContent = 'Tap to start';
            this.subEl.textContent = 'Wait for green, then tap as fast as you can';
        } else if (state === 'wait') {
            this.mainEl.textContent = 'Wait for green...';
            this.subEl.textContent = "Don't tap yet!";
        } else if (state === 'go') {
            this.mainEl.textContent = 'TAP!';
            this.subEl.textContent = '';
        } else if (state === 'early') {
            this.mainEl.textContent = 'Too soon!';
            this.subEl.textContent = 'You tapped before it turned green. Tap to try again';
        } else {
            const rating = ms < 200 ? '⚡ Lightning fast' : ms < 250 ? 'Great' : ms < 300 ? 'Good' : ms < 400 ? 'Not bad' : 'Keep practicing';
            this.mainEl.textContent = `${ms} ms`;
            this.subEl.textContent = `${rating} · Tap to go again`;
        }
    },

    updateStats() {
        this.bestEl.textContent = this.best ? `${this.best} ms` : '—';
        if (this.attempts.length) {
            const avg = Math.round(this.attempts.reduce((a, b) => a + b, 0) / this.attempts.length);
            this.avgEl.textContent = `${avg} ms`;
            this.historyEl.textContent = `Last ${this.attempts.length}: ${this.attempts.join(' · ')} ms`;
        } else {
            this.avgEl.textContent = '—';
            this.historyEl.textContent = 'No attempts yet';
        }
    },

    resetStats() {
        this.attempts = []; this.best = null;
        try { localStorage.removeItem('reaction_best'); } catch { /* ignore */ }
        this.updateStats();
    },

    teardown() {
        clearTimeout(this.timer);
        this.state = 'idle';
    }
};

// Lifecycle Bootstrapper
document.addEventListener('DOMContentLoaded', () => arcadeApp.init());