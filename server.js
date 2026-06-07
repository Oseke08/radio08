// ============================================================
//  RT-710MBN Trainer — сервер
//  Express раздаёт сайт + Socket.IO сводит участников по частотам
// ============================================================

const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

// Раздаём статику из public/
app.use(express.static(path.join(__dirname, 'public')));

// Порт: на Render берётся из окружения, локально — 3000
const PORT = process.env.PORT || 3000;

// ----- Логика «радиосетей» -----
// Комната = `${частота}_${режим}` (например "146000000_CLR").
// Слышат друг друга только те, кто в одной комнате.
// Храним, кто в какой комнате, чтобы новичку отдать список соседей.
const rooms = {}; // { roomId: Set(socketId) }

io.on('connection', (socket) => {
  let currentRoom = null;

  // Курсант входит в радиосеть (выбрал частоту+режим)
  socket.on('join', (roomId) => {
    // выйти из старой
    leave();
    currentRoom = roomId;
    if (!rooms[roomId]) rooms[roomId] = new Set();

    // отдать новичку список тех, кто уже там (он инициирует звонки)
    const peers = Array.from(rooms[roomId]);
    socket.emit('peers', peers);

    rooms[roomId].add(socket.id);
    socket.join(roomId);
  });

  // Пересылка WebRTC-сигналов конкретному участнику
  socket.on('signal', ({ to, data }) => {
    io.to(to).emit('signal', { from: socket.id, data });
  });

  function leave() {
    if (currentRoom && rooms[currentRoom]) {
      rooms[currentRoom].delete(socket.id);
      socket.to(currentRoom).emit('peer-left', socket.id);
      if (rooms[currentRoom].size === 0) delete rooms[currentRoom];
    }
    if (currentRoom) socket.leave(currentRoom);
    currentRoom = null;
  }

  socket.on('leave', leave);
  socket.on('disconnect', leave);
});

server.listen(PORT, () => {
  console.log('RT-710MBN Trainer запущен на порту ' + PORT);
});
