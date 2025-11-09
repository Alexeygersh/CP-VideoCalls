import { encryptData } from './crypto.js';
import { showNotification, hideNotification, playSound } from './ui.js';

export async function startLocalStream(localVideo) {
    if (!navigator.mediaDevices) {
        alert("Камера/микрофон недоступны! Используйте HTTPS или localhost.");
        throw new Error("MediaDevices not supported");
    }

    const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
    localVideo.srcObject = stream;
    return stream;
}

export function createPeerConnection(localStream, remoteVideo, ws, remoteId, el) {
    const pc = new RTCPeerConnection({
        iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' }
        ]
    });

    localStream.getTracks().forEach(track => pc.addTrack(track, localStream));

    pc.ontrack = (event) => {
        remoteVideo.srcObject = event.streams[0];
    };

    pc.onicecandidate = (event) => {
        if (event.candidate) {
            const encrypted = encryptData({ type: "candidate", candidate: event.candidate, target: remoteId });
            if (encrypted) {
                ws.send(JSON.stringify({ type: "encrypted", data: encrypted, target: remoteId }));
            }
        }
    };

    // pc.onconnectionstatechange = () => {
    //     if (pc.connectionState === "disconnected" || pc.connectionState === "closed") {
    //         endCall(pc, localStream, el.localVideo, el.remoteVideo, el, ws, remoteId);
    //     }
    // };
    pc.onconnectionstatechange = () => {
        console.log("Connection state:", pc.connectionState);
        if (pc.connectionState === "disconnected" || pc.connectionState === "failed") {
            setTimeout(() => {
                if (pc.connectionState === "disconnected" || pc.connectionState === "failed") {
                    console.log("Connection failed, ending call");
                }
            }, 2000);
        }
    };

    return pc;
}

export async function startCall(targetId, ws, el, state) {
    state.inCall = true;
    state.remoteId = targetId;

    el.usersList.classList.remove("active");
    el.menu.classList.add("hidden");

    try {
        const localStream = await startLocalStream(el.localVideo);
        const pc = createPeerConnection(localStream, el.remoteVideo, ws, targetId, el);

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        const encOffer = encryptData({ type: "offer", offer, target: targetId });
        if (encOffer) {
            ws.send(JSON.stringify({ type: "encrypted", data: encOffer, target: targetId }));
        }

        // Показываем модалку отмены
        el.callingName.textContent = `Звоним ${state.users[targetId].name}...`;
        el.outgoingModal.classList.remove("hidden");

        showNotification(el, `Звоним ${state.users[targetId].name}...`, 30000);
        playSound(el.outgoingCallSound, true);
        ws.send(JSON.stringify({ type: "setInCall", inCall: true, target: targetId }));

        //playSound(el.outgoingCallSound);
        //showNotification(el, "Идет звонок", 30000);

        state.localStream = localStream;
        state.pc = pc;

        return { pc, localStream };
    } catch (err) {
        console.error("startCall error:", err);
        state.inCall = false;
        el.usersList.classList.add("active");
        throw err;
    }
}

export function hangupCall(pc, localStream, localVideo, remoteVideo, el, ws, remoteId) {
    if (pc) pc.close();
    if (localStream) {
        localStream.getTracks().forEach(t => t.stop());
        localVideo.srcObject = null;
    }
    remoteVideo.srcObject = null;
    remoteVideo.classList.remove("mini");
    localVideo.classList.remove("fullscreen");

    if (remoteId && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: "hangup", target: remoteId }));
    }

    ws.send(JSON.stringify({ type: "setInCall", inCall: false }));
    hideNotification(el);
    // Скрываем модалку отмены
    el.outgoingModal.classList.add("hidden");
    
    // Останавливаем все звуки
    if (el.incomingCallSound) {
        el.incomingCallSound.pause();
        el.incomingCallSound.currentTime = 0;
        el.incomingCallSound.loop = false;
    }
    if (el.outgoingCallSound) {
        el.outgoingCallSound.pause();
        el.outgoingCallSound.currentTime = 0;
        el.outgoingCallSound.loop = false;
    }
    
    playSound(el.callEndSound, false); // ИСПРАВЛЕНО: loop = false

    el.usersList.classList.remove("hidden");
}

function endCall(pc, localStream, localVideo, remoteVideo, el, ws, remoteId) {
    if (!state.inCall) return;
    state.inCall = false;
    state.remoteId = null;
    hangupCall(pc, localStream, localVideo, remoteVideo, el, ws, remoteId);
    el.usersList.classList.add("active");
    hideNotification(el);
    // updateUsersList будет вызван через signaling
}