const WebSocket = require("ws");
const sqlite3 = require("sqlite3").verbose();

const db = new sqlite3.Database("./users.db");
db.run("CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, name TEXT)");

const wss = new WebSocket.Server({ port: 8080 });
let clients = {};      // { id: ws }
let names = {};        // { id: nickname }
let lastActivity = {}; // { id: timestamp }

function makeId() {
  return Math.random().toString(36).substring(2, 10);
}

wss.on("connection", ws => {
  if (Object.keys(clients).length >= 10) {
    ws.send(JSON.stringify({
      type: "error",
      message: "Сервер переполнен. Подключено > 10 чел."
    }));
    ws.close();
    return;
  }

  const id = makeId();
  clients[id] = ws;
  lastActivity[id] = Date.now(); // фиксируем подключение
  console.log(`Client connected: ${id}`);

  // отправляем клиенту его id
  ws.send(JSON.stringify({ type: "id", id }));

  ws.on("message", (msg) => {
    lastActivity[id] = Date.now(); // обновляем активность

    let data;
    try {
      data = JSON.parse(msg);
    } catch (e) {
      console.error("Invalid JSON:", msg);
      return;
    }

    // Регистрация ника
    if (data.type === "setName") {
      const requestedName = (data.name || "").trim();
      if (!requestedName) {
        ws.send(JSON.stringify({ type: "error", message: "Ник пустой" }));
        return;
      }

      // проверка в памяти
      const takenInMemory = Object.values(names).includes(requestedName);
      if (takenInMemory) {
        ws.send(JSON.stringify({ type: "error", message: "Ник уже занят!" }));
        return;
      }

      // сохраняем
      names[id] = requestedName;
      db.run("INSERT OR REPLACE INTO users (id, name) VALUES (?, ?)", [id, requestedName], (err) => {
        if (err) {
          console.error("DB insert error:", err);
          ws.send(JSON.stringify({ type: "error", message: "Ошибка базы данных" }));
          return;
        }

        // подтверждаем только этому клиенту
        ws.send(JSON.stringify({ type: "registered", id, name: requestedName }));

        // обновляем список для всех
        broadcastUsers();
      });
      return;
    }


  // --- Роутинг сообщений с подтверждением звонка ---
  if (data.target && clients[data.target]) {
    if (data.type === "offer") {
      // пересылаем оффер с запросом на подтверждение
      clients[data.target].send(JSON.stringify({
        type: "incomingCall",
        from: id,
        name: names[id] || "Безымянный",
        offer: data.offer
      }));
      return;
    }
    // обычные сообщения (answer, candidate и т.п.)
    clients[data.target].send(JSON.stringify({ ...data, from: id }));
    return;
  }


    // широковещательно, если target не указан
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
      db.run("DELETE FROM users WHERE id=?", [id], (err) => {
        if (err) console.error("DB delete error:", err);
        broadcastUsers();
      });
    } else {
      broadcastUsers();
    }
  });
});

// Проверка активности каждые 10 минут
setInterval(() => {
  const now = Date.now();
  const timeout = 6 * 60 * 60 * 1000; // 6 часов

  for (const [id, last] of Object.entries(lastActivity)) {
    if (now - last > timeout) {
      console.log(`⏳ Client ${id} disconnected due to inactivity`);

      if (clients[id]) {
        clients[id].close();
        delete clients[id];
      }
      if (names[id]) {
        delete names[id];
        db.run("DELETE FROM users WHERE id=?", [id], (err) => {
          if (err) console.error("DB delete error:", err);
        });
      }
      delete lastActivity[id];
      broadcastUsers();
    }
  }
}, 10 * 60 * 1000); // проверка каждые 10 минут

function broadcastUsers() {
  const arr = Object.entries(names).map(([id, name]) => ({ id, name }));
  const msg = JSON.stringify({ type: "users", users: arr });
  for (const client of Object.values(clients)) {
    if (client.readyState === WebSocket.OPEN) client.send(msg);
  }
}

console.log("✅ Signaling server running on ws://localhost:8080");
