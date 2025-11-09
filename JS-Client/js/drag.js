export function initDrag(localVideo, remoteVideo) {
    let isDragging = false;
    let offsetX, offsetY;

    function startDrag(e) {
        if (e.type === "touchstart") {
            e.preventDefault();
            e = e.touches[0];
        }

        isDragging = true;
        const rect = localVideo.getBoundingClientRect();
        offsetX = e.clientX - rect.left;
        offsetY = e.clientY - rect.top;

        localVideo.classList.add("dragging");
    }

    function onDrag(e) {
        if (!isDragging) return;

        if (e.type === "touchmove") {
            e.preventDefault();
            e = e.touches[0];
        }

        const x = e.clientX;
        const y = e.clientY;

        const container = document.querySelector(".video-container").getBoundingClientRect();
        const videoRect = localVideo.getBoundingClientRect();

        let newLeft = x - container.left - offsetX;
        let newTop = y - container.top - offsetY;

        newLeft = Math.max(10, Math.min(container.width - videoRect.width - 10, newLeft));
        newTop = Math.max(10, Math.min(container.height - videoRect.height - 80, newTop));

        localVideo.style.left = newLeft + "px";
        localVideo.style.top = newTop + "px";
        localVideo.style.right = "auto";
        localVideo.style.bottom = "auto";

        // Сохраняем позицию только на десктопе
        if (window.innerWidth >= 768) {
            localStorage.setItem("localVideoPosition", JSON.stringify({ left: newLeft, top: newTop }));
        }
    }

    function stopDrag() {
        if (!isDragging) return;
        isDragging = false;
        localVideo.classList.remove("dragging");
    }

    // смена
    function toggleVideosSize() {
        if (localVideo.classList.contains("fullscreen")) {
            // Возврат в мини
            localVideo.classList.remove("fullscreen");
            remoteVideo.classList.remove("mini");

            // // Сброс позиций
            // localVideo.style.transition = "all 0.3s ease-out";
            // localVideo.style.left = "auto";
            // localVideo.style.top = "auto";
            // localVideo.style.right = "15px";
            // localVideo.style.bottom = "90px";
            // Сброс всех inline стилей
            localVideo.style.cssText = '';
            remoteVideo.style.cssText = '';
            
            // Применяем базовые стили через класс
            setTimeout(() => {
                //localVideo.style.transition = "";
                // Возврат к сохранённой позиции на десктопе
                if (window.innerWidth >= 768) {
                    const saved = localStorage.getItem("localVideoPosition");
                    if (saved) {
                        const pos = JSON.parse(saved);
                        localVideo.style.left = pos.left + "px";
                        localVideo.style.top = pos.top + "px";
                        localVideo.style.right = "auto";
                        localVideo.style.bottom = "auto";
                    }
                }
            }, 50);
        } else {
            // Полный экран
            localVideo.classList.add("fullscreen");
            remoteVideo.classList.add("mini");

        }
    }

    // === Слушатели ===
    localVideo.addEventListener("mousedown", startDrag);
    localVideo.addEventListener("touchstart", startDrag, { passive: false });

    window.addEventListener("mousemove", onDrag);
    window.addEventListener("touchmove", onDrag, { passive: false });

    window.addEventListener("mouseup", stopDrag);
    window.addEventListener("touchend", stopDrag);

    // Двойной клик — по обоим видео
    localVideo.addEventListener("dblclick", toggleVideosSize);
    remoteVideo.addEventListener("dblclick", toggleVideosSize);

    // Загрузка сохранённой позиции (только десктоп)
    if (window.innerWidth >= 768) {
        const saved = localStorage.getItem("localVideoPosition");
        if (saved) {
            const pos = JSON.parse(saved);
            localVideo.style.left = pos.left + "px";
            localVideo.style.top = pos.top + "px";
            localVideo.style.right = "auto";
            localVideo.style.bottom = "auto";
        }
    }
}