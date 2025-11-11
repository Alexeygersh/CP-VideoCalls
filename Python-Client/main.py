from webrtc import WebRTCClient
import asyncio

# Запуск
async def main():
    # Параметры подключения
    server = "wss://localhost:4443"  # Наш сервер либо удаленный сервер "wss://185.68.244.59:4443"
    nickname = "PythonTestClient"
    # Задаем клиента, подключаемся
    client = WebRTCClient(server, nickname)
    await client.connect()
    await client.interactive()

if __name__ == "__main__":
    asyncio.run(main())