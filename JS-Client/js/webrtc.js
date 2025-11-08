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
    const pc = new RTCPeerConnection();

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

    pc.onconnectionstatechange = () => {
        if (pc.connectionState === "disconnected" || pc.connectionState === "closed") {
            endCall(pc, localStream, el.localVideo, el.remoteVideo, el, ws, remoteId);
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

        const encrypted = encryptData({ type: "offer", offer, target: targetId });
        if (encrypted) {
            ws.send(JSON.stringify({ type: "encrypted", data: encrypted, target: targetId }));
        }

        playSound(el.outgoingCallSound);
        showNotification(el, "Идет звонок", 30000);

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

    playSound(el.callEndSound);
    showNotification(el, "Звонок завершён", 3000);
}

function endCall(pc, localStream, localVideo, remoteVideo, el, ws, remoteId) {
    if (!state.inCall) return;
    state.inCall = false;
    state.remoteId = null;
    hangupCall(pc, localStream, localVideo, remoteVideo, el, ws, remoteId);
    el.usersList.classList.add("active");
    // updateUsersList будет вызван через signaling
}