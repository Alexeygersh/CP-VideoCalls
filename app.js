const startScreen = document.getElementById("startScreen");
const nicknameInput = document.getElementById("nickname");
const joinBtn = document.getElementById("joinBtn");
const usersList = document.getElementById("usersList");
const usersUl = document.getElementById("users");
const menuToggle = document.getElementById("menuToggle");
const menu = document.getElementById("menu");
const toggleMic = document.getElementById("toggleMic");
const toggleCam = document.getElementById("toggleCam");
const hangupBtn = document.getElementById("hangup");
const remoteVideo = document.getElementById("remoteVideo");
const localVideo = document.getElementById("localVideo");

let nickname = "";
let users = {};
let myName, myId;
let micEnabled = true;
let camEnabled = true;
let pc, localStream, remoteId;
let inCall = false;


// Audio elements for notifications
let incomingCallSound, outgoingCallSound, callEndSound;


// Encryption key for basic XOR encryption
const ENCRYPTION_KEY = "webRTCcallKey";

// Function to XOR encrypt/decrypt data
function xorCrypt(data, key) {
    if (!data || !key) return data;
    
    let result = '';
    for (let i = 0; i < data.length; i++) {
        result += String.fromCharCode(data.charCodeAt(i) ^ key.charCodeAt(i % key.length));
    }
    return result;
}

// Function to encrypt signaling data
function encryptData(data) {
    try {
        const jsonData = JSON.stringify(data);
        const encrypted = xorCrypt(jsonData, ENCRYPTION_KEY);
        return btoa(encrypted); // Base64 encode for transport
    } catch (e) {
        console.error("Encryption error:", e);
        return null;
    }
}

// Function to decrypt signaling data
function decryptData(encryptedData) {
    try {
        const decoded = atob(encryptedData); // Base64 decode
        const decrypted = xorCrypt(decoded, ENCRYPTION_KEY);
        return JSON.parse(decrypted);
    } catch (e) {
        console.error("Decryption error:", e);
        return null;
    }
}

// Function to play a sound
function playSound(soundElement) {
    if (soundElement) {
        // Reset the playback to the beginning
        soundElement.currentTime = 0;
        soundElement.play().catch(e => console.log("Audio play error:", e));
    }
}


// Initialize audio elements after DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    incomingCallSound = document.getElementById('incomingCallSound');
    outgoingCallSound = document.getElementById('outgoingCallSound');
    callEndSound = document.getElementById('callEndSound');
});

const ws = new WebSocket(CONFIG.wsUrl);
ws.onopen = () => console.log("WS opened");
ws.onclose = (e) => console.log("WS closed", e);
ws.onerror = (e) => console.error("WS error", e);


// --- обновление списка ---
function updateUsersList() {
  usersUl.innerHTML = "";
  for (const [id, name] of Object.entries(users)) {
    if (id === myId) continue;
    const li = document.createElement("li");

    if (inCall && remoteId !== myId) {
      li.textContent = `${name} (занят)`;
      li.style.opacity = "0.5";
      li.style.pointerEvents = "none";
    } else {
      li.textContent = name;
      li.addEventListener("click", async () => {
        await startCall(id);
        usersList.classList.remove("active");
      });
    }

    usersUl.appendChild(li);
  }

  // контролируем видимость всего списка
  usersList.classList.toggle("hidden", !inCall);
}

// Показать уведомление
function showNotification(message, duration = null) {
  const notification = document.getElementById("callNotification");
  const notificationText = document.getElementById("notificationText");
  notificationText.textContent = message;
  notification.classList.remove("hidden");
  if (duration) {
    setTimeout(() => {
      notification.classList.add("hidden");
    }, duration);
  }
}

// Скрыть уведомление
function hideNotification() {
  const notification = document.getElementById("callNotification");
  notification.classList.add("hidden");
}



// --- кнопка входа ---
joinBtn.addEventListener("click", (e) => {
  e.preventDefault();
  nickname = nicknameInput.value.trim();
  if (!nickname) {
    alert("Введите ник!");
    return;
  }

  ws.send(JSON.stringify({ type: "setName", name: nickname }));

  // блокируем ввод до ответа сервера
  joinBtn.disabled = true;
  nicknameInput.disabled = true;
});



// --- управление меню ---
menuToggle.addEventListener("click", () => {
  menu.classList.toggle("hidden");
});

// Закрытие меню по клику вне его
document.addEventListener("click", (e) => {
  if (!menu.contains(e.target) && !menuToggle.contains(e.target)) {
    menu.classList.add("hidden");
  }
});

toggleMic.addEventListener("click", () => {
  micEnabled = !micEnabled;
  localStream?.getAudioTracks().forEach(track => track.enabled = micEnabled);
  toggleMic.innerHTML = micEnabled 
    ? `<img src="icons/mic.svg" alt="Mic On" width="24" height="24">`
    : `<img src="icons/mic_off.svg" alt="Mic Off" width="24" height="24">`;

});

toggleCam.addEventListener("click", () => {
  camEnabled = !camEnabled;
  localStream?.getVideoTracks().forEach(track => track.enabled = camEnabled);
  toggleCam.innerHTML = camEnabled 
    ? `<img src="icons/cam.svg" alt="Cam On" width="24" height="24">`
    : `<img src="icons/cam_off.svg" alt="Cam Off" width="24" height="24">`;
});


hangupBtn.addEventListener("click", () => {
  if (pc) {
    pc.close();
    pc = null;
  }
  if (localStream) {
    localStream.getTracks().forEach(track => track.stop());
    localStream = null;
    localVideo.srcObject = null;
  }
  inCall = false;
  ws.send(JSON.stringify({ type: "hangup", target: remoteId })); // Уведомляем второго пользователя
  remoteId = null;
  remoteVideo.srcObject = null;
  remoteVideo.classList.remove("mini");
  localVideo.classList.remove("fullscreen");
  showNotification("Звонок завершён", 3000);
  
  // Play call end sound
  playSound(callEndSound);
  
  usersList.classList.add("active");
  updateUsersList();
});

// --- обработка сообщений от сервера ---
ws.onmessage = async (event) => {
  const data = JSON.parse(event.data);

  if (data.type === "id") {
    myId = data.id;
    console.log("My ID:", myId);
    return;
  }

  if (data.type === "registered") {
    console.log("✅ Успешная регистрация:", data);
    myName = data.name;
    startScreen.style.display = "none";
    usersList.classList.add("active");
    updateUsersList();
    return;
  }

  if (data.type === "error") {
    alert(data.message || "Ошибка от сервера");
    joinBtn.disabled = false;
    nicknameInput.disabled = false;
    return;
  }

  if (data.type === "users") {
    users = {};
    data.users.forEach(u => users[u.id] = u.name);
    if (!inCall) updateUsersList();
    return;
  }

  if (data.type === "incomingCall") {
    const modal = document.getElementById("incomingModal");
    const callerName = document.getElementById("callerName");
    const acceptBtn = document.getElementById("acceptBtn");
    const rejectBtn = document.getElementById("rejectBtn");

    callerName.textContent = `📞 Входящий звонок от ${data.name}`;
    modal.classList.remove("hidden");

    // Play incoming call sound
    playSound(incomingCallSound);

    acceptBtn.onclick = async () => {

      modal.classList.add("hidden");
      inCall = true;
      usersList.classList.remove("active");
      menu.classList.add("hidden");
      remoteId = data.from;
      await start();

      pc = new RTCPeerConnection();
      localStream.getTracks().forEach(track => pc.addTrack(track, localStream));

      pc.ontrack = (event) => {
        remoteVideo.srcObject = event.streams[0];
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          // Encrypt candidate data before sending
          const encryptedData = encryptData({ type: "candidate", candidate: event.candidate, target: remoteId });
          if (encryptedData) {
            ws.send(JSON.stringify({ type: "encrypted", data: encryptedData, target: remoteId }));

          }
        }
      };

      pc.onconnectionstatechange = () => {
      if (pc.connectionState === "disconnected" || pc.connectionState === "closed") {
        if (inCall) {
          inCall = false;
          remoteId = null;
          remoteVideo.srcObject = null;
          remoteVideo.classList.remove("mini");
          localVideo.classList.remove("fullscreen");
          showNotification("Звонок завершён из-за разрыва соединения", 3000);
          usersList.classList.add("active");
          updateUsersList();
        }
      }
    };

      await pc.setRemoteDescription(new RTCSessionDescription(data.offer));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      // Encrypt answer data before sending
      const encryptedAnswer = encryptData({ type: "answer", answer, target: remoteId });
      if (encryptedAnswer) {
        ws.send(JSON.stringify({ type: "encrypted", data: encryptedAnswer, target: remoteId }));
      }

      updateUsersList(); //сразу обновим список
    };

    rejectBtn.onclick = () => {
      modal.classList.add("hidden");
      ws.send(JSON.stringify({ type: "reject", target: data.from }));
      usersList.classList.add("active");
    };

    return;
  }

  if (data.type === "reject") {
    alert("❌ Пользователь отклонил звонок");
    if (pc) {
      pc.close();
      pc = null;
    }
    inCall = false;
    remoteId = null;
    usersList.classList.add("active");
    updateUsersList();
    return;
  }

  if (data.type === "answer") {
    if (pc) await pc.setRemoteDescription(new RTCSessionDescription(data.answer));
    usersList.classList.remove("active");
    menu.classList.add("hidden");
    hideNotification(); // Скрываем уведомление
    updateUsersList(); //скрываем список у звонящего
    return;
  }

  if (data.type === "candidate") {
    try {
      if (pc) await pc.addIceCandidate(new RTCIceCandidate(data.candidate));
    } catch (e) {
      console.error("Error adding ICE", e);
    }
    return;
  }

  if (data.type === "hangup") {
    if (pc) {
      pc.close();
      pc = null;
    }
    if (localStream) {
      localStream.getTracks().forEach(track => track.stop());
      localStream = null;
      localVideo.srcObject = null;
    }
    inCall = false;
    remoteId = null;
    remoteVideo.srcObject = null;
    remoteVideo.classList.remove("mini");
    localVideo.classList.remove("fullscreen");
    showNotification("Звонок завершён", 3000);
    
    // Play call end sound
    playSound(callEndSound);
    
    usersList.classList.add("active");
    updateUsersList();
    return;
  }

  // Handle encrypted data
  if (data.type === "encrypted") {
    console.log("🔐 Received encrypted data");
    const decryptedData = decryptData(data.data);
    if (!decryptedData) {
      console.error("Failed to decrypt data");
      return;
    }

    decryptedData.from = data.from;
    
    // Handle the decrypted data based on its type
    if (decryptedData.type === "answer") {
      if (pc) await pc.setRemoteDescription(new RTCSessionDescription(decryptedData.answer));
      usersList.classList.remove("active");
      menu.classList.add("hidden");
      hideNotification(); // Скрываем уведомление
      updateUsersList(); //скрываем список у звонящего
      return;
    }
    
    if (decryptedData.type === "candidate") {
      try {
        if (pc) await pc.addIceCandidate(new RTCIceCandidate(decryptedData.candidate));
      } catch (e) {
        console.error("Error adding ICE", e);
      }
      return;
    }
    
    if (decryptedData.type === "offer") {
      // Handle incoming encrypted offer

      console.log("📥 Incoming offer:");
      console.log("  from ID:", decryptedData.from);
      console.log("  known users:", users);
      console.log("  name found:", users[decryptedData.from]);

      const callerNameEl = document.getElementById("callerName");
      callerNameEl.textContent = `📞 Входящий звонок от ${users[decryptedData.from] || 'Неизвестный'}`;

      const modal = document.getElementById("incomingModal");
      const callerName = document.getElementById("callerName");
      const acceptBtn = document.getElementById("acceptBtn");
      const rejectBtn = document.getElementById("rejectBtn");

      callerName.textContent = `📞 Входящий звонок от ${users[decryptedData.from] || decryptedData.from}`;
      modal.classList.remove("hidden");

      // Play incoming call sound
      playSound(incomingCallSound);

      acceptBtn.onclick = async () => {
        modal.classList.add("hidden");
        inCall = true;
        usersList.classList.remove("active");
        menu.classList.add("hidden");
        remoteId = decryptedData.from;
        await start();

        pc = new RTCPeerConnection();
        localStream.getTracks().forEach(track => pc.addTrack(track, localStream));

        pc.ontrack = (event) => {
          remoteVideo.srcObject = event.streams[0];
        };

        pc.onicecandidate = (event) => {
          if (event.candidate) {
            // Encrypt candidate data before sending
            const encryptedData = encryptData({ type: "candidate", candidate: event.candidate, target: decryptedData.from });
            if (encryptedData) {
              ws.send(JSON.stringify({ type: "encrypted", data: encryptedData, target: decryptedData.from }));
            }
          }
        };

        pc.onconnectionstatechange = () => {
          if (pc.connectionState === "disconnected" || pc.connectionState === "closed") {
            if (inCall) {
              inCall = false;
              remoteId = null;
              remoteVideo.srcObject = null;
              remoteVideo.classList.remove("mini");
              localVideo.classList.remove("fullscreen");
              showNotification("Звонок завершён из-за разрыва соединения", 3000);
              usersList.classList.add("active");
              updateUsersList();
            }
          }
        };

        await pc.setRemoteDescription(new RTCSessionDescription(decryptedData.offer));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        // Encrypt answer data before sending
        const encryptedAnswer = encryptData({ type: "answer", answer, target: decryptedData.from });
        if (encryptedAnswer) {
          ws.send(JSON.stringify({ type: "encrypted", data: encryptedAnswer, target: decryptedData.from }));
        }

        updateUsersList(); //сразу обновим список
      };

      rejectBtn.onclick = () => {
        modal.classList.add("hidden");
        ws.send(JSON.stringify({ type: "reject", target: decryptedData.from }));
        usersList.classList.add("active");
      };

      return;
    }
  }

};




// --- функции WebRTC ---
async function start() {
  console.log("navigator.mediaDevices:", navigator.mediaDevices);

  // // Удаляем старые обработчики (чтобы не дублировать)
  // localVideo.removeEventListener("mousedown", startDrag);
  // localVideo.removeEventListener("touchstart", startDrag);

  // // Перепривязываем
  // localVideo.addEventListener("mousedown", startDrag);
  // localVideo.addEventListener("touchstart", startDrag);


  if (!navigator.mediaDevices) {
    alert("❌ Камера/микрофон недоступны! Откройте страницу через http://localhost или HTTPS.");
    throw new Error("MediaDevices not supported");
  }


  if (!localStream) {
    localStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
    localVideo.srcObject = localStream;
  }
}

/*
// Функция для показа уведомления
function showCallNotification(targetId) {
  const callNotification = document.getElementById('callNotification');
  callNotification.innerHTML = `📞 Идет звонок `; //${targetId}
  callNotification.style.display = 'block';
}

// Функция для удаления уведомления
function hideCallNotification() {
  const callNotification = document.getElementById('callNotification');
  callNotification.remove(); 
  // callNotification.style.display = 'none';
}
*/

async function startCall(targetId) {

  console.log("📞 startCall called with targetId:", targetId);

  inCall = true;
  remoteId = targetId;

  usersList.classList.remove("active");
  menu.classList.add("hidden");

  try {
    await start();

    pc = new RTCPeerConnection();
    localStream.getTracks().forEach(track => pc.addTrack(track, localStream));

    pc.ontrack = (event) => {
      remoteVideo.srcObject = event.streams[0];
    };

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        // Encrypt candidate data before sending
        const encryptedCandidate = encryptData({ type: "candidate", candidate: event.candidate, target: remoteId });
        if (encryptedCandidate) {
          ws.send(JSON.stringify({ type: "encrypted", data: encryptedCandidate, target: remoteId }));
        }
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "disconnected" || pc.connectionState === "closed") {
        if (inCall) {
          inCall = false;
          remoteId = null;
          remoteVideo.srcObject = null;
          remoteVideo.classList.remove("mini");
          localVideo.classList.remove("fullscreen");
          showNotification("Звонок завершён из-за разрыва соединения", 3000);
          usersList.classList.add("active");
          updateUsersList();
        }
      }
    };

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    // Encrypt offer data before sending
    const encryptedOffer = encryptData({ type: "offer", offer, target: remoteId });
    if (encryptedOffer) {
      console.log("📤 Sending encrypted offer to", remoteId);
      ws.send(JSON.stringify({ type: "encrypted", data: encryptedOffer, target: remoteId }));
    }
    else{
      console.error("❌ Failed to encrypt offer");
    }

    // Play outgoing call sound
    playSound(outgoingCallSound);

    showNotification("📞 Идет звонок", 30000); // Показываем на 30 секунд или до ответа
    updateUsersList(); //скрыть список у звонящего

  } catch (error) {
    console.error("Ошибка в startCall:", error);
    inCall = false;
    remoteId = null;
    usersList.classList.remove("hidden");
    menu.classList.remove("hidden");
    updateUsersList();
  }
}
