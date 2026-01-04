// 日志工具
export class Logger {
  private requestId: string;

  constructor(requestId?: string) {
    this.requestId = requestId || this.generateRequestId();
  }

  private generateRequestId(): string {
    return `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  info(message: string, data?: any) {
    console.log(JSON.stringify({
      level: 'INFO',
      requestId: this.requestId,
      timestamp: new Date().toISOString(),
      message,
      data,
    }));
  }

  error(message: string, error?: any) {
    console.error(JSON.stringify({
      level: 'ERROR',
      requestId: this.requestId,
      timestamp: new Date().toISOString(),
      message,
      error: error?.message || error,
      stack: error?.stack,
    }));
  }

  debug(message: string, data?: any) {
    console.log(JSON.stringify({
      level: 'DEBUG',
      requestId: this.requestId,
      timestamp: new Date().toISOString(),
      message,
      data,
    }));
  }
}

// 性能监控
export class PerformanceMonitor {
  private startTime: number;
  private metrics: Map<string, number>;

  constructor() {
    this.startTime = Date.now();
    this.metrics = new Map();
  }

  mark(label: string) {
    this.metrics.set(label, Date.now() - this.startTime);
  }

  getMetrics(): Record<string, number> {
    const result: Record<string, number> = {};
    this.metrics.forEach((value, key) => {
      result[key] = value;
    });
    return result;
  }

  getTotalTime(): number {
    return Date.now() - this.startTime;
  }
}
