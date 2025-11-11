from crypt import decrypt_data, encrypt_data  # шифруемся
from audiotrack import MicrophoneAudioTrack  # захват микрофона
from videotrack import WebcamVideoTrack     # захват видео

import websockets
import ssl
import asyncio
import json
from aiortc import RTCPeerConnection, RTCSessionDescription, RTCIceCandidate
import cv2
import sounddevice as sd


# Отключаем проверку сертификата
ssl_context = ssl.create_default_context()
ssl_context.check_hostname = False
ssl_context.verify_mode = ssl.CERT_NONE

# Основной класс. Тут и RTCPeerConnection
class WebRTCClient:
    def __init__(self, server_url, nickname):
        self.server_url = server_url
        self.nickname = nickname
        self.ws = None
        self.pc = None
        self.my_id = None
        self.remote_id = None
        self.users = {}



    async def connect(self):
        """Подключение к серверу"""
        self.ws = await websockets.connect(self.server_url, ssl=ssl_context)
        print(f"✅ Подключено к серверу: {self.server_url}")

        # Слушаем сообщения
        asyncio.create_task(self.listen())

    async def listen(self):
        """Обработка входящих сообщений"""
        try:
            async for message in self.ws:
                data = json.loads(message)
                await self.handle_message(data)
        except websockets.exceptions.ConnectionClosed:
            print("❌ Соединение закрыто")

    def parse_ice_candidate(self, candidate_str):
        """
        Парсинг ICE-кандидат в формате:
        candidate:foundation component transport priority ip port typ type ...
        """
        if not candidate_str.startswith("candidate:"):
            print(f"Некорректный префикс: {candidate_str}")
            return None

        # Убираем "candidate:"
        parts = candidate_str[10:].strip().split()

        if len(parts) < 8:
            print(f"Слишком мало полей: {candidate_str}")
            return None

        try:
            foundation = parts[0]
            component = int(parts[1])  # 1 или 2
            transport = parts[2].lower()  # 'udp' или 'tcp'
            priority = int(parts[3])
            ip = parts[4]
            port = int(parts[5])

            # Ищем "typ"
            try:
                typ_idx = parts.index("typ")
            except ValueError:
                print(f"Нет 'typ' в: {candidate_str}")
                return None

            if typ_idx + 1 >= len(parts):
                return None
            candidate_type = parts[typ_idx + 1]

            # Дополнительные параметры (raddr, rport, tcptype и т.д.)
            relatedAddress = None
            relatedPort = None
            tcptype = None

            i = typ_idx + 2
            while i + 1 < len(parts):
                key = parts[i]
                value = parts[i + 1]
                if key == "raddr":
                    relatedAddress = value
                elif key == "rport":
                    relatedPort = int(value)
                elif key == "tcptype":
                    tcptype = value
                # Игнорируем generation, ufrag, network-id и т.д.
                i += 2
            else:
                i += 1  # если нет пары

            return {
                "foundation": foundation,
                "component": component,
                "protocol": transport,  # ← udp/tcp
                "priority": priority,
                "ip": ip,
                "port": port,
                "type": candidate_type,
                "relatedAddress": relatedAddress,
                "relatedPort": relatedPort,
                "tcptype": tcptype,
            }

        except (ValueError, IndexError) as e:
            print(f"Ошибка парсинга ICE: {candidate_str} | {e}")
            return None

    async def handle_message(self, data):
        """Обработка сообщений от сервера"""
        msg_type = data.get("type")

        if msg_type == "id":
            self.my_id = data["id"]
            print(f"📝 Мой ID: {self.my_id}")

            # Регистрируем имя
            await self.send({
                "type": "setName",
                "name": self.nickname,
                "inCall": False
            })

        elif msg_type == "registered":
            print(f"✅ Зарегистрирован как: {data['name']}")

        elif msg_type == "users":
            self.users = {u["id"]: u for u in data["users"]}
            print(f"👥 Пользователи онлайн: {len(self.users)}")
            for user in data["users"]:
                if user["id"] != self.my_id:
                    status = "🔴 занят" if user.get("inCall") else "🟢 свободен"
                    print(f"   - {user['name']} ({user['id']}) {status}")

        elif msg_type == "encrypted":
            # Расшифровываем
            decrypted = decrypt_data(data["data"])
            decrypted["from"] = data["from"]

            if decrypted["type"] == "offer":
                print(f"📞 Входящий звонок от {data['from']}")
                await self.handle_offer(decrypted, data["from"])

            elif decrypted["type"] == "answer":
                print(f"✅ Звонок принят")
                await self.pc.setRemoteDescription(
                    RTCSessionDescription(
                        sdp=decrypted["answer"]["sdp"],
                        type=decrypted["answer"]["type"]
                    )
                )

            elif decrypted["type"] == "candidate":
                candidate_str = decrypted["candidate"]["candidate"]
                sdpMid = decrypted["candidate"]["sdpMid"]
                sdpMLineIndex = decrypted["candidate"]["sdpMLineIndex"]
                print(f"Получен ICE: {candidate_str}")
                parsed = self.parse_ice_candidate(candidate_str)
                if not parsed:
                    print("Пропущен некорректный ICE-кандидат")
                    return
                try:
                    ice_candidate = RTCIceCandidate(
                        foundation=parsed["foundation"],
                        component=parsed["component"],
                        protocol=parsed["protocol"],
                        priority=parsed["priority"],
                        ip=parsed["ip"],
                        port=parsed["port"],
                        type=parsed["type"],
                        relatedAddress=parsed["relatedAddress"],
                        relatedPort=parsed["relatedPort"],
                        sdpMid=sdpMid,
                        sdpMLineIndex=sdpMLineIndex
                    )
                    await self.pc.addIceCandidate(ice_candidate)
                    print(f"Добавлен ICE: {parsed['ip']}:{parsed['port']} ({parsed['type']})")
                except Exception as e:
                    print(f"Ошибка при add-ice-candidate: {e}")

        elif msg_type == "hangup":
            print("📴 Звонок завершён")
            await self.hangup()

        elif msg_type == "reject":
            print("❌ Звонок отклонён")
            await self.hangup()

    async def send(self, data):
        """Отправка сообщения на сервер"""
        await self.ws.send(json.dumps(data))

    async def call(self, target_id):
        """Звонок пользователю"""
        if target_id not in self.users:
            print(f"❌ Пользователь {target_id} не найден")
            return

        target_name = self.users[target_id]["name"]
        print(f"📞 Звоним {target_name}...")

        self.remote_id = target_id

        # Создаём WebRTC соединение
        self.pc = RTCPeerConnection()

        # Добавляем треки (видео + аудио)
        video_track = WebcamVideoTrack()
        self.pc.addTrack(video_track)

        try:
            audio_track = MicrophoneAudioTrack()
            self.pc.addTrack(audio_track)
            print("Аудио-трек добавлен")
        except Exception as e:
            print("Аудио НЕ добавлено:", e)


        offer = await self.pc.createOffer()
        await self.pc.setLocalDescription(offer)


        @self.pc.on("track")
        async def on_track(track):
            print(f"Трек: {track.kind}, ID: {track.id}, readyState: {track.readyState}")
            if track.kind == "audio":
                print("АУДИО: пытаюсь воспроизвести...")

                while True:
                    frame = await track.recv()
                    samples = frame.to_ndarray().flatten()
                    sd.play(samples, samplerate=48000)
                    sd.wait()
            elif track.kind == "video":
                frame = await track.recv()
                img = frame.to_ndarray(format="bgr24")
                cv2.imshow("Remote Video", img)

        @self.pc.on("icecandidate")
        async def on_icecandidate(event):
            print(f"Отправляю ICE: {event.candidate.candidate}")
            if event.candidate:
                encrypted = encrypt_data({
                    "type": "candidate",
                    "candidate": {
                        "candidate": event.candidate.candidate,
                        "sdpMid": event.candidate.sdpMid,
                        "sdpMLineIndex": event.candidate.sdpMLineIndex
                    },
                    "target": target_id
                })
                await self.send({
                    "type": "encrypted",
                    "data": encrypted,
                    "target": target_id
                })

        # Создаём offer
        offer = await self.pc.createOffer()
        await self.pc.setLocalDescription(offer)

        # Отправляем offer
        encrypted_offer = encrypt_data({
            "type": "offer",
            "offer": {
                "type": offer.type,
                "sdp": offer.sdp
            },
            "target": target_id
        })

        await self.send({
            "type": "encrypted",
            "data": encrypted_offer,
            "target": target_id
        })

        await self.send({
            "type": "setInCall",
            "inCall": True,
            "target": target_id
        })

    async def handle_offer(self, msg, from_id):
        """Обработка входящего звонка"""
        self.remote_id = from_id

        # Создаём соединение
        self.pc = RTCPeerConnection()

        # Добавляем видео
        video_track = WebcamVideoTrack()
        self.pc.addTrack(video_track)

        @self.pc.on("track")
        async def on_track(track):
            print(f"📹 Получен трек: {track.kind}")
            if track.kind == "video":
                while True:
                    try:
                        frame = await track.recv()
                        img = frame.to_ndarray(format="bgr24")
                        cv2.imshow("Remote Video", img)
                        if cv2.waitKey(1) & 0xFF == ord('q'):
                            await self.hangup()
                            break
                    except:
                        break

        try:
            audio_track = MicrophoneAudioTrack()
            self.pc.addTrack(audio_track)
            print("✅ Микрофон добавлен (аудио-запись)")
        except Exception as e:
            print(f"❌ Аудио-запись недоступна: {e}")

        @self.pc.on("icecandidate")
        async def on_icecandidate(event):
            if event.candidate:
                encrypted = encrypt_data({
                    "type": "candidate",
                    "candidate": {
                        "candidate": event.candidate.candidate,
                        "sdpMid": event.candidate.sdpMid,
                        "sdpMLineIndex": event.candidate.sdpMLineIndex
                    },
                    "target": from_id
                })
                await self.send({
                    "type": "encrypted",
                    "data": encrypted,
                    "target": from_id
                })

        # Устанавливаем удалённое описание
        await self.pc.setRemoteDescription(
            RTCSessionDescription(
                sdp=msg["offer"]["sdp"],
                type=msg["offer"]["type"]
            )
        )

        # Создаём answer
        answer = await self.pc.createAnswer()
        await self.pc.setLocalDescription(answer)

        # Отправляем answer
        encrypted_answer = encrypt_data({
            "type": "answer",
            "answer": {
                "type": answer.type,
                "sdp": answer.sdp
            },
            "target": from_id
        })

        await self.send({
            "type": "encrypted",
            "data": encrypted_answer,
            "target": from_id
        })

        await self.send({
            "type": "setInCall",
            "inCall": True,
            "target": from_id
        })

        print("✅ Звонок принят")

    async def hangup(self):
        """Завершение звонка"""
        if self.pc:
            await self.pc.close()
            self.pc = None

        if self.remote_id:
            await self.send({
                "type": "hangup",
                "target": self.remote_id
            })

        await self.send({
            "type": "setInCall",
            "inCall": False
        })

        self.remote_id = None
        cv2.destroyAllWindows()
        print("📴 Звонок завершён")


    async def interactive(self):
        """Интерактивный режим"""
        await asyncio.sleep(1)  # Ждём получения списка пользователей

        print("\n📋 Команды:")
        print("  list - показать пользователей")
        print("  call <id> - позвонить пользователю")
        print("  hangup - завершить звонок")
        print("  quit - выход")

        while True:
            try:
                cmd = await asyncio.get_event_loop().run_in_executor(None, input, "\n> ")

                if cmd == "list":
                    if not self.users:
                        print("👥 Пользователей нет")
                    else:
                        for uid, user in self.users.items():
                            if uid != self.my_id:
                                status = "🔴" if user.get("inCall") else "🟢"
                                print(f"  {status} {user['name']} - {uid}")

                elif cmd.startswith("call "):
                    target_id = cmd.split()[1]
                    await self.call(target_id)

                elif cmd == "hangup":
                    await self.hangup()

                elif cmd == "quit":
                    await self.hangup()
                    await self.ws.close()
                    break

            except KeyboardInterrupt:
                break

        print("👋 Выход")
