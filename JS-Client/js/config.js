export const CONFIG = {
    // Автоопределение: HTTPS → WSS, HTTP → WS
    wsUrl: `${
        location.protocol === 'https:' ? 'wss' : 'ws'
    }://${location.hostname}:4443`
};