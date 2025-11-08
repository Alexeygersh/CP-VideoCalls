const https = require('https');
const fs = require('fs');
const WebSocket = require('ws');
const sqlite3 = require('sqlite3').verbose();

// === SSL ===
const server = https.createServer({
  cert: fs.readFileSync('cert.pem'),
  key: fs.readFileSync('key.pem')
});

// === WebSocket Server ===
const wss = new WebSocket.Server({ server });

const db = new sqlite3.Database("./users.db");
db.run("CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, name TEXT)");

let clients = {};
let names = {};
let lastActivity = {};

function makeId() {
  return Math.random().toString(36).substring(2, 10);
}

wss.on("connection", ws => {
  if (Object.keys(clients).length >= 10) {
    ws.send(JSON.stringify({ type: "error", message: "Сервер переполнен" }));
    ws.close();
    return;
  }

  const id = makeId();
  clients[id] = ws;
  lastActivity[id] = Date.now();
  console.log(`Client connected: ${id}`);

  ws.send(JSON.stringify({ type: "id", id }));

  ws.on("message", (msg) => {
    lastActivity[id] = Date.now();
    let data;
    try { data = JSON.parse(msg); } catch (e) { return; }

    if (data.type === "setName") {
      const name = (data.name || "").trim();
      if (!name) return ws.send(JSON.stringify({ type: "error", message: "Ник пустой" }));
      if (Object.values(names).includes(name)) return ws.send(JSON.stringify({ type: "error", message: "Ник занят" }));

      names[id] = name;
      db.run("INSERT OR REPLACE INTO users (id, name) VALUES (?, ?)", [id, name], () => {
        ws.send(JSON.stringify({ type: "registered", id, name }));
        broadcastUsers();
      });
      return;
    }

    // Роутинг
    if (data.target && clients[data.target]) {
      const targetWs = clients[data.target];

      if (data.type === "offer") {
        targetWs.send(JSON.stringify({ type: "incomingCall", from: id, name: names[id] || "Аноним", offer: data.offer }));
        return;
      }

      if (data.type === "encrypted") {
        targetWs.send(JSON.stringify({ type: "encrypted", data: data.data, from: id }));
        return;
      }

      if (data.type === "hangup") {
        targetWs.send(JSON.stringify({ type: "hangup", from: id }));
        return;
      }

      targetWs.send(JSON.stringify({ ...data, from: id }));
      return;
    }

    // Broadcast
    for (const [cid, client] of Object.entries(clients)) {
      if (cid !== id && client.readyState === WebSocket.OPEN) {
        client.send(JSON.stringify({ ...data, from: id }));
      }
    }
  });

  ws.on("close", () => {
    console.log(`Client disconnected: ${id}`);
    delete clients[id];
    delete lastActivity[id];
    if (names[id]) {
      delete names[id];
      db.run("DELETE FROM users WHERE id=?", [id]);
    }
    broadcastUsers();
  });
});

// Проверка неактивности
setInterval(() => {
  const now = Date.now();
  const timeout = 6 * 60 * 60 * 1000;
  for (const [id, last] of Object.entries(lastActivity)) {
    if (now - last > timeout) {
      if (clients[id]) clients[id].close();
      delete clients[id];
      delete lastActivity[id];
      if (names[id]) {
        delete names[id];
        db.run("DELETE FROM users WHERE id=?", [id]);
      }
      broadcastUsers();
    }
  }
}, 10 * 60 * 1000);

function broadcastUsers() {
  const users = Object.entries(names).map(([id, name]) => ({ id, name }));
  const msg = JSON.stringify({ type: "users", users });
  for (const client of Object.values(clients)) {
    if (client.readyState === WebSocket.OPEN) client.send(msg);
  }
}

// === Запуск HTTPS сервера ===
const PORT = 8443;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`HTTPS + WSS сервер запущен: https://localhost:${PORT}`);
  console.log(`Подключись с телефона по IP: https://ВАШ_IP:${PORT}`);
});




const path = require('path');
const express = require('express');

const app = express();

// Путь к клиенту
const clientPath = path.join(__dirname, '..', 'JS-Client');

// Проверка
if (!fs.existsSync(clientPath)) {
    console.error(`Папка не найдена: ${clientPath}`);
    process.exit(1);
}
if (!fs.existsSync(path.join(clientPath, 'index.html'))) {
    console.error(`index.html не найден: ${path.join(clientPath, 'index.html')}`);
    process.exit(1);
}

// Отдаём статику
app.use(express.static(clientPath));

// Привязываем Express к HTTPS-серверу
server.on('request', app);