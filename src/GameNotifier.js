class GameNotifier {
  handlers = [];
  socket = null;
  reconnectInfo = null;
  reconnectTimer = null;
  reconnectDelay = 1000;
  maxReconnectDelay = 15000;
  stopped = false;
  reconnectOnOpen = false;

  constructor() {
    this.connect();
    window.addEventListener('online', this.handleNetworkOnline);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
  }

  connect = () => {
    if (this.stopped || (this.socket && (this.socket.readyState === WebSocket.OPEN || this.socket.readyState === WebSocket.CONNECTING))) return;

    const protocol = window.location.protocol === 'http:' ? 'ws' : 'wss';
    const socket = new WebSocket(`${protocol}://${window.location.host}/ws`);
    this.socket = socket;

    socket.onopen = () => {
      if (this.socket !== socket) return;
      console.log('WebSocket connected');
      this.reconnectDelay = 1000;
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
      if (this.reconnectOnOpen && this.reconnectInfo) {
        socket.send(JSON.stringify({ type: 'rejoinLobby', ...this.reconnectInfo }));
      }
      this.reconnectOnOpen = false;
    };

    socket.onmessage = async (msg) => {
      try {
        const text = typeof msg.data === 'string' ? msg.data : await msg.data.text();
        const event = JSON.parse(text);
        this.handlers.forEach((handler) => handler(event));
      } catch (err) {
        console.error('WS parse error:', err);
      }
    };

    socket.onclose = () => {
      if (this.socket !== socket) return;
      console.log('WebSocket disconnected');
      this.scheduleReconnect();
    };

    socket.onerror = () => socket.close();
  };

  scheduleReconnect = () => {
    if (this.stopped || this.reconnectTimer) return;
    this.reconnectOnOpen = true;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, this.reconnectDelay);
    this.reconnectDelay = Math.min(this.reconnectDelay * 2, this.maxReconnectDelay);
  };

  handleNetworkOnline = () => {
    if (this.socket?.readyState === WebSocket.OPEN || this.socket?.readyState === WebSocket.CONNECTING) return;
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    this.reconnectOnOpen = true;
    this.connect();
  };

  handleVisibilityChange = () => {
    if (document.visibilityState === 'visible') this.handleNetworkOnline();
  };

  setReconnectInfo(roomCode, sessionId) {
    if (!roomCode || !sessionId) return;
    this.reconnectInfo = { roomCode, sessionId };
  }

  clearReconnectInfo() {
    this.reconnectInfo = null;
    this.reconnectOnOpen = false;
  }

  broadcastEvent(eventOrType, payload = {}) {
    const message = typeof eventOrType === 'string'
      ? { type: eventOrType, ...payload }
      : { ...eventOrType, ...payload };

    if (message.type === 'rejoinLobby' && message.roomCode && message.sessionId) {
      this.setReconnectInfo(message.roomCode, message.sessionId);
    } else if (message.type === 'leaveRoom') {
      this.clearReconnectInfo();
    }

    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(message));
    } else if (this.socket && this.socket.readyState !== WebSocket.CLOSING && this.socket.readyState !== WebSocket.CLOSED) {
      this.socket.addEventListener('open', () => this.socket?.send(JSON.stringify(message)), { once: true });
    }
  }

  addHandler(handler) {
    this.handlers.push(handler);
  }

  removeHandler(handler) {
    this.handlers = this.handlers.filter((h) => h !== handler);
  }
}

const notifier = new GameNotifier();
export { notifier };
