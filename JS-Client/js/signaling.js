import { decryptData, encryptData } from './crypto.js';
import { startCall } from './webrtc.js';
import { updateUsersList, showNotification, hideNotification, playSound } from './ui.js';

let state = {};
let el = {};
let ws = null;

export function initSignaling(websocket, elements, appState) {
    ws = websocket;
    el = elements;
    state = appState;

    ws.onmessage = handleMessage;
}

async function handleMessage(event) {
    const data = JSON.parse(event.data);

    if (data.type === "id") {
        state.myId = data.id;
        return;
    }

    if (data.type === "registered") {
        state.myName = data.name;
        el.startScreen.style.display = "none";
        el.usersList.classList.add("active");
        updateUsersList(state.users, state.myId, state.remoteId, state.inCall, el.usersUl, el.usersList);
        return;
    }

    if (data.type === "error") {
        alert(data.message || "Ошибка сервера");
        el.joinBtn.disabled = false;
        el.nicknameInput.disabled = false;
        return;
    }

    if (data.type === "users") {
        state.users = {};
        data.users.forEach(u => state.users[u.id] = u.name);
        updateUsersList(state.users, state.myId, state.remoteId, state.inCall, el.usersUl, el.usersList);
        return;
    }

    // === Зашифрованные или прямые сообщения ===
    let msg = data;
    if (data.type === "encrypted") {
        const decrypted = decryptData(data.data);
        if (!decrypted) return;
        decrypted.from = data.from;
        msg = decrypted;
    }

    if (msg.type === "offer") {
        handleIncomingOffer(msg, data.from);
        return;
    }

    if (msg.type === "answer" && state.pc) {
        await state.pc.setRemoteDescription(new RTCSessionDescription(msg.answer));
        hideNotification(el);
        el.usersList.classList.remove("active");
        el.menu.classList.add("hidden");
        return;
    }

    if (msg.type === "candidate" && state.pc) {
        try {
            await state.pc.addIceCandidate(new RTCIceCandidate(msg.candidate));
        } catch (e) {
            console.error("ICE error:", e);
        }
        return;
    }

    if (msg.type === "reject") {
        alert("Пользователь отклонил звонок");
        endCall();
        return;
    }

    if (msg.type === "hangup") {
        endCall();
        return;
    }
}

function handleIncomingOffer(msg, fromId) {
    const callerName = state.users[fromId] || "Неизвестный";
    el.callerName.textContent = `Входящий звонок от ${callerName}`;
    el.incomingModal.classList.remove("hidden");
    playSound(el.incomingCallSound);

    const accept = async () => {
        el.incomingModal.classList.add("hidden");
        state.inCall = true;
        state.remoteId = fromId;
        el.usersList.classList.remove("active");
        el.menu.classList.add("hidden");

        const localStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        el.localVideo.srcObject = localStream;

        const pc = new RTCPeerConnection();
        localStream.getTracks().forEach(t => pc.addTrack(t, localStream));
        pc.ontrack = e => el.remoteVideo.srcObject = e.streams[0];

        pc.onicecandidate = e => {
            if (e.candidate) {
                const enc = encryptData({ type: "candidate", candidate: e.candidate, target: fromId });
                if (enc) ws.send(JSON.stringify({ type: "encrypted", data: enc, target: fromId }));
            }
        };

        pc.onconnectionstatechange = () => {
            if (pc.connectionState === "disconnected" || pc.connectionState === "closed") {
                endCall();
            }
        };

        await pc.setRemoteDescription(new RTCSessionDescription(msg.offer));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);

        const encAnswer = encryptData({ type: "answer", answer, target: fromId });
        if (encAnswer) ws.send(JSON.stringify({ type: "encrypted", data: encAnswer, target: fromId }));

        state.pc = pc;
        state.localStream = localStream;
        updateUsersList(state.users, state.myId, state.remoteId, state.inCall, el.usersUl, el.usersList);
    };

    const reject = () => {
        el.incomingModal.classList.add("hidden");
        ws.send(JSON.stringify({ type: "reject", target: fromId }));
        el.usersList.classList.add("active");
    };

    el.acceptBtn.onclick = accept;
    el.rejectBtn.onclick = reject;
}

function endCall() {
    if (state.pc) state.pc.close();
    if (state.localStream) {
        state.localStream.getTracks().forEach(t => t.stop());
        el.localVideo.srcObject = null;
    }
    el.remoteVideo.srcObject = null;
    el.remoteVideo.classList.remove("mini");
    el.localVideo.classList.remove("fullscreen");

    state.inCall = false;
    state.remoteId = null;
    state.pc = null;
    state.localStream = null;

    playSound(el.callEndSound);
    showNotification(el, "Звонок завершён", 3000);
    el.usersList.classList.add("active");
    updateUsersList(state.users, state.myId, state.remoteId, state.inCall, el.usersUl, el.usersList);
}