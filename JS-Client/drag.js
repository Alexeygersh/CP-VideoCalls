// --- Перетаскивание маленького видео ---
const localVideo = document.getElementById("localVideo");
const remoteVideo = document.getElementById("remoteVideo");
let isDragging = false;
let offsetX, offsetY;

function startDrag(e) {
    isDragging = true;
    const rect = localVideo.getBoundingClientRect();
    if (e.type === "mousedown") {
        offsetX = e.clientX - rect.left;
        offsetY = e.clientY - rect.top;
    } else if (e.type === "touchstart") {
        offsetX = e.touches[0].clientX - rect.left;
        offsetY = e.touches[0].clientY - rect.top;
    }
}

function onDrag(e) {
    if (!isDragging) return;
    e.preventDefault();

    let x, y;
    if (e.type.startsWith("touch")) {
        x = e.touches[0].clientX;
        y = e.touches[0].clientY;
    } else {
        x = e.clientX;
        y = e.clientY;
    }

    const container = document.querySelector(".video-container").getBoundingClientRect();
    const videoRect = localVideo.getBoundingClientRect();

    // новые координаты (ограничиваем рамками контейнера)
    let newLeft = x - container.left - offsetX;
    let newTop = y - container.top - offsetY;

    newLeft = Math.max(0, Math.min(container.width - videoRect.width, newLeft));
    newTop = Math.max(0, Math.min(container.height - videoRect.height, newTop));

    localVideo.style.left = newLeft + "px";
    localVideo.style.top = newTop + "px";
    localVideo.style.bottom = "auto";
    localVideo.style.right = "auto";

    if (window.innerWidth >= 768) {
        localStorage.setItem("localVideoPosition", JSON.stringify({
            left: newLeft,
            top: newTop
        }));
    }
}

function stopDrag() {
    isDragging = false;
}

// ПК
localVideo.addEventListener("mousedown", startDrag);
window.addEventListener("mousemove", onDrag);
window.addEventListener("mouseup", stopDrag);

// Телефон
localVideo.addEventListener("touchstart", startDrag);
window.addEventListener("touchmove", onDrag);
window.addEventListener("touchend", stopDrag);


// --- Двойной клик: меняем местами localVideo и remoteVideo ---
function toggleVideosSize() {
  if (localVideo.classList.contains("fullscreen")) {
    // вернуть remote в большое, local в маленькое
    localVideo.classList.remove("fullscreen");
    remoteVideo.classList.remove("mini");

    setMiniPosition(localVideo);

  /*} else if (remoteVideo.classList.contains("mini")) {
    // вернуть local в большое, remote в обычное
    localVideo.classList.remove("fullscreen");
    remoteVideo.classList.remove("mini");

    setMiniPosition(localVideo);*/

  } else {
    // local становится большим, remote — маленьким
    localVideo.classList.add("fullscreen");
    remoteVideo.classList.add("mini");

    //setMiniPosition(remoteVideo);
  }
}

// Унифицированная функция для установки позиции маленького видео
function setMiniPosition(videoEl) {
  videoEl.style.left = "auto";
  videoEl.style.top = "auto";
  videoEl.style.right = "10px";
  videoEl.style.bottom = "10px";
}

// Двойной клик по любому видео
localVideo.addEventListener("dblclick", toggleVideosSize);
remoteVideo.addEventListener("dblclick", toggleVideosSize);

