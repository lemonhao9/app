import { Server } from 'socket.io';

let io;

export function initSocket(httpServer) {
    io = new Server(httpServer, {
        cors: {
            origin: process.env.FRONTEND_URL || 'http://localhost:5173',
            methods: ['GET', 'POST'],
        },
        maxHttpBufferSize: 16 * 1024,
    });
    return io;
}

export function getIO() {
    return io;
}

export function disconnectUser(userId) {
    io?.in(`user:${userId}`).disconnectSockets(true);
}

export function removeUserFromRoom(userId, room) {
    io?.in(`user:${userId}`).socketsLeave(room);
}