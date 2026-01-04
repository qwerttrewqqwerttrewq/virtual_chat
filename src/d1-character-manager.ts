import { Character } from './types';

export class D1CharacterManager {
  private db: D1Database;

  constructor(db: D1Database) {
    this.db = db;
  }

  /**
   * 获取所有角色
   */
  async getAllCharacters(): Promise<Character[]> {
    const { results } = await this.db
      .prepare('SELECT * FROM characters ORDER BY created_at ASC')
      .all<any>();

    return results.map(row => ({
      id: row.id,
      name: row.name,
      description: row.description,
      avatar: row.avatar,
      systemPrompt: row.system_prompt,
    }));
  }

  /**
   * 根据ID获取角色
   */
  async getCharacter(id: string): Promise<Character | null> {
    const row = await this.db
      .prepare('SELECT * FROM characters WHERE id = ?')
      .bind(id)
      .first<any>();

    if (!row) return null;

    return {
      id: row.id,
      name: row.name,
      description: row.description,
      avatar: row.avatar,
      systemPrompt: row.system_prompt,
    };
  }

  /**
   * 创建新角色
   */
  async createCharacter(character: Omit<Character, 'id'> & { id?: string }): Promise<Character> {
    const id = character.id || `char_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const now = Math.floor(Date.now() / 1000);

    await this.db
      .prepare(`
        INSERT INTO characters (id, name, description, avatar, system_prompt, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `)
      .bind(
        id,
        character.name,
        character.description,
        character.avatar,
        character.systemPrompt,
        now,
        now
      )
      .run();

    return {
      id,
      name: character.name,
      description: character.description,
      avatar: character.avatar,
      systemPrompt: character.systemPrompt,
    };
  }

  /**
   * 更新角色
   */
  async updateCharacter(id: string, updates: Partial<Omit<Character, 'id'>>): Promise<boolean> {
    const now = Math.floor(Date.now() / 1000);
    const fields: string[] = [];
    const values: any[] = [];

    if (updates.name !== undefined) {
      fields.push('name = ?');
      values.push(updates.name);
    }
    if (updates.description !== undefined) {
      fields.push('description = ?');
      values.push(updates.description);
    }
    if (updates.avatar !== undefined) {
      fields.push('avatar = ?');
      values.push(updates.avatar);
    }
    if (updates.systemPrompt !== undefined) {
      fields.push('system_prompt = ?');
      values.push(updates.systemPrompt);
    }

    if (fields.length === 0) return false;

    fields.push('updated_at = ?');
    values.push(now);
    values.push(id);

    const result = await this.db
      .prepare(`UPDATE characters SET ${fields.join(', ')} WHERE id = ?`)
      .bind(...values)
      .run();

    return result.success;
  }

  /**
   * 删除角色
   */
  async deleteCharacter(id: string): Promise<boolean> {
    // 先检查是否有关联的会话
    const sessionCount = await this.db
      .prepare('SELECT COUNT(*) as count FROM sessions WHERE character_id = ?')
      .bind(id)
      .first<{ count: number }>();

    if (sessionCount && sessionCount.count > 0) {
      throw new Error('Cannot delete character with existing sessions');
    }

    const result = await this.db
      .prepare('DELETE FROM characters WHERE id = ?')
      .bind(id)
      .run();

    return result.success;
  }

  /**
   * 检查角色是否存在
   */
  async characterExists(id: string): Promise<boolean> {
    const row = await this.db
      .prepare('SELECT 1 FROM characters WHERE id = ?')
      .bind(id)
      .first();

    return !!row;
  }
}
