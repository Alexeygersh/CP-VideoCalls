const https = require('https');
const fs = require('fs');
const WebSocket = require('ws');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const { execSync } = require('child_process');
const express = require('express');
const app = express();

// Папки
const certPath = path.join(__dirname, 'cert.pem');
const keyPath = path.join(__dirname, 'key.pem');
const clientPath = path.join(__dirname, '..', 'JS-Client');

// Функция: получить локальный IP
function getLocalIP() {
    const os = require('os');
    const interfaces = os.networkInterfaces();
    for (const name of Object.keys(interfaces)) {
        for (const iface of interfaces[name]) {
            if (iface.family === 'IPv4' && !iface.internal) {
                return iface.address;
            }
        }
    }
    return '127.0.0.1';
}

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
let callPairs = {}; // отслеживание пар в звонке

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
      if (Object.values(names).some(u => u.name === name)) {
        return ws.send(JSON.stringify({ type: "error", message: "Ник занят" }));
      }

      names[id] = { name, inCall: false };

      db.run("INSERT OR REPLACE INTO users (id, name) VALUES (?, ?)", [id, name], () => {
        ws.send(JSON.stringify({ type: "registered", id, name }));
        broadcastUsers();
      });
      return;
    }

    if (data.type === "setInCall") {
      if (names[id]) {
        names[id].inCall = !!data.inCall;
        
        // управление парами звонков
        if (data.inCall && data.target) {
          callPairs[id] = data.target;
          callPairs[data.target] = id;
          console.log(`Call pair created: ${id} <-> ${data.target}`);
        } else if (!data.inCall) {
          const partnerId = callPairs[id];
          delete callPairs[id];
          if (partnerId) {
            delete callPairs[partnerId];
            console.log(`Call pair removed: ${id} <-> ${partnerId}`);
          }
        }
        
        broadcastUsers();
      }
      return;
    }

    // обработка disconnect
    if (data.type === "disconnect") {
      handleDisconnect(id);
      return;
    }

    // Роутинг
    if (data.target && clients[data.target]) {
      const targetWs = clients[data.target];

      // при отправке offer сохраняем пару
      if (data.type === "encrypted") {
        // Пробуем декодировать чтобы понять тип
        try {
          const decoded = JSON.parse(Buffer.from(data.data, 'base64').toString());
          if (decoded.type === "offer") {
            callPairs[id] = data.target;
            callPairs[data.target] = id;
            console.log(`Offer sent: ${id} -> ${data.target}`);
          }
        } catch (e) {
          // Игнорируем ошибку декодирования
        }
        
        targetWs.send(JSON.stringify({ type: "encrypted", data: data.data, from: id }));
        return;
      }

      if (data.type === "hangup") {
        console.log(`Hangup: ${id} -> ${data.target}`);
        targetWs.send(JSON.stringify({ type: "hangup", from: id }));
        
        // Очищаем пару звонка
        delete callPairs[id];
        delete callPairs[data.target];
        
        // Обновляем статусы
        if (names[id]) names[id].inCall = false;
        if (names[data.target]) names[data.target].inCall = false;
        broadcastUsers();
        return;
      }

      if (data.type === "reject") {
        console.log(`Reject: ${id} -> ${data.target}`);
        targetWs.send(JSON.stringify({ type: "reject", from: id }));
        
        // Очищаем пару звонка
        delete callPairs[id];
        delete callPairs[data.target];
        
        // Обновляем статусы
        if (names[id]) names[id].inCall = false;
        if (names[data.target]) names[data.target].inCall = false;
        broadcastUsers();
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
    handleDisconnect(id);
  });

  // обработка ошибок
  ws.on("error", (error) => {
    console.error(`WebSocket error for ${id}:`, error.message);
    handleDisconnect(id);
  });
});

// функция обработки отключения
function handleDisconnect(id) {
  // Если пользователь был в звонке, уведомляем собеседника
  const partnerId = callPairs[id];
  if (partnerId && clients[partnerId]) {
    console.log(`Notifying partner ${partnerId} about disconnect of ${id}`);
    clients[partnerId].send(JSON.stringify({ type: "hangup", from: id }));
    
    // Обновляем статус партнёра
    if (names[partnerId]) {
      names[partnerId].inCall = false;
    }
    
    delete callPairs[partnerId];
  }
  
  delete callPairs[id];
  delete clients[id];
  delete lastActivity[id];
  
  if (names[id]) {
    delete names[id];
    db.run("DELETE FROM users WHERE id=?", [id]);
  }
  
  broadcastUsers();
}

// Проверка неактивности
setInterval(() => {
  const now = Date.now();
  const timeout = 6 * 60 * 60 * 1000;
  for (const [id, last] of Object.entries(lastActivity)) {
    if (now - last > timeout) {
      console.log(`Timeout disconnect: ${id}`);
      if (clients[id]) {
        clients[id].close();
      } else {
        handleDisconnect(id);
      }
    }
  }
}, 10 * 60 * 1000);

function broadcastUsers() {
    const users = Object.entries(names).map(([id, info]) => ({
        id,
        name: info.name,
        inCall: info.inCall
    }));
    const msg = JSON.stringify({ type: "users", users });
    for (const client of Object.values(clients)) {
        if (client.readyState === WebSocket.OPEN) {
            client.send(msg);
        }
    }
}

// === Запуск HTTPS сервера ===
const PORT = 8443;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`HTTPS + WSS сервер запущен: https://localhost:${PORT}`);
  console.log(`Подключись с телефона по IP: https://${getLocalIP()}:${PORT}`);
});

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