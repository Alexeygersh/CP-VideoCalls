export function initDrag(localVideo, remoteVideo) {
    let isDragging = false;
    let offsetX, offsetY;

    function startDrag(e) {
        isDragging = true;
        const rect = localVideo.getBoundingClientRect();
        offsetX = (e.type === "mousedown" ? e.clientX : e.touches[0].clientX) - rect.left;
        offsetY = (e.type === "mousedown" ? e.clientY : e.touches[0].clientY) - rect.top;
    }

    function onDrag(e) {
        if (!isDragging) return;
        e.preventDefault();

        const x = e.type.startsWith("touch") ? e.touches[0].clientX : e.clientX;
        const y = e.type.startsWith("touch") ? e.touches[0].clientY : e.clientY;

        const container = document.querySelector(".video-container").getBoundingClientRect();
        const videoRect = localVideo.getBoundingClientRect();

        let newLeft = x - container.left - offsetX;
        let newTop = y - container.top - offsetY;

        newLeft = Math.max(0, Math.min(container.width - videoRect.width, newLeft));
        newTop = Math.max(0, Math.min(container.height - videoRect.height, newTop));

        localVideo.style.left = newLeft + "px";
        localVideo.style.top = newTop + "px";
        localVideo.style.bottom = "auto";
        localVideo.style.right = "auto";

        if (window.innerWidth >= 768) {
            localStorage.setItem("localVideoPosition", JSON.stringify({ left: newLeft, top: newTop }));
        }
    }

    function stopDrag() {
        isDragging = false;
    }

    localVideo.addEventListener("mousedown", startDrag);
    localVideo.addEventListener("touchstart", startDrag);
    window.addEventListener("mousemove", onDrag);
    window.addEventListener("touchmove", onDrag);
    window.addEventListener("mouseup", stopDrag);
    window.addEventListener("touchend", stopDrag);

    // Двойной клик — смена размера
    function toggleVideosSize() {
        if (localVideo.classList.contains("fullscreen")) {
            localVideo.classList.remove("fullscreen");
            remoteVideo.classList.remove("mini");
            setMiniPosition(localVideo);
        } else {
            localVideo.classList.add("fullscreen");
            remoteVideo.classList.add("mini");
        }
    }

    function setMiniPosition(videoEl) {
        videoEl.style.left = "auto";
        videoEl.style.top = "auto";
        videoEl.style.right = "10px";
        videoEl.style.bottom = "10px";
    }

    localVideo.addEventListener("dblclick", toggleVideosSize);
    remoteVideo.addEventListener("dblclick", toggleVideosSize);
}