let audio = new Audio();
let playlist = [];
let queue = [];
let currentIdx = 0;
let isShuffle = false;
let isAutoplay = true;

// Persistence for Liked Songs
let likedSongs = JSON.parse(localStorage.getItem('likedSongs')) || [];

window.onload = () => {
    loadHome();
    setupEventListeners();
};

function setupEventListeners() {
    const inputMap = {'homeSearch': handleHomeSearch, 'chatInput': handleChat, 'recInput': handleRec};
    Object.keys(inputMap).forEach(id => {
        const el = document.getElementById(id);
        if (el) el.addEventListener('keypress', (e) => { if (e.key === 'Enter') inputMap[id](); });
    });
}

// --- TAB NAVIGATION ---
function showTab(id) {
    document.querySelectorAll('.content-tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
    
    document.getElementById(id + '-tab').classList.add('active');
    document.getElementById('nav-' + id).classList.add('active');
    
    if(id === 'home') loadHome();
    if(id === 'fav') renderLikedSongs();
}

// --- FAVORITES LOGIC ---
function toggleLikeCurrent() {
    const track = playlist[currentIdx];
    if (!track) return;

    const index = likedSongs.findIndex(s => s.youtube_id === track.youtube_id);
    if (index === -1) {
        likedSongs.push(track);
        alert("Added to Liked Songs");
    } else {
        likedSongs.splice(index, 1);
        alert("Removed from Liked Songs");
    }
    localStorage.setItem('likedSongs', JSON.stringify(likedSongs));
    if (document.getElementById('fav-tab').classList.contains('active')) renderLikedSongs();
}

function renderLikedSongs() {
    const grid = document.getElementById('fav-grid');
    if (likedSongs.length === 0) {
        grid.innerHTML = "<p style='padding:20px; color:#b3b3b3;'>No liked songs yet.</p>";
        return;
    }
    // Temporary swap playlist to likedSongs to allow playing from this grid
    grid.innerHTML = likedSongs.map((s, idx) => `
        <div class="card" onclick="playFromFav(${idx})">
            <img src="${s.image[2].url}">
            <div class="title">${s.name}</div>
            <div class="artist">${s.primaryArtists}</div>
        </div>
    `).join('');
}

function playFromFav(idx) {
    playlist = [...likedSongs]; // Update current session playlist
    playTrack(idx);
}

// --- HOME & SEARCH ---
async function loadHome() {
    const res = await fetch('/api/search?q=Latest%20Official%20Audio');
    playlist = await res.json();
    renderGrid(playlist, 'home-grid');
}

async function handleHomeSearch() {
    const q = document.getElementById('homeSearch').value;
    if(!q) return;
    const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
    playlist = await res.json();
    renderGrid(playlist, 'home-grid');
}

function renderGrid(songs, targetId) {
    document.getElementById(targetId).innerHTML = songs.map((s, idx) => `
        <div class="card" onclick="playTrack(${idx})">
            <img src="${s.image[2].url}">
            <div class="title">${s.name}</div>
            <div class="artist">${s.primaryArtists}</div>
        </div>
    `).join('');
}

// --- PLAYER ENGINE ---
function playTrack(idx, fromQueue = false) {
    let track = fromQueue ? queue[idx] : playlist[idx];
    if (!track) return;
    if(!fromQueue) currentIdx = idx;
    
    audio.src = `/proxy-audio?yt_id=${track.youtube_id}`;
    audio.play();
    
    document.getElementById('play-icon').className = 'fa fa-pause';
    document.getElementById('p-title').innerText = track.name;
    document.getElementById('p-artist').innerText = track.primaryArtists;
    document.getElementById('p-img').src = track.image[2].url;
    document.getElementById('p-img').style.display = 'block';

    if (isAutoplay && !fromQueue) fetchAutoplayQueue(track.name);
}

// (Remaining logic for Autoplay, Shuffle, Download, and Chat remains exactly as before...)
function toggleAutoplay() {
    isAutoplay = !isAutoplay;
    const label = document.getElementById('autoplay-label');
    const icon = document.getElementById('autoplay-icon');
    label.innerText = isAutoplay ? "AUTO ON" : "AUTO OFF";
    label.style.color = isAutoplay ? "#1DB954" : "#b3b3b3";
    icon.className = isAutoplay ? "fa fa-toggle-on" : "fa fa-toggle-off";
    icon.style.color = isAutoplay ? "#1DB954" : "#b3b3b3";
}

async function fetchAutoplayQueue(songName) {
    const res = await fetch('/stream-ai', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({ prompt: songName, is_autoplay: true })
    });
    const text = await res.text();
    const suggestions = text.split('\n').filter(l => l.length > 3);
    queue = [];
    for (let s of suggestions.slice(0, 5)) {
        const search = await fetch(`/api/search?q=${encodeURIComponent(s)}`);
        const data = await search.json();
        if (data.length) queue.push(data[0]);
    }
    renderQueue();
}

function renderQueue() {
    const qList = document.getElementById('queue-list');
    qList.innerHTML = queue.map((s, i) => `
        <div class="q-item" draggable="true" ondragstart="drag(${i})" ondragover="allowDrop(event)" ondrop="drop(${i})">
            <img src="${s.image[2].url}">
            <div class="q-info"><span>${s.name}</span><small>${s.primaryArtists}</small></div>
            <i class="fa fa-bars"></i>
        </div>
    `).join('');
}

let draggedIdx;
function drag(i) { draggedIdx = i; }
function allowDrop(e) { e.preventDefault(); }
function drop(i) {
    const item = queue.splice(draggedIdx, 1)[0];
    queue.splice(i, 0, item);
    renderQueue();
}

function toggleQueue() { document.getElementById('queue-panel').classList.toggle('active'); }
function toggleShuffle() {
    isShuffle = !isShuffle;
    document.getElementById('shuffle-btn').style.color = isShuffle ? '#1DB954' : '#fff';
}
function toggleMoreMenu(e) {
    e.stopPropagation();
    const menu = document.getElementById('more-menu');
    menu.style.display = menu.style.display === 'block' ? 'none' : 'block';
}
async function downloadCurrent() {
    const track = playlist[currentIdx];
    await fetch(`/api/download?yt_id=${track.youtube_id}&name=${encodeURIComponent(track.name)}`);
    alert("MP3 Downloaded to folder!");
}

function nextTrack() {
    if(isShuffle) playTrack(Math.floor(Math.random() * playlist.length));
    else if(queue.length > 0) {
        const next = queue.shift();
        playlist.push(next);
        playTrack(playlist.length - 1, true);
        renderQueue();
    } else playTrack((currentIdx + 1) % playlist.length);
}

function prevTrack() { playTrack((currentIdx - 1 + playlist.length) % playlist.length); }
function togglePlay() {
    if(audio.paused) { audio.play(); document.getElementById('play-icon').className = 'fa fa-pause'; }
    else { audio.pause(); document.getElementById('play-icon').className = 'fa fa-play'; }
}

audio.ontimeupdate = () => {
    if(!audio.duration) return;
    document.getElementById('progress').style.width = (audio.currentTime / audio.duration) * 100 + '%';
    document.getElementById('curTime').innerText = formatTime(audio.currentTime);
    document.getElementById('totTime').innerText = formatTime(audio.duration);
};

function formatTime(s) {
    if(isNaN(s)) return "0:00";
    const m = Math.floor(s/60); const sc = Math.floor(s%60);
    return `${m}:${sc < 10 ? '0' : ''}${sc}`;
}

function seek(e) {
    const rect = e.currentTarget.getBoundingClientRect();
    audio.currentTime = ((e.clientX - rect.left) / rect.width) * audio.duration;
}

// AI CHAT & REC
async function handleChat() {
    const input = document.getElementById('chatInput');
    const box = document.getElementById('chat-box');
    const prompt = input.value; if(!prompt) return;
    input.value = "";
    box.innerHTML += `<div class="bubble user">${prompt}</div>`;
    const res = await fetch('/stream-ai', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({prompt}) });
    let aiBubble = document.createElement('div'); aiBubble.className = "bubble assistant"; box.appendChild(aiBubble);
    const reader = res.body.getReader(); const decoder = new TextDecoder();
    while(true) {
        const {done, value} = await reader.read(); if(done) break;
        aiBubble.innerText += decoder.decode(value); box.scrollTop = box.scrollHeight;
    }
}

async function handleRec() {
    const input = document.getElementById('recInput');
    const list = document.getElementById('rec-list');
    if(!input.value) return;
    list.innerHTML = "<div style='padding:20px; color:#1DB954;'>Generating 15 tracks...</div>";
    const res = await fetch('/stream-ai', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({prompt: input.value, is_recommendation: true}) });
    const text = await res.text();
    const lines = text.split('\n').filter(l => l.length > 5);
    list.innerHTML = lines.map(song => `<div class="song-row" onclick="quickSearchAndPlay('${song.replace(/'/g, "\\'")}')"><span>${song}</span><i class="fa fa-play-circle"></i></div>`).join('');
}

async function quickSearchAndPlay(q) {
    const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
    const data = await res.json();
    if(data.length) { playlist = data; renderGrid(playlist, 'home-grid'); playTrack(0); showTab('home'); }
}