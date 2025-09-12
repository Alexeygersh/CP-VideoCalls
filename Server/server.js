const WebSocket = require("ws");

const wss = new WebSocket.Server({ port: 8080 });
let clients = {};

function makeId() {
    return Math.random().toString(36).substring(2, 10);
}

wss.on("connection", ws => {
    const id = makeId();
    clients[id] = ws;
    console.log(`Client connected: ${id}`);

  // отправляем клиенту его ID
    ws.send(JSON.stringify({ type: "id", id }));

    ws.on("message", msg => {
    let data;
    try {
        data = JSON.parse(msg);
    } catch (e) {
        console.error("Invalid JSON:", msg);
        return;
    }

    if (data.target && clients[data.target]) {
      // пересылаем строго указанному получателю
        clients[data.target].send(JSON.stringify({ ...data, from: id }));
    } else {
      // если target не указан → рассылаем всем кроме себя
        for (const [cid, client] of Object.entries(clients)) {
        if (cid !== id && client.readyState === WebSocket.OPEN) {
            client.send(JSON.stringify({ ...data, from: id }));
        }
        }
    }
    });

    ws.on("close", () => {
    console.log(`Client disconnected: ${id}`);
    delete clients[id];
    });
});

console.log("✅ Signaling server running on ws://localhost:8080");
