import { CONFIG } from './config.js';
import { getElements, updateUsersList, showNotification, playSound } from './ui.js';
import { initDrag } from './drag.js';
import { startCall, hangupCall } from './webrtc.js';
import { initSignaling } from './signaling.js';

// Глобальное состояние
const state = {
    users: {},
    myId: null,
    myName: null,
    remoteId: null,
    inCall: false,
    pc: null,
    localStream: null
};

const el = getElements();
initDrag(el.localVideo, el.remoteVideo);

// WebSocket
const ws = new WebSocket(CONFIG.wsUrl);
ws.onopen = () => console.log("WS opened");
ws.onclose = () => console.log("WS closed");
ws.onerror = (e) => console.error("WS error", e);

// Инициализация сигнализации
initSignaling(ws, el, state);

// === Обработчики UI ===

// Вход
el.joinBtn.addEventListener("click", () => {
    const nickname = el.nicknameInput.value.trim();
    if (!nickname) return alert("Введите ник!");
    ws.send(JSON.stringify({ type: "setName", name: nickname }));
    el.joinBtn.disabled = true;
    el.nicknameInput.disabled = true;
});

// Меню
el.menuToggle.addEventListener("click", () => el.menu.classList.toggle("hidden"));
document.addEventListener("click", (e) => {
    if (!el.menu.contains(e.target) && !el.menuToggle.contains(e.target)) {
        el.menu.classList.add("hidden");
    }
});

// Микрофон
el.toggleMic.addEventListener("click", () => {
    if (!state.localStream) return;
    const enabled = !state.localStream.getAudioTracks()[0].enabled;
    state.localStream.getAudioTracks().forEach(t => t.enabled = enabled);
    el.toggleMic.innerHTML = enabled
        ? `<img src="icons/mic.svg" alt="Mic On" width="24" height="24">`
        : `<img src="icons/mic_off.svg" alt="Mic Off" width="24" height="24">`;
});

// Камера
el.toggleCam.addEventListener("click", () => {
    if (!state.localStream) return;
    const enabled = !state.localStream.getVideoTracks()[0].enabled;
    state.localStream.getVideoTracks().forEach(t => t.enabled = enabled);
    el.toggleCam.innerHTML = enabled
        ? `<img src="icons/cam.svg" alt="Cam On" width="24" height="24">`
        : `<img src="icons/cam_off.svg" alt="Cam Off" width="24" height="24">`;
});

// Завершение звонка
el.hangupBtn.addEventListener("click", () => {
    hangupCall(state.pc, state.localStream, el.localVideo, el.remoteVideo, el, ws, state.remoteId);
    state.inCall = false;
    state.remoteId = null;
    state.pc = null;
    state.localStream = null;
    el.usersList.classList.add("active");
    updateUsersList(state.users, state.myId, state.remoteId, state.inCall, el.usersUl, el.usersList);
});

// Клик по пользователю
el.usersUl.addEventListener("click", async (e) => {
    const li = e.target.closest("li");
    if (!li || li.style.pointerEvents === "none") return;
    const targetId = li.dataset.userId;
    if (!targetId) return;

    try {
        const result = await startCall(targetId, ws, el, state);
        state.pc = result.pc;
        state.localStream = result.localStream;
        updateUsersList(state.users, state.myId, state.remoteId, state.inCall, el.usersUl, el.usersList);
    } catch (err) {
        state.inCall = false;
        el.usersList.classList.add("active");
    }
});