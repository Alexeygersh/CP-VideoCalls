import { CONFIG } from './config.js';
import { getElements, updateUsersList, showNotification, playSound, stopRingLoop } from './ui.js';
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
    localStream: null,
    facingMode: 'user'
};

const el = getElements();
initDrag(el.localVideo, el.remoteVideo);

// WebSocket
const ws = new WebSocket(CONFIG.wsUrl);
ws.onopen = () => console.log("WS opened");
ws.onclose = () => {
    console.log("WS closed");
    // Очистка при закрытии
    if (state.localStream) {
        state.localStream.getTracks().forEach(t => t.stop());
    }
    if (state.pc) {
        state.pc.close();
    }
};
ws.onerror = (e) => console.error("WS error", e);

// Инициализация сигнализации
initSignaling(ws, el, state);

// === ОБРАБОТКА ЗАКРЫТИЯ ВКЛАДКИ ===
window.addEventListener('beforeunload', (e) => {
    if (state.inCall && state.remoteId) {
        // Уведомляем собеседника о завершении звонка
        ws.send(JSON.stringify({ type: "hangup", target: state.remoteId }));
    }
    // Уведомляем сервер что мы offline
    ws.send(JSON.stringify({ type: "disconnect" }));
});

// === Обработчики UI ===

// Вход
function submitNickname() {
    const nickname = el.nicknameInput.value.trim();
    if (!nickname) {
        alert("Введите ник!");
        return;
    }
    ws.send(JSON.stringify({ type: "setName", name: nickname, inCall: false }));
    el.joinBtn.disabled = true;
    el.nicknameInput.disabled = true;
}

// Клик по кнопке
el.joinBtn.addEventListener("click", submitNickname);

// Enter в поле
el.nicknameInput.addEventListener("keypress", (e) => {
    if (e.key === "Enter") {
        e.preventDefault(); // чтобы не было лишнего
        submitNickname();
    }
});

// Автофокус при загрузке
document.addEventListener("DOMContentLoaded", () => {
    el.nicknameInput.focus();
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


// Отмена исходящего звонка
el.cancelCallBtn.addEventListener("click", () => {
    console.log("Cancel call");
    
    if (state.remoteId) {
        ws.send(JSON.stringify({ type: "hangup", target: state.remoteId }));
    }
    
    hangupCall(state.pc, state.localStream, el.localVideo, el.remoteVideo, el, ws, state.remoteId);
    
    state.inCall = false;
    state.remoteId = null;
    state.pc = null;
    state.localStream = null;
    
    el.outgoingModal.classList.add("hidden");
    el.usersList.classList.add("active");
    
    updateUsersList(state.users, state.myId, state.remoteId, state.inCall, el.usersUl, el.usersList);
});


// Клик по пользователю
el.usersUl.addEventListener("click", async (e) => {
    const li = e.target.closest("li");
    if (!li || li.classList.contains("disabled")) return;
    //if (!li || li.style.pointerEvents === "none") return;

    const targetId = li.dataset.userId;
    const target = state.users[targetId];

    //if (!targetId) return;
    if (target.inCall) {
        showNotification(el, `"${target.name}" сейчас в звонке`, 3000);
        return;
    }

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


document.addEventListener("DOMContentLoaded", () => {
    const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
    if (isMobile) {
        const toggleCameraBtn = document.createElement('button');
        toggleCameraBtn.id = "toggleCamera";
        toggleCameraBtn.classList.add("control-btn");
        toggleCameraBtn.innerHTML = `<img src="icons/cam_switch.svg" alt="Switch Cam" width="24" height="24">`;

        toggleCameraBtn.addEventListener("click", async () => {
            if (!state.localStream) return;
            const newMode = state.facingMode === 'user' ? 'environment' : 'user';
            state.facingMode = newMode;

            state.localStream.getVideoTracks().forEach(track => track.stop());

            const videoStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: newMode } });

            const sender = state.pc.getSenders().find(s => s.track.kind === 'video');
            if (sender) sender.replaceTrack(videoStream.getVideoTracks()[0]);

            el.localVideo.srcObject = new MediaStream([videoStream.getVideoTracks()[0], ...state.localStream.getAudioTracks()]);

            state.localStream = el.localVideo.srcObject;
        });

        el.menu.appendChild(toggleCameraBtn);
    }
});