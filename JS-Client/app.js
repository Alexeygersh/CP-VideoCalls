let nickname = "";
let users = {};
let myName, myId;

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

let micEnabled = true;
let camEnabled = true;



const ws = new WebSocket(CONFIG.wsUrl);
ws.onopen = () => console.log("WS opened");
ws.onclose = (e) => console.log("WS closed", e);
ws.onerror = (e) => console.error("WS error", e);

let pc, localStream, remoteId;
let inCall = false;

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

// --- обновление списка ---
function updateUsersList() {
  usersUl.innerHTML = "";
  for (const [id, name] of Object.entries(users)) {
    if (id === myId) continue;
    const li = document.createElement("li");

    if (inCall) {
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
        document.getElementById("remoteVideo").srcObject = event.streams[0];
      };
      pc.onicecandidate = (event) => {
        if (event.candidate) {
          ws.send(JSON.stringify({ type: "candidate", candidate: event.candidate, target: remoteId }));
        }
      };

      await pc.setRemoteDescription(new RTCSessionDescription(data.offer));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      ws.send(JSON.stringify({ type: "answer", answer, target: remoteId }));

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
};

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
  //toggleMic.textContent = micEnabled ? "🎤" : "🔇";
  toggleMic.innerHTML = micEnabled 
    ? `<img src="icons/mic.svg" alt="Mic On" width="24" height="24">`
    : `<img src="icons/mic_off.svg" alt="Mic Off" width="24" height="24">`;

});

toggleCam.addEventListener("click", () => {
  camEnabled = !camEnabled;
  localStream?.getVideoTracks().forEach(track => track.enabled = camEnabled);
  //toggleCam.textContent = camEnabled ? "📷" : "🚫";
  toggleCam.innerHTML = camEnabled 
    ? `<img src="icons/cam.svg" alt="Cam On" width="24" height="24">`
    : `<img src="icons/cam_off.svg" alt="Cam Off" width="24" height="24">`;
});

hangupBtn.addEventListener("click", () => {
  if (pc) {
    pc.close();
    pc = null;
  }
  inCall = false;
  remoteId = null;
  document.getElementById("remoteVideo").srcObject = null;
  document.getElementById("remoteVideo").classList.remove("mini");
  document.getElementById("localVideo").classList.remove("fullscreen");
  alert("Звонок завершён");
  usersList.classList.add("active");
  updateUsersList();
});

// --- функции WebRTC ---
async function start() {
  if (!localStream) {
    localStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
    document.getElementById("localVideo").srcObject = localStream;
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

  inCall = true;
  remoteId = targetId;

  usersList.classList.remove("active");
  menu.classList.add("hidden");

  try {
    await start();

    pc = new RTCPeerConnection();
    localStream.getTracks().forEach(track => pc.addTrack(track, localStream));

    pc.ontrack = (event) => {
      document.getElementById("remoteVideo").srcObject = event.streams[0];
    };

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        ws.send(JSON.stringify({ type: "candidate", candidate: event.candidate, target: remoteId }));
      }
    };

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    ws.send(JSON.stringify({ type: "offer", offer, target: remoteId }));

    updateUsersList(); //скрыть список у звонящего
    alert("📞 Идет звонок "); // на определенное число времени

  } catch (error) {
    console.error("Ошибка в startCall:", error);
    inCall = false;
    remoteId = null;
    usersList.classList.remove("hidden");
    menu.classList.remove("hidden");
    updateUsersList();
  }
}
