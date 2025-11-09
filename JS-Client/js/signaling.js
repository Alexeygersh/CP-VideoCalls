import { decryptData, encryptData } from './crypto.js';
import { startCall } from './webrtc.js';
import { updateUsersList, showNotification, hideNotification, playSound, stopRingLoop, playRingLoop } from './ui.js';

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
      data.users.forEach(u => {
          state.users[u.id] = { name: u.name, inCall: u.inCall || false };
      });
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
        console.log("Received answer");
        await state.pc.setRemoteDescription(new RTCSessionDescription(msg.answer));
        
        // останавливаем звук звонка
        stopRingLoop(el.outgoingCallSound);
        el.outgoingCallSound.pause();
        el.outgoingCallSound.currentTime = 0;

        hideNotification(el);
        el.usersList.classList.remove("active");
        el.menu.classList.add("hidden");

        // Скрываем модалку исходящего звонка
        el.outgoingModal.classList.add("hidden");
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
        stopRingLoop(el.outgoingCallSound);
        alert("Пользователь отклонил звонок");
        endCall();
        return;
    }

    if (msg.type === "hangup") {
        console.log("Remote hangup");
        
        // ДОБАВЛЕНО: закрываем модалку входящего звонка
        el.incomingModal.classList.add("hidden");
        stopRingLoop(el.incomingCallSound);
        
        endCall();
        return;
    }
    //hideNotification(el);

}

function handleIncomingOffer(msg, fromId) {
    console.log("Incoming offer from:", fromId);
    console.log("Accept button:", document.getElementById("acceptBtn"));
    console.log("Reject button:", document.getElementById("rejectBtn"));
    
    const callerName = state.users[fromId]?.name || "Неизвестный";
    el.callerName.textContent = `Входящий звонок от ${callerName}`;
    el.incomingModal.classList.remove("hidden");
    
    playRingLoop(el.incomingCallSound, 3000, 5000);
    //showNotification(el, `Входящий звонок от ${callerName}`, 30000);

    const accept = async () => {
        console.log("Accept clicked");
        
        stopRingLoop(el.incomingCallSound);
        el.incomingModal.classList.add("hidden");
        hideNotification(el);
        
        state.inCall = true;
        state.remoteId = fromId;
        el.usersList.classList.remove("active");
        el.menu.classList.add("hidden");

        try {
            const localStream = await navigator.mediaDevices.getUserMedia({ 
                video: true, 
                audio: true 
            });
            el.localVideo.srcObject = localStream;

            const pc = new RTCPeerConnection({
                iceServers: [
                    { urls: 'stun:stun.l.google.com:19302' }
                ]
            });
            
            localStream.getTracks().forEach(t => pc.addTrack(t, localStream));
            
            pc.ontrack = e => {
                console.log("Remote track received");
                el.remoteVideo.srcObject = e.streams[0];
            };

            pc.onicecandidate = e => {
                if (e.candidate) {
                    const enc = encryptData({ 
                        type: "candidate", 
                        candidate: e.candidate, 
                        target: fromId 
                    });
                    if (enc) {
                        ws.send(JSON.stringify({ 
                            type: "encrypted", 
                            data: enc, 
                            target: fromId 
                        }));
                    }
                }
            };

            pc.onconnectionstatechange = () => {
                console.log("Connection state:", pc.connectionState);
                if (pc.connectionState === "disconnected" || pc.connectionState === "failed") {
                    setTimeout(() => {
                        if (pc.connectionState === "disconnected" || pc.connectionState === "failed") {
                            endCall();
                        }
                    }, 2000);
                }
                if (pc.connectionState === "closed") {
                    endCall();
                }
            };

            await pc.setRemoteDescription(new RTCSessionDescription(msg.offer));
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);

            const encAnswer = encryptData({ 
                type: "answer", 
                answer, 
                target: fromId 
            });
            
            if (encAnswer) {
                ws.send(JSON.stringify({ 
                    type: "encrypted", 
                    data: encAnswer, 
                    target: fromId 
                }));
                console.log("Answer sent");
            }

            state.pc = pc;
            state.localStream = localStream;

            ws.send(JSON.stringify({ type: "setInCall", inCall: true, target: fromId }));
            updateUsersList(state.users, state.myId, state.remoteId, state.inCall, el.usersUl, el.usersList);

        } catch (err) {
            console.error("Accept error:", err);
            alert("Ошибка доступа к камере/микрофону: " + err.message);
            endCall();
        }
    };

    const reject = () => {
        console.log("Reject clicked");
        
        stopRingLoop(el.incomingCallSound);
        el.incomingModal.classList.add("hidden");
        hideNotification(el);
        
        ws.send(JSON.stringify({ type: "reject", target: fromId }));
        el.usersList.classList.add("active");
    };

    // Получаем свежие ссылки на кнопки
    const acceptBtn = document.getElementById("acceptBtn");
    const rejectBtn = document.getElementById("rejectBtn");
    
    // Создаём новые кнопки (удаляем все старые обработчики)
    const newAcceptBtn = acceptBtn.cloneNode(true);
    const newRejectBtn = rejectBtn.cloneNode(true);
    
    acceptBtn.parentNode.replaceChild(newAcceptBtn, acceptBtn);
    rejectBtn.parentNode.replaceChild(newRejectBtn, rejectBtn);
    
    // Обновляем ссылки в el
    el.acceptBtn = newAcceptBtn;
    el.rejectBtn = newRejectBtn;
    
    // Добавляем обработчики на НОВЫЕ кнопки с once: true
    newAcceptBtn.addEventListener("click", accept, { once: true });
    newRejectBtn.addEventListener("click", reject, { once: true });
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

    if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: "setInCall", inCall: false }));
    }

    stopRingLoop(el.incomingCallSound);
    stopRingLoop(el.outgoingCallSound);

    // скрываем модалку отмены
    el.outgoingModal.classList.add("hidden");

    playSound(el.callEndSound);
    showNotification(el, "Звонок завершён", 3000);

    el.usersList.classList.add("active");
    updateUsersList(state.users, state.myId, state.remoteId, state.inCall, el.usersUl, el.usersList);
}

export { endCall };