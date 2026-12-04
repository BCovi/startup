class GameNotifier {
  handlers = [];

  constructor() {
    const protocol = window.location.protocol === 'http:' ? 'ws' : 'wss';
    this.socket = new WebSocket(`${protocol}://${window.location.host}/ws`);

    this.socket.onopen = () => {
      console.log('WebSocket connected');
    };

    this.socket.onmessage = async (msg) => {
      try {
        const text = typeof msg.data === 'string' ? msg.data : await msg.data.text();
        const event = JSON.parse(text);
        this.handlers.forEach((handler) => handler(event));
      } catch (err) {
        console.error('WS parse error:', err);
      }
    };

    this.socket.onclose = () => {
      console.log('WebSocket disconnected');
    };
  }

  broadcastEvent(eventOrType, payload = {}) {
    const message =
      typeof eventOrType === 'string'
        ? { type: eventOrType, ...payload }
        : { ...eventOrType, ...payload };

    if (this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(message));
    } else {
      this.socket.addEventListener(
        'open',
        () => this.socket.send(JSON.stringify(message)),
        { once: true }
      );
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