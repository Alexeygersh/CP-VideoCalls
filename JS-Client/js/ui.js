export function getElements() {
    return {
        startScreen: document.getElementById("startScreen"),
        nicknameInput: document.getElementById("nickname"),
        joinBtn: document.getElementById("joinBtn"),
        usersList: document.getElementById("usersList"),
        usersUl: document.getElementById("users"),
        menuToggle: document.getElementById("menuToggle"),
        menu: document.getElementById("menu"),
        toggleMic: document.getElementById("toggleMic"),
        toggleCam: document.getElementById("toggleCam"),
        hangupBtn: document.getElementById("hangup"),
        remoteVideo: document.getElementById("remoteVideo"),
        localVideo: document.getElementById("localVideo"),
        incomingModal: document.getElementById("incomingModal"),
        callerName: document.getElementById("callerName"),
        acceptBtn: document.getElementById("acceptBtn"),
        rejectBtn: document.getElementById("rejectBtn"),
        notification: document.getElementById("callNotification"),
        notificationText: document.getElementById("notificationText"),
        incomingCallSound: document.getElementById("incomingCallSound"),
        outgoingCallSound: document.getElementById("outgoingCallSound"),
        callEndSound: document.getElementById("callEndSound")
    };
}

export function playSound(soundElement) {
    if (soundElement) {
        soundElement.currentTime = 0;
        soundElement.play().catch(e => console.log("Audio play error:", e));
    }
}

export function showNotification(el, message, duration = null) {
    el.notificationText.textContent = message;
    el.notification.classList.remove("hidden");
    if (duration) {
        setTimeout(() => el.notification.classList.add("hidden"), duration);
    }
}

export function hideNotification(el) {
    el.notification.classList.add("hidden");
}

export function updateUsersList(users, myId, remoteId, inCall, usersUl, usersList) {
    usersUl.innerHTML = "";
    for (const [id, name] of Object.entries(users)) {
        if (id === myId) continue;
        const li = document.createElement("li");
        li.textContent = name;
        li.dataset.userId = id;

        if (inCall && remoteId !== id) {
            li.textContent += " (занят)";
            li.style.opacity = "0.5";
            li.style.pointerEvents = "none";
        } else {
            li.style.cursor = "pointer";
        }

        usersUl.appendChild(li);
    }
    usersList.classList.toggle("hidden", !inCall);
}