(() => {
  const lobby = document.querySelector('#page-lobby');
  if (!window.supabase?.createClient) {
    const status = lobby?.querySelector('#onlineStatus');
    const connection = lobby?.querySelector('#onlineConnection');
    if (status) status.textContent = 'Friend Mode is temporarily unavailable. Check your internet connection and refresh the game.';
    if (connection) connection.textContent = 'OFFLINE';
    return;
  }
  const SUPABASE_URL = 'https://evrribhfvuzhkpzvjxqp.supabase.co';
  const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_R4zRwT4wq8zWkGRsWb_30w_8agaKrFk';
  const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
  const nameInput = document.querySelector('#playerName');
  const deck = typeof riddles !== 'undefined' ? riddles : [];
  let userId = '';
  let channel = null;
  let roomCode = '';
  let hostId = '';
  let isHost = false;
  let game = null;
  let bestSent = -1;

  const style = document.createElement('style');
  style.textContent = `#page-lobby .online-head{display:flex;justify-content:space-between;gap:12px;align-items:center;flex-wrap:wrap}.online-box{background:#f5f2ff;border-radius:16px;padding:16px;margin:12px 0}.online-controls{display:flex;gap:8px;flex-wrap:wrap}.online-controls input,.online-guess input{min-width:0;border:2px solid #e9e5f1;border-radius:12px;padding:11px;font:inherit}.online-controls input{flex:1}.online-status{color:#625a7e;font-weight:700;min-height:24px}.online-question{font-size:24px;font-weight:900;margin:14px 0}.online-players{display:grid;gap:8px;margin:12px 0}.online-player{background:white;border-radius:12px;padding:10px;display:flex;justify-content:space-between;gap:10px}.online-guess{display:flex;gap:8px}.online-guess input{flex:1}.online-muted{color:#77728e;font-size:13px}.online-board{width:100%;border-collapse:collapse}.online-board td,.online-board th{padding:9px;border-bottom:1px solid #eee8dc;text-align:left}.online-chip{background:#eafaf5;border-radius:99px;padding:6px 10px;font-size:12px;font-weight:800}.online-timer{display:inline-block;background:#49351c;color:#ffd889;border-radius:99px;padding:7px 12px;font-weight:900}.online-quit{border:1px solid #70405a;background:#382337;color:#ffb2c5;border-radius:12px;padding:9px 13px;font-weight:900;cursor:pointer}.whatsapp-share{border:0;background:#25d366;color:#073b20;border-radius:12px;padding:10px 14px;font:inherit;font-weight:900;cursor:pointer}.whatsapp-share:hover{filter:brightness(.96)}`;
  document.head.append(style);

  lobby.innerHTML = `<div class="online-head"><div><h2>👯 Friend lobby</h2><p class="sub">Race together: three wrong guesses each, then sudden death if nobody solves it.</p></div><span class="online-chip" id="onlineConnection">Connecting…</span></div><div class="online-box"><p id="onlineStatus" class="online-status" aria-live="polite">Connecting to the online service…</p><div class="online-controls"><button class="primary" id="createRoom">Create a lobby</button><input id="roomCode" maxlength=6 placeholder="Friend’s code" autocomplete="off"><button class="secondary" id="joinRoom">Join lobby</button></div></div><div id="roomArea" class="online-box hidden"></div><div class="online-box"><h2>🏆 Online streak leaderboard</h2><p class="online-muted">Best winning streaks from players on this device.</p><div id="onlineLeaderboard">Loading…</div></div>`;
  const statusEl = document.querySelector('#onlineStatus');
  const connectionEl = document.querySelector('#onlineConnection');
  const roomArea = document.querySelector('#roomArea');
  const setStatus = (message) => { statusEl.textContent = message; };
  const safeName = (value) => (value || 'Player').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 16) || 'Player';
  const esc = (value) => String(value).replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const normalize = (value) => String(value).toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
  const currentName = () => safeName(nameInput.value);
  const randomCode = () => { const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; const bytes = new Uint8Array(6); crypto.getRandomValues(bytes); return [...bytes].map((x) => chars[x % chars.length]).join(''); };
  const nextRiddle = () => Math.floor(Math.random() * deck.length);
  const currentQuestion = () => deck[game?.questionIndex || 0];

  async function signIn() {
    const { data: sessionData, error } = await db.auth.getSession();
    if (error) throw error;
    if (!sessionData.session?.user) throw new Error('Please sign in to use Friend Mode.');
    return sessionData.session.user.id;
  }

  async function refreshLeaderboard() {
    const target = document.querySelector('#onlineLeaderboard');
    const { data, error } = await db.from('player_streaks').select('nickname,best_streak').order('best_streak', { ascending: false }).limit(10);
    if (error) { target.textContent = 'Leaderboard will appear after the Supabase setup is run.'; return; }
    if (!data.length) { target.textContent = 'Be the first to win a streak!'; return; }
    target.innerHTML = `<table class="online-board"><thead><tr><th>#</th><th>Player</th><th>Best streak</th></tr></thead><tbody>${data.map((row, i) => `<tr><td>${i + 1}</td><td>${esc(row.nickname)}</td><td>${row.best_streak} 🔥</td></tr>`).join('')}</tbody></table>`;
  }

  async function saveBest(streak) {
    if (!userId || streak <= bestSent) return;
    bestSent = streak;
    const { error } = await db.rpc('save_best_streak', { p_nickname: currentName(), p_best_streak: streak });
    if (error) { bestSent = -1; setStatus('Leaderboard setup is not finished yet.'); return; }
    refreshLeaderboard();
  }

  let lobbyTimerHandle = null;
  function updateLobbyTimer() {
    clearInterval(lobbyTimerHandle);
    const tick = async () => {
      const el = document.querySelector('#lobbyTimer');
      if (!el || !game || game.phase !== 'playing') { clearInterval(lobbyTimerHandle); return; }
      const remaining = Math.max(0, Math.ceil(((game.deadline || Date.now()) - Date.now()) / 1000));
      el.textContent = '⏱ ' + remaining + 's';
      if (remaining <= 0 && isHost && game.phase === 'playing') { game.phase = 'finished'; game.winnerName = 'Time is up — no winner'; game.winnerId = ''; await publishState(); renderRoom(); }
    };
    tick(); lobbyTimerHandle = setInterval(tick, 250);
  }

  function playerRows() {
    if (!game) return '';
    return Object.values(game.players).map((p) => `<div class="online-player"><span>${esc(p.nickname)}${p.userId === hostId ? ' 👑' : ''}${p.userId === userId ? ' (you)' : ''}</span><span>${p.alive ? `${p.misses} / 3 misses` : 'OUT'} · ${p.streak} 🔥</span></div>`).join('');
  }

  function renderRoom() {
    if (!game) { roomArea.classList.add('hidden'); return; }
    roomArea.classList.remove('hidden');
    const riddle = currentQuestion();
    const myPlayer = game.players[userId];
    const canGuess = game.phase === 'playing' && myPlayer?.alive && (!game.suddenDeath || !myPlayer.answered);
    const phaseText = game.phase === 'waiting' ? 'Waiting for friends. Share the code below.' : game.phase === 'playing' ? (game.suddenDeath ? '⚡ SUDDEN DEATH · one guess each' : `Riddle ${game.round + 1} · three misses and you’re out`) : game.phase === 'finished' ? (game.winnerId ? `${esc(game.winnerName)} wins this lobby!` : esc(game.winnerName || 'Round finished')) : '';
    roomArea.innerHTML = `<div class="online-head"><h2>Lobby <span class="online-chip">${esc(roomCode)}</span></h2><div class="online-controls"><button class="secondary" id="shareRoomLink">🔗 Share invite link</button><button class="whatsapp-share" id="shareWhatsApp" type="button">WhatsApp</button><button class="hint" id="leaveRoom">✕ Quit lobby</button></div></div><p class="online-muted">${phaseText}</p>${game.phase === 'playing' ? '<p><span class="online-timer" id="lobbyTimer">⏱ 45s</span></p>' : ''}<div class="online-players">${playerRows()}</div>${game.phase === 'playing' ? `<div class="online-question">${esc(riddle.q)}</div><form class="online-guess" id="onlineGuessForm"><input id="onlineGuess" placeholder="Your guess…" autocomplete="off" ${canGuess ? '' : 'disabled'}><button class="primary" ${canGuess ? '' : 'disabled'}>Guess</button></form>` : ''}${game.phase === 'waiting' && isHost ? `<button class="primary" id="startGame" ${Object.keys(game.players).length < 2 ? 'disabled' : ''}>Start race</button>` : ''}${game.phase === 'finished' && isHost ? '<button class="primary" id="rematch">Race again</button>' : ''}<p class="online-muted" id="roomFeedback" aria-live="polite"></p>`;
    document.querySelector('#leaveRoom').addEventListener('click', leaveRoom);
    document.querySelector('#shareRoomLink')?.addEventListener('click', shareRoomLink);
    document.querySelector('#shareWhatsApp')?.addEventListener('click', shareRoomWhatsApp);
    document.querySelector('#startGame')?.addEventListener('click', startGame);
    document.querySelector('#rematch')?.addEventListener('click', rematch);
    if (game.phase === 'playing') updateLobbyTimer();
    document.querySelector('#onlineGuessForm')?.addEventListener('submit', (event) => { event.preventDefault(); const input = document.querySelector('#onlineGuess'); const guess = input.value.trim(); if (!guess || !canGuess) return; input.value = ''; submitGuess(guess); });
  }

  async function send(event, payload) {
    if (!channel) return;
    await channel.send({ type: 'broadcast', event, payload });
  }

  async function publishState() { if (isHost && game) await send('state', { roomCode, hostId, game }); }

  async function beginRound(suddenDeath = false) {
    const index = deck.length > 1 && game.questionIndex === game.lastQuestion ? (game.questionIndex + 1) % deck.length : nextRiddle();
    game.questionIndex = index; game.lastQuestion = index; game.round += 1; game.suddenDeath = suddenDeath; game.phase = 'playing'; game.deadline = Date.now() + 45000; game.token = crypto.randomUUID();
    Object.values(game.players).forEach((p) => { p.misses = 0; p.alive = true; p.answered = false; });
    await publishState(); renderRoom();
  }

  async function startGame() { if (!isHost || Object.keys(game.players).length < 2) return; await beginRound(false); }
  async function rematch() { if (!isHost) return; Object.values(game.players).forEach((p) => { p.misses = 0; p.alive = true; p.answered = false; }); game.winnerName = ''; await beginRound(false); }

  async function submitGuess(answer) {
    const payload = { userId, answer: answer.slice(0, 80), token: game.token };
    if (isHost) await handleGuess(payload); else await send('guess', payload);
  }

  async function handleGuess(payload) {
    if (!isHost || game.phase !== 'playing' || payload.token !== game.token) return;
    const player = game.players[payload.userId];
    if (!player || !player.alive || (game.suddenDeath && player.answered)) return;
    const answer = normalize(payload.answer);
    const riddle = currentQuestion();
    const correct = riddle.a.some((value) => normalize(value) === answer);
    const feedback = document.querySelector('#roomFeedback');
    if (correct) {
      player.streak += 1; game.winnerName = player.nickname; game.winnerId = player.userId; game.phase = 'finished';
      Object.values(game.players).forEach((p) => { if (p.userId !== player.userId) p.streak = 0; });
      await saveBest(player.streak);
      await publishState(); renderRoom(); return;
    }
    if (game.suddenDeath) { player.answered = true; player.alive = false; }
    else { player.misses += 1; if (player.misses >= 3) player.alive = false; }
    if (feedback && payload.userId === userId) feedback.textContent = 'Not quite — keep trying!';
    await publishState(); renderRoom();
    const stillIn = Object.values(game.players).filter((p) => p.alive);
    if (!stillIn.length) await beginRound(true);
  }

  function shareRoomWhatsApp() {
    const invite = new URL(window.location.href);
    invite.searchParams.set('friend', roomCode);
    const message = `Join my Riddle Rush Friend Match!\nRoom code: ${roomCode}\nOpen this invite link: ${invite.toString()}`;
    const whatsappUrl = 'https://wa.me/?text=' + encodeURIComponent(message);
    const popup = window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
    if (!popup) window.location.href = whatsappUrl;
    setStatus('Opening WhatsApp with your Riddle Rush invite…');
  }

  async function shareRoomLink() {
    const invite = new URL(window.location.href);
    invite.searchParams.set('friend', roomCode);
    const url = invite.toString();
    const shareData = { title: 'Join my Riddle Rush match!', text: `Join my Friend Match in Riddle Rush. Room code: ${roomCode}`, url };
    try {
      if (navigator.share) {
        await navigator.share(shareData);
        setStatus('Invite ready to share. Send it to your friends!');
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        setStatus('Invite link copied! Paste it into WhatsApp or send it to your friends.');
      } else {
        window.prompt('Copy this Riddle Rush invite link:', url);
      }
    } catch (error) {
      if (error?.name !== 'AbortError') setStatus('Could not share automatically. Room code: ' + roomCode);
    }
  }

  function connectRoom(code, host) {
    roomCode = code; isHost = host; hostId = host ? userId : ''; game = null;
    if (channel) db.removeChannel(channel);
    channel = db.channel(`riddle-${code}`, { config: { broadcast: { self: false }, presence: { key: userId }, private: false } });
    channel.on('broadcast', { event: 'join' }, async ({ payload }) => {
      if (!isHost || !payload?.userId) return;
      if (!game.players[payload.userId]) game.players[payload.userId] = { userId: payload.userId, nickname: safeName(payload.nickname), misses: 0, streak: 0, alive: true, answered: false };
      await publishState(); renderRoom();
    });
    channel.on('broadcast', { event: 'needState' }, async () => { if (isHost) await publishState(); });
    channel.on('broadcast', { event: 'state' }, ({ payload }) => {
      if (isHost || payload?.roomCode !== roomCode) return;
      hostId = payload.hostId; game = payload.game; renderRoom();
    });
    channel.on('broadcast', { event: 'guess' }, ({ payload }) => { if (isHost) handleGuess(payload); });
    channel.subscribe(async (status) => {
      if (status !== 'SUBSCRIBED') return;
      await channel.track({ userId, nickname: currentName() });
      if (host) {
        game = { phase: 'waiting', players: { [userId]: { userId, nickname: currentName(), misses: 0, streak: 0, alive: true, answered: false } }, round: -1, questionIndex: 0, lastQuestion: -1, suddenDeath: false, token: '', winnerName: '' };
        setStatus(`Lobby ${code} is ready. Share the code with your friends.`); renderRoom();
      } else {
        setStatus(`Joining lobby ${code}…`); await send('join', { userId, nickname: currentName() }); setTimeout(() => send('needState', {}), 700);
      }
    });
  }

  async function createLobby() {
    if (!userId) return;
    const code = randomCode(); connectRoom(code, true);
  }

  async function joinLobby() {
    if (!userId) return;
    const code = document.querySelector('#roomCode').value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    if (code.length !== 6) { setStatus('Enter the six-character lobby code.'); return; }
    connectRoom(code, false);
  }

  async function leaveRoom() {
    clearInterval(lobbyTimerHandle); if (channel) await db.removeChannel(channel); channel = null; game = null; roomCode = ''; isHost = false; hostId = ''; roomArea.classList.add('hidden'); setStatus('You left the lobby.');
  }

  document.querySelector('#createRoom').addEventListener('click', createLobby);
  document.querySelector('#joinRoom').addEventListener('click', joinLobby);
  nameInput.addEventListener('change', () => { if (channel) channel.track({ userId, nickname: currentName() }); });
  document.querySelector('[data-page=leaderboard]').addEventListener('click', refreshLeaderboard);

  (async () => {
    if (!deck.length) { setStatus('The riddle deck could not be loaded.'); return; }
    try {
      userId = await signIn(); connectionEl.textContent = 'ONLINE'; connectionEl.style.background = '#eafaf5'; setStatus('Connected. Pick a lobby or create one.'); await refreshLeaderboard();
      const inviteCode = new URLSearchParams(window.location.search).get('friend');
      if (inviteCode && /^[A-Za-z0-9]{6}$/.test(inviteCode)) {
        document.querySelector('.tab[data-page="lobby"]')?.click();
        document.querySelector('#roomCode').value = inviteCode.toUpperCase();
        await joinLobby();
      }
      const best = document.querySelector('#best');
      if (best) { const observer = new MutationObserver(() => { const value = Number(best.textContent) || 0; if (value > bestSent) saveBest(value); }); observer.observe(best, { childList: true, characterData: true, subtree: true }); const initial = Number(best.textContent) || 0; if (initial) saveBest(initial); }
    } catch (error) {
      connectionEl.textContent = 'SETUP NEEDED'; connectionEl.style.background = '#fff3dd';
      setStatus('Could not connect to Friend Mode. Check your connection and try again. If the problem continues, the online service may need attention.');
    }
  })();
})();
