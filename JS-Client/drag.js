// --- Перетаскивание маленького видео ---
const localVideo = document.getElementById("localVideo");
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


// Сохраняем позицию в localStorage
localStorage.setItem("localVideoPosition", JSON.stringify({
    left: newLeft,
    top: newTop
}));
// Восстанавливаем позицию при загрузке (только если экран не маленький)
if (window.innerWidth >= 768) {
    const savedPos = localStorage.getItem("localVideoPosition");
    if (savedPos) {
        const { left, top } = JSON.parse(savedPos);
        localVideo.style.left = left + "px";
        localVideo.style.top = top + "px";
        localVideo.style.bottom = "auto";
        localVideo.style.right = "auto";
    }
} else {
    // На телефонах всегда снизу справа
    localVideo.style.left = "auto";
    localVideo.style.top = "auto";
    localVideo.style.right = "10px";
    localVideo.style.bottom = "10px";
}

// --- Двойной клик: меняем местами localVideo и remoteVideo ---
const remoteVideo = document.getElementById("remoteVideo");

localVideo.addEventListener("dblclick", () => {
    const container = document.querySelector(".video-container");

    if (localVideo.classList.contains("fullscreen")) {
        // Возврат обратно
        localVideo.classList.remove("fullscreen");
        remoteVideo.classList.remove("mini");

    } else {
        // Меняем местами
        localVideo.classList.add("fullscreen");
        remoteVideo.classList.add("mini");
    }
});
