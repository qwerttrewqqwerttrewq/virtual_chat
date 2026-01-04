import { Session, Message, Env } from './types';

// D1 数据库持久化的会话管理类
export class D1SessionManager {
  private db: D1Database;
  private cache: Map<string, Session>; // 内存缓存

  constructor(db: D1Database) {
    this.db = db;
    this.cache = new Map();
  }

  // 生成会话 ID
  private generateSessionId(): string {
    return `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  // 创建新会话
  async createSession(characterId: string): Promise<Session> {
    const session: Session = {
      id: this.generateSessionId(),
      characterId,
      messages: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    // 保存到数据库
    await this.db
      .prepare('INSERT INTO sessions (id, character_id, created_at, updated_at) VALUES (?, ?, ?, ?)')
      .bind(session.id, session.characterId, session.createdAt, session.updatedAt)
      .run();

    // 缓存
    this.cache.set(session.id, session);
    
    return session;
  }

  // 获取会话
  async getSession(sessionId: string): Promise<Session | null> {
    // 先检查缓存
    if (this.cache.has(sessionId)) {
      return this.cache.get(sessionId)!;
    }

    // 从数据库加载
    const sessionRow = await this.db
      .prepare('SELECT * FROM sessions WHERE id = ?')
      .bind(sessionId)
      .first();

    if (!sessionRow) return null;

    // 加载消息
    const messagesResult = await this.db
      .prepare('SELECT role, content FROM messages WHERE session_id = ? ORDER BY created_at ASC')
      .bind(sessionId)
      .all();

    const session: Session = {
      id: sessionRow.id as string,
      characterId: sessionRow.character_id as string,
      messages: (messagesResult.results || []).map(m => ({
        role: m.role as 'user' | 'assistant' | 'system',
        content: m.content as string,
      })),
      createdAt: sessionRow.created_at as number,
      updatedAt: sessionRow.updated_at as number,
    };

    // 缓存
    this.cache.set(sessionId, session);
    
    return session;
  }

  // 添加消息到会话
  async addMessage(sessionId: string, message: Message): Promise<boolean> {
    const session = await this.getSession(sessionId);
    if (!session) return false;

    // 更新内存中的会话
    session.messages.push(message);
    session.updatedAt = Date.now();

    // 保存消息到数据库
    await this.db
      .prepare('INSERT INTO messages (session_id, role, content, created_at) VALUES (?, ?, ?, ?)')
      .bind(sessionId, message.role, message.content, Date.now())
      .run();

    // 更新会话时间戳
    await this.db
      .prepare('UPDATE sessions SET updated_at = ? WHERE id = ?')
      .bind(session.updatedAt, sessionId)
      .run();

    return true;
  }

  // 获取会话的最近 N 轮对话
  async getRecentMessages(sessionId: string, maxTurns: number): Promise<Message[]> {
    const session = await this.getSession(sessionId);
    if (!session) return [];

    const maxMessages = maxTurns * 2;
    const messages = session.messages;
    
    if (messages.length <= maxMessages) {
      return messages;
    }

    return messages.slice(-maxMessages);
  }

  // 清空会话
  async clearSession(sessionId: string): Promise<boolean> {
    const session = await this.getSession(sessionId);
    if (!session) return false;

    // 删除所有消息
    await this.db
      .prepare('DELETE FROM messages WHERE session_id = ?')
      .bind(sessionId)
      .run();

    // 更新会话
    session.messages = [];
    session.updatedAt = Date.now();

    await this.db
      .prepare('UPDATE sessions SET updated_at = ? WHERE id = ?')
      .bind(session.updatedAt, sessionId)
      .run();

    return true;
  }

  // 获取所有会话（用于历史记录）
  async getAllSessions(limit = 50): Promise<Session[]> {
    const sessionsResult = await this.db
      .prepare('SELECT * FROM sessions ORDER BY updated_at DESC LIMIT ?')
      .bind(limit)
      .all();

    if (!sessionsResult.results) return [];

    // 为每个会话加载最后一条消息
    const sessions: Session[] = [];
    
    for (const row of sessionsResult.results) {
      const lastMessage = await this.db
        .prepare('SELECT role, content FROM messages WHERE session_id = ? ORDER BY created_at DESC LIMIT 1')
        .bind(row.id)
        .first();

      const messageCount = await this.db
        .prepare('SELECT COUNT(*) as count FROM messages WHERE session_id = ?')
        .bind(row.id)
        .first();

      sessions.push({
        id: row.id as string,
        characterId: row.character_id as string,
        messages: lastMessage ? [{
          role: lastMessage.role as 'user' | 'assistant' | 'system',
          content: lastMessage.content as string,
        }] : [],
        createdAt: row.created_at as number,
        updatedAt: row.updated_at as number,
      });
    }

    return sessions;
  }

  // 删除会话
  async deleteSession(sessionId: string): Promise<boolean> {
    await this.db
      .prepare('DELETE FROM sessions WHERE id = ?')
      .bind(sessionId)
      .run();

    await this.db
      .prepare('DELETE FROM messages WHERE session_id = ?')
      .bind(sessionId)
      .run();

    this.cache.delete(sessionId);
    return true;
  }

  // 获取会话统计信息
  async getSessionStats(sessionId: string): Promise<{
    messageCount: number;
    lastMessage?: string;
    characterId: string;
  } | null> {
    const session = await this.getSession(sessionId);
    if (!session) return null;

    return {
      messageCount: session.messages.length,
      lastMessage: session.messages[session.messages.length - 1]?.content.slice(0, 50),
      characterId: session.characterId,
    };
  }
}
