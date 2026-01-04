import { Message } from './types';

// 消息处理器
export class MessageProcessor {
  // 验证用户输入
  validateInput(input: string): { valid: boolean; error?: string } {
    if (!input || input.trim().length === 0) {
      return { valid: false, error: '消息不能为空' };
    }

    if (input.length > 2000) {
      return { valid: false, error: '消息过长，请缩短后重试' };
    }

    // 基础违规关键词检测
    const blockedKeywords = ['政治', '暴力', '色情', '赌博'];
    for (const keyword of blockedKeywords) {
      if (input.includes(keyword)) {
        return { valid: false, error: '消息包含不当内容，请修改后重试' };
      }
    }

    return { valid: true };
  }

  // 预处理用户输入
  preprocessInput(input: string): string {
    return input.trim();
  }

  // 组装完整的消息列表
  assembleMessages(
    systemPrompt: string,
    historyMessages: Message[],
    userInput: string
  ): Message[] {
    const messages: Message[] = [];

    // 添加系统提示词
    if (systemPrompt) {
      messages.push({
        role: 'system',
        content: systemPrompt,
      });
    }

    // 添加历史消息
    messages.push(...historyMessages);

    // 添加当前用户输入
    messages.push({
      role: 'user',
      content: userInput,
    });

    return messages;
  }

  // 后处理助手回复
  postprocessResponse(response: string): string {
    // 移除可能的多余空格和换行
    return response.trim();
  }

  // 检查回复是否合规
  validateResponse(response: string): { valid: boolean; error?: string } {
    if (!response || response.trim().length === 0) {
      return { valid: false, error: '生成的回复为空' };
    }

    // 可以添加更多的内容审查逻辑
    return { valid: true };
  }
}
