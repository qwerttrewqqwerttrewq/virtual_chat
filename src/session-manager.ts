import { Session, Message } from './types';

// 会话管理类
export class SessionManager {
  private sessions: Map<string, Session>;

  constructor() {
    this.sessions = new Map();
  }

  // 生成会话 ID
  private generateSessionId(): string {
    return `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  // 创建新会话
  createSession(characterId: string): Session {
    const session: Session = {
      id: this.generateSessionId(),
      characterId,
      messages: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    this.sessions.set(session.id, session);
    return session;
  }

  // 获取会话
  getSession(sessionId: string): Session | undefined {
    return this.sessions.get(sessionId);
  }

  // 添加消息到会话
  addMessage(sessionId: string, message: Message): boolean {
    const session = this.sessions.get(sessionId);
    if (!session) return false;

    session.messages.push(message);
    session.updatedAt = Date.now();
    return true;
  }

  // 获取会话的最近 N 轮对话
  getRecentMessages(sessionId: string, maxTurns: number): Message[] {
    const session = this.sessions.get(sessionId);
    if (!session) return [];

    // 每轮包含用户消息和助手回复，所以是 maxTurns * 2 条消息
    const maxMessages = maxTurns * 2;
    const messages = session.messages;
    
    if (messages.length <= maxMessages) {
      return messages;
    }

    return messages.slice(-maxMessages);
  }

  // 清空会话
  clearSession(sessionId: string): boolean {
    const session = this.sessions.get(sessionId);
    if (!session) return false;

    session.messages = [];
    session.updatedAt = Date.now();
    return true;
  }

  // 获取所有会话（用于历史记录）
  getAllSessions(): Session[] {
    return Array.from(this.sessions.values())
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  // 删除会话
  deleteSession(sessionId: string): boolean {
    return this.sessions.delete(sessionId);
  }

  // 获取会话摘要信息
  getSessionSummary(sessionId: string): { 
    messageCount: number; 
    lastMessage?: string;
    characterId: string;
  } | undefined {
    const session = this.sessions.get(sessionId);
    if (!session) return undefined;

    const lastMsg = session.messages[session.messages.length - 1];
    return {
      messageCount: session.messages.length,
      lastMessage: lastMsg?.content.slice(0, 50),
      characterId: session.characterId,
    };
  }
}
