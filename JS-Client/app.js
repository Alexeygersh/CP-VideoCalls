const ws = new WebSocket(CONFIG.wsUrl);
let pc, localStream, myId, remoteId;

ws.onmessage = async (event) => {
    const data = JSON.parse(event.data);

    if (data.type === "id") {
        myId = data.id;
        console.log("My ID:", myId);
        start();
    }

    if (data.type === "offer") {
        remoteId = data.from;
        await pc.setRemoteDescription(new RTCSessionDescription(data.offer));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        ws.send(JSON.stringify({ type: "answer", answer, target: remoteId }));
    }

    if (data.type === "answer") {
        await pc.setRemoteDescription(new RTCSessionDescription(data.answer));
    }

    if (data.type === "candidate") {
        try {
            await pc.addIceCandidate(new RTCIceCandidate(data.candidate));
        } catch (e) {
            console.error("Error adding received ICE", e);
        }
    }
};

async function start() {
    localStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
    document.getElementById("localVideo").srcObject = localStream;

    pc = new RTCPeerConnection();
    localStream.getTracks().forEach(track => pc.addTrack(track, localStream));

    pc.ontrack = (event) => {
        document.getElementById("remoteVideo").srcObject = event.streams[0];
    };

    pc.onicecandidate = (event) => {
        if (event.candidate && remoteId) {
            ws.send(JSON.stringify({ type: "candidate", candidate: event.candidate, target: remoteId }));
        }
    };

  // через пару секунд пробуем стать инициатором (создать offer)
    setTimeout(async () => {
        if (!remoteId) {
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            ws.send(JSON.stringify({ type: "offer", offer }));
        }
    }, 2000);
}
