let notificationTimeout;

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
        callEndSound: document.getElementById("callEndSound"),
        outgoingModal: document.getElementById("outgoingModal"),
        callingName: document.getElementById("callingName"),
        cancelCallBtn: document.getElementById("cancelCallBtn"),
    };
}


export function playRingLoop(soundElement, playDuration = 3000, pauseDuration = 5000) {
    if (!soundElement) return;

    // Останавливаем предыдущий звонок (если был)
    stopRingLoop(soundElement);

    soundElement.currentTime = 0;
    soundElement.play().catch(err => console.log("Play error:", err));

    const interval = setInterval(() => {
        soundElement.currentTime = 0;
        soundElement.play().catch(err => console.log("Play error:", err));
    }, playDuration + pauseDuration);

    // Сохраняем, чтобы потом остановить
    soundElement._ringInterval = interval;
}

export function stopRingLoop(soundElement) {
    if (!soundElement) return;
    
    if (soundElement._ringInterval) {
        clearInterval(soundElement._ringInterval);
        delete soundElement._ringInterval;
    }
    
    soundElement.pause();
    soundElement.currentTime = 0;
    soundElement.loop = false;
}


export function playSound(soundElement, loop = false) {
    if (!soundElement) return;
    
    soundElement.currentTime = 0;
    soundElement.loop = loop;
    soundElement.play().catch(e => console.log("Audio play error:", e));
}

export function showNotification(el, message, duration = 3000) {
    el.notificationText.textContent = message;
    el.notification.classList.remove("hidden");

    if (notificationTimeout) clearTimeout(notificationTimeout);
    if (duration > 0) {
        notificationTimeout = setTimeout(() => {
            el.notification.classList.add("hidden");
        }, duration);
    }
}

export function hideNotification(el) {
    el.notification.classList.add("hidden");
    if (notificationTimeout) clearTimeout(notificationTimeout);
}

export function updateUsersList(users, myId, remoteId, inCall, usersUl, usersList) {
    usersUl.innerHTML = "";
    for (const [id, user] of Object.entries(users)) {
        if (id === myId) continue;

        const li = document.createElement("li");
        li.textContent = user.name;
        li.dataset.userId = id;

        if (user.inCall && !inCall) {
            li.textContent += " (занят)";
            li.classList.add("disabled");
            li.style.opacity = "0.5";
            li.style.pointerEvents = "none";
        } else {
            li.style.cursor = "pointer";
        }

        usersUl.appendChild(li);
    }
    usersList.classList.toggle("hidden", inCall);
}
