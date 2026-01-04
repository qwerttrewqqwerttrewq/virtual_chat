// 角色配置接口
export interface Character {
  id: string;
  name: string;
  avatar: string;
  description: string;
  systemPrompt: string;
}

// 消息接口
export interface Message {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

// 会话接口
export interface Session {
  id: string;
  characterId: string;
  messages: Message[];
  createdAt: number;
  updatedAt: number;
}

// 通义千问 API 请求接口
export interface QwenRequest {
  model: string;
  messages: Message[];
  temperature?: number;
  max_tokens?: number;
  stream?: boolean;
}

// 环境变量接口
export interface Env {
  QWEN_API_KEY: string;
  SESSIONS?: KVNamespace;
  DB?: D1Database;
}

// 配置常量
export const CONFIG = {
  MAX_CONTEXT_TURNS: 10, // 最大上下文轮数
  MAX_TOKENS: 2000,
  TEMPERATURE: 0.8,
  QWEN_API_URL: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions',
  QWEN_MODEL: 'qwen3-max',
  REQUEST_TIMEOUT: 30000, // 30 秒
  MAX_RETRIES: 3,
};
