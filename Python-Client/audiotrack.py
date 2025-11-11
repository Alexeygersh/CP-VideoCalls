import asyncio
import time
import uuid
from aiortc import  AudioStreamTrack
import pyaudio
import numpy as np
import threading
import av


class MicrophoneAudioTrack(AudioStreamTrack):
    """
    Захват аудио с микрофона (PCM, 16-bit, mono, 48000 Hz — стандарт для WebRTC Opus).
    """

    def __init__(self):
        self._id = str(uuid.uuid4())
        super().__init__()
        print(f"Аудио-трек создан: ID = {self._id}")

        self.rate = 48000
        self.chunk = 1024
        self.p = pyaudio.PyAudio()

        # # Печать устройств
        # print("Доступные микрофоны:")
        # for i in range(self.p.get_device_count()):
        #     dev = self.p.get_device_info_by_index(i)
        #     if dev['maxInputChannels'] > 0:
        #         print(f"  [{i}] {dev['name']} (rate: {dev['defaultSampleRate']})")


        selected = 0 # Берется первый микрофон

        self.stream = self.p.open(
            format=pyaudio.paInt16,
            channels=1,
            rate=self.rate,
            input=True,
            frames_per_buffer=self.chunk,
            input_device_index=selected
        )

        self._queue = asyncio.Queue()
        self.running = True
        self.loop = asyncio.get_running_loop()  # ← Сохраняем из основного потока!

        self.thread = threading.Thread(target=self._read_audio, daemon=True)
        self.thread.start()

    # def _audio_callback(self, in_data, frame_count, time_info, status):
    #     """Колбэк PyAudio — добавляет данные в очередь."""
    #     if self.running:
    #         self.audio_queue.put_nowait(in_data)
    #     return (in_data, pyaudio.paContinue)

    def _read_audio(self):
        while self.running:
            try:
                data = self.stream.read(self.chunk, exception_on_overflow=False)
                samples = np.frombuffer(data, dtype=np.int16).reshape(-1, 1)
                frame = av.AudioFrame.from_ndarray(samples, format="s16", layout="mono")
                frame.sample_rate = self.rate
                # Безопасно отправляем в asyncio-очередь
                self.loop.call_soon_threadsafe(self._queue.put_nowait, frame)
            except:
                if self.running:
                    time.sleep(0.001)

    async def recv(self):
        return await self._queue.get()

    def __del__(self):
        self.running = False
        if hasattr(self, 'stream') and self.stream:
            self.stream.stop_stream()
            self.stream.close()
        if hasattr(self, 'p') and self.p:
            self.p.terminate()