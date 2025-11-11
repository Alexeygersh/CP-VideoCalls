from aiortc import VideoStreamTrack
import cv2
from av import VideoFrame

# Класс для захвата видео с камеры
class WebcamVideoTrack(VideoStreamTrack):
    def __init__(self):
        super().__init__()
        self.cap = cv2.VideoCapture(0)  # 0 = встроенная камера

    async def recv(self):
        pts, time_base = await self.next_timestamp()
        ret, frame = self.cap.read()

        if not ret:
            return None

        # Конвертация BGR (OpenCV) -> RGB (WebRTC)
        frame = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)

        # Создание VideoFrame
        video_frame = VideoFrame.from_ndarray(frame, format="rgb24")
        video_frame.pts = pts
        video_frame.time_base = time_base

        return video_frame

    def __del__(self):
        if self.cap:
            self.cap.release()