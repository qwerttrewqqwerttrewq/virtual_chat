import { Message, QwenRequest, Env, CONFIG } from './types';

// 通义千问 API 客户端
export class QwenClient {
  private apiKey: string;
  private apiUrl: string;
  private model: string;

  constructor(apiKey: string) {
    this.apiKey = apiKey;
    this.apiUrl = CONFIG.QWEN_API_URL;
    this.model = CONFIG.QWEN_MODEL;
  }

  // 普通请求（非流式）
  async chat(messages: Message[], options?: {
    temperature?: number;
    maxTokens?: number;
  }): Promise<string> {
    // 测试模式：如果 API Key 以 'test-' 开头，返回模拟响应
    if (this.apiKey.startsWith('test-')) {
      await new Promise(resolve => setTimeout(resolve, 500)); // 模拟延迟
      const userMessage = messages[messages.length - 1]?.content || '';
      return `你好！我是小米助手。你刚才说：「${userMessage}」。这是一个测试响应。请设置真实的通义千问 API Key 以获得真实的 AI 回复。`;
    }

    const request: QwenRequest = {
      model: this.model,
      messages,
      temperature: options?.temperature ?? CONFIG.TEMPERATURE,
      max_tokens: options?.maxTokens ?? CONFIG.MAX_TOKENS,
      stream: false,
    };

    const response = await this.makeRequest(request);
    const data = await response.json() as any;

    // OpenAI 兼容格式
    if (data.choices?.[0]?.message?.content) {
      return data.choices[0].message.content;
    }

    throw new Error(`Invalid response from Qwen API: ${JSON.stringify(data)}`);
  }

  // 流式请求
  async *chatStream(messages: Message[], options?: {
    temperature?: number;
    maxTokens?: number;
  }): AsyncGenerator<{content?: string; usage?: any}, void, unknown> {
    const request: QwenRequest = {
      model: this.model,
      messages,
      temperature: options?.temperature ?? CONFIG.TEMPERATURE,
      max_tokens: options?.maxTokens ?? CONFIG.MAX_TOKENS,
      stream: true,
    };

    const response = await this.makeRequest(request);
    
    if (!response.body) {
      throw new Error('No response body');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = ''; // 缓存未完成的数据

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        // 将新数据添加到缓冲区
        buffer += decoder.decode(value, { stream: true });
        
        // 按行分割，保留最后一个可能不完整的行
        const lines = buffer.split('\n');
        buffer = lines.pop() || ''; // 保留最后一行（可能不完整）

        for (const line of lines) {
          const trimmedLine = line.trim();
          if (!trimmedLine) continue;
          
          if (trimmedLine.startsWith('data:')) {
            const jsonStr = trimmedLine.slice(5).trim();
            if (jsonStr === '[DONE]') continue;
            if (!jsonStr) continue;

            try {
              const data = JSON.parse(jsonStr);
              // OpenAI 兼容流式格式
              if (data.choices?.[0]?.delta?.content) {
                yield { content: data.choices[0].delta.content };
              }
              // 捕获usage信息（通常在最后一条消息中）
              if (data.usage) {
                yield { usage: data.usage };
              }
            } catch (e) {
              // 静默忽略解析错误，因为可能是不完整的数据
            }
          }
        }
      }
    } finally {
      reader.releaseLock();
    }
  }

  // 发送请求（带重试机制）
  private async makeRequest(request: QwenRequest, retries = 0): Promise<Response> {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), CONFIG.REQUEST_TIMEOUT);

      const response = await fetch(this.apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: request.model,
          messages: request.messages,
          temperature: request.temperature,
          max_tokens: request.max_tokens,
          stream: request.stream,
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      // 处理 429 和 5xx 错误重试
      if ((response.status === 429 || response.status >= 500) && retries < CONFIG.MAX_RETRIES) {
        const delay = Math.pow(2, retries) * 1000; // 指数退避
        await new Promise(resolve => setTimeout(resolve, delay));
        return this.makeRequest(request, retries + 1);
      }

      if (!response.ok) {
        throw new Error(`Qwen API error: ${response.status} ${response.statusText}`);
      }

      return response;
    } catch (error: any) {
      if (error.name === 'AbortError') {
        throw new Error('Request timeout');
      }
      throw error;
    }
  }

  // 估算 token 数量（简单估算）
  estimateTokens(messages: Message[]): number {
    const totalChars = messages.reduce((sum, msg) => sum + msg.content.length, 0);
    // 中文大约 1.5 字符 = 1 token，英文大约 4 字符 = 1 token
    return Math.ceil(totalChars / 2);
  }

  // 检查并截断消息（防止超出上下文限制）
  truncateMessages(messages: Message[], maxTokens: number): {
    messages: Message[];
    truncated: boolean;
  } {
    const systemMessages = messages.filter(m => m.role === 'system');
    const conversationMessages = messages.filter(m => m.role !== 'system');

    let truncated = false;
    let result = [...conversationMessages];

    while (this.estimateTokens([...systemMessages, ...result]) > maxTokens && result.length > 2) {
      result = result.slice(2); // 每次移除最早的一轮对话（用户+助手）
      truncated = true;
    }

    return {
      messages: [...systemMessages, ...result],
      truncated,
    };
  }
}
