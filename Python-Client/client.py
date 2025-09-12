import asyncio
import json
import websockets
import cv2
from aiortc import RTCPeerConnection, RTCSessionDescription
from aiortc.contrib.media import MediaPlayer

async def run():
    pc = RTCPeerConnection()

    # Камера/микрофон (Windows: MediaPlayer(0), Linux: "/dev/video0")
    player = MediaPlayer(
    "video=Integrated Camera:audio=Microphone (Realtek(R) Audio)",
    format="dshow"
    )


    if player.audio:
        pc.addTrack(player.audio)
    if player.video:
        pc.addTrack(player.video)

    @pc.on("track")
    def on_track(track):
        print("Получен медиатрек:", track.kind)

        if track.kind == "video":
            async def display_video():
                while True:
                    frame = await track.recv()
                    img = frame.to_ndarray(format="bgr24")
                    cv2.imshow("Remote Video (Browser)", img)
                    if cv2.waitKey(1) & 0xFF == ord("q"):
                        break
                cv2.destroyAllWindows()

            asyncio.ensure_future(display_video())

    async with websockets.connect("ws://localhost:8080") as ws:
        async def send_sdp(desc):
            await pc.setLocalDescription(desc)
            await ws.send(json.dumps({"sdp": pc.localDescription.to_dict()}))

        async for message in ws:
            data = json.loads(message)

            if "sdp" in data:
                desc = RTCSessionDescription(**data["sdp"])
                await pc.setRemoteDescription(desc)

                if desc.type == "offer":
                    answer = await pc.createAnswer()
                    await send_sdp(answer)

            elif "candidate" in data:
                candidate = data["candidate"]
                await pc.addIceCandidate(candidate)

asyncio.run(run())
