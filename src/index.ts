import { Env, CONFIG } from './types';
import { RoleManager } from './role-manager';
import { SessionManager } from './session-manager';
import { D1SessionManager } from './d1-session-manager';
import { D1CharacterManager } from './d1-character-manager';
import { QwenClient } from './qwen-client';
import { MessageProcessor } from './message-processor';
import { Logger, PerformanceMonitor } from './logger';

// 全局实例
const roleManager = new RoleManager();
const memorySessionManager = new SessionManager(); // 内存版本，用于没有 D1 时的降级
const messageProcessor = new MessageProcessor();

// CORS 头
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

// 处理 OPTIONS 请求
function handleOptions(): Response {
  return new Response(null, {
    status: 204,
    headers: corsHeaders,
  });
}

// 返回 JSON 响应
function jsonResponse(data: any, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...corsHeaders,
    },
  });
}

// 返回错误响应
function errorResponse(message: string, status = 400): Response {
  return jsonResponse({ error: message }, status);
}

// 路由：获取角色列表
async function handleGetRoles(env: Env): Promise<Response> {
  try {
    let characters;
    
    if (env.DB) {
      const characterManager = new D1CharacterManager(env.DB);
      characters = await characterManager.getAllCharacters();
    } else {
      characters = roleManager.getAllCharacters();
    }
    
    return jsonResponse({
      success: true,
      data: characters,
    });
  } catch (error: any) {
    return errorResponse(error.message, 500);
  }
}

// 路由：创建角色
async function handleCreateRole(request: Request, env: Env): Promise<Response> {
  try {
    if (!env.DB) {
      return errorResponse('Database not available', 503);
    }

    const body = await request.json() as any;
    const { name, description, avatar, systemPrompt } = body;

    if (!name || !description || !avatar || !systemPrompt) {
      return errorResponse('缺少必需参数');
    }

    const characterManager = new D1CharacterManager(env.DB);
    const character = await characterManager.createCharacter({
      name,
      description,
      avatar,
      systemPrompt,
    });

    return jsonResponse({
      success: true,
      data: character,
    });
  } catch (error: any) {
    return errorResponse(error.message, 500);
  }
}

// 路由：更新角色
async function handleUpdateRole(request: Request, characterId: string, env: Env): Promise<Response> {
  try {
    if (!env.DB) {
      return errorResponse('Database not available', 503);
    }

    const body = await request.json() as any;
    const characterManager = new D1CharacterManager(env.DB);
    
    const success = await characterManager.updateCharacter(characterId, body);
    
    if (!success) {
      return errorResponse('角色不存在或更新失败', 404);
    }

    return jsonResponse({
      success: true,
      message: '角色更新成功',
    });
  } catch (error: any) {
    return errorResponse(error.message, 500);
  }
}

// 路由：删除角色
async function handleDeleteRole(characterId: string, env: Env): Promise<Response> {
  try {
    if (!env.DB) {
      return errorResponse('Database not available', 503);
    }

    const characterManager = new D1CharacterManager(env.DB);
    const success = await characterManager.deleteCharacter(characterId);
    
    if (!success) {
      return errorResponse('角色不存在或删除失败', 404);
    }

    return jsonResponse({
      success: true,
      message: '角色删除成功',
    });
  } catch (error: any) {
    if (error.message.includes('existing sessions')) {
      return errorResponse('无法删除有关联会话的角色', 400);
    }
    return errorResponse(error.message, 500);
  }
}

// 路由：创建新会话
async function handleCreateSession(request: Request, env: Env): Promise<Response> {
  try {
    const body = await request.json() as any;
    const { characterId } = body;

    if (!characterId) {
      return errorResponse('缺少 characterId 参数');
    }

    // 验证角色是否存在
    let characterExists = false;
    if (env.DB) {
      const characterManager = new D1CharacterManager(env.DB);
      characterExists = await characterManager.characterExists(characterId);
    } else {
      characterExists = roleManager.isValidCharacter(characterId);
    }

    if (!characterExists) {
      console.error('角色不存在:', characterId);
      return errorResponse('无效的角色 ID: ' + characterId);
    }

    // 使用 D1 或内存版本
    let session;
    if (env.DB) {
      const sessionManager = new D1SessionManager(env.DB);
      session = await sessionManager.createSession(characterId);
    } else {
      session = memorySessionManager.createSession(characterId);
    }
    
    return jsonResponse({
      success: true,
      data: {
        sessionId: session.id,
        characterId: session.characterId,
      },
    });
  } catch (error: any) {
    console.error('创建会话失败:', error);
    return errorResponse(error.message, 500);
  }
}

// 路由：获取历史会话
async function handleGetHistory(env: Env): Promise<Response> {
  try {
    let sessions;
    
    if (env.DB) {
      const sessionManager = new D1SessionManager(env.DB);
      sessions = await sessionManager.getAllSessions(50);
    } else {
      sessions = memorySessionManager.getAllSessions();
    }
    
    // 获取所有角色信息
    let charactersMap = new Map();
    if (env.DB) {
      const characterManager = new D1CharacterManager(env.DB);
      const characters = await characterManager.getAllCharacters();
      characters.forEach(char => charactersMap.set(char.id, char));
    } else {
      roleManager.getAllCharacters().forEach(char => charactersMap.set(char.id, char));
    }
    
    const sessionsData = sessions.map(session => {
      const character = charactersMap.get(session.characterId);
      return {
        id: session.id,
        characterId: session.characterId,
        characterName: character?.name || '未知角色',
        messageCount: session.messages.length,
        lastMessage: session.messages[session.messages.length - 1]?.content.slice(0, 50),
        createdAt: session.createdAt,
        updatedAt: session.updatedAt,
      };
    });

    return jsonResponse({
      success: true,
      data: sessionsData,
    });
  } catch (error: any) {
    console.error('获取历史失败:', error);
    return errorResponse(error.message, 500);
  }
}

// 路由：搜索会话
async function handleSearchSessions(keyword: string, env: Env): Promise<Response> {
  try {
    if (!keyword || keyword.trim() === '') {
      return jsonResponse({
        success: true,
        data: [],
      });
    }

    let sessions;
    
    if (env.DB) {
      // 搜索包含关键字的消息
      const { results } = await env.DB
        .prepare(`
          SELECT DISTINCT s.*, COUNT(m.id) as message_count, MAX(m.created_at) as last_message_time
          FROM sessions s
          INNER JOIN messages m ON s.id = m.session_id
          WHERE m.content LIKE ?
          GROUP BY s.id
          ORDER BY last_message_time DESC
          LIMIT 50
        `)
        .bind(`%${keyword.trim()}%`)
        .all<any>();

      sessions = results.map(row => ({
        id: row.id,
        characterId: row.character_id,
        messages: [],
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        messageCount: row.message_count,
      }));
    } else {
      // 内存版本搜索
      const allSessions = memorySessionManager.getAllSessions();
      sessions = allSessions.filter(session => 
        session.messages.some(msg => 
          msg.content.toLowerCase().includes(keyword.toLowerCase())
        )
      );
    }

    // 获取角色信息
    let charactersMap = new Map();
    if (env.DB) {
      const characterManager = new D1CharacterManager(env.DB);
      const characters = await characterManager.getAllCharacters();
      characters.forEach(char => charactersMap.set(char.id, char));
    } else {
      roleManager.getAllCharacters().forEach(char => charactersMap.set(char.id, char));
    }

    const sessionsData = sessions.map(session => {
      const character = charactersMap.get(session.characterId);
      return {
        id: session.id,
        characterId: session.characterId,
        characterName: character?.name || '未知角色',
        messageCount: session.messageCount || session.messages?.length || 0,
        createdAt: session.createdAt,
        updatedAt: session.updatedAt,
      };
    });

    return jsonResponse({
      success: true,
      data: sessionsData,
      keyword: keyword.trim(),
    });
  } catch (error: any) {
    console.error('搜索失败:', error);
    return errorResponse(error.message, 500);
  }
}

// 路由：获取会话详情
async function handleGetSession(sessionId: string, env: Env): Promise<Response> {
  try {
    let session;
    
    if (env.DB) {
      const sessionManager = new D1SessionManager(env.DB);
      session = await sessionManager.getSession(sessionId);
    } else {
      session = memorySessionManager.getSession(sessionId);
    }
    
    if (!session) {
      return errorResponse('会话不存在', 404);
    }

    return jsonResponse({
      success: true,
      data: session,
    });
  } catch (error: any) {
    return errorResponse(error.message, 500);
  }
}

// 路由：清空会话
async function handleClearSession(request: Request, env: Env): Promise<Response> {
  try {
    const body = await request.json() as any;
    const { sessionId } = body;

    if (!sessionId) {
      return errorResponse('缺少 sessionId 参数');
    }

    let success;
    if (env.DB) {
      const sessionManager = new D1SessionManager(env.DB);
      success = await sessionManager.clearSession(sessionId);
    } else {
      success = memorySessionManager.clearSession(sessionId);
    }

    if (!success) {
      return errorResponse('清空会话失败', 500);
    }

    return jsonResponse({
      success: true,
      message: '会话已清空',
    });
  } catch (error: any) {
    return errorResponse(error.message, 500);
  }
}

// 路由：删除会话
async function handleDeleteSession(sessionId: string, env: Env): Promise<Response> {
  try {
    if (!sessionId) {
      return errorResponse('缺少 sessionId 参数');
    }

    let success;
    if (env.DB) {
      const sessionManager = new D1SessionManager(env.DB);
      // 直接删除会话（D1会通过外键级联删除消息）
      const result = await env.DB
        .prepare('DELETE FROM sessions WHERE id = ?')
        .bind(sessionId)
        .run();
      success = result.success;
    } else {
      // 内存版本的删除
      success = memorySessionManager.deleteSession?.(sessionId) ?? false;
    }

    if (!success) {
      return errorResponse('删除会话失败', 500);
    }

    return jsonResponse({
      success: true,
      message: '会话已删除',
    });
  } catch (error: any) {
    return errorResponse(error.message, 500);
  }
}

// 路由：发送消息并获取回复
async function handleChat(request: Request, env: Env): Promise<Response> {
  const logger = new Logger();
  const monitor = new PerformanceMonitor();

  try {
    const body = await request.json() as any;
    const { sessionId, message, stream = true } = body;

    logger.info('收到聊天请求', { sessionId, messageLength: message?.length });

    // 验证参数
    if (!sessionId || !message) {
      return errorResponse('缺少必要参数');
    }

    // 验证用户输入
    const validation = messageProcessor.validateInput(message);
    if (!validation.valid) {
      return errorResponse(validation.error || '输入验证失败');
    }

    // 获取会话（支持 D1 或内存）
    let session;
    let sessionManager;
    
    if (env.DB) {
      sessionManager = new D1SessionManager(env.DB);
      session = await sessionManager.getSession(sessionId);
    } else {
      sessionManager = memorySessionManager;
      session = sessionManager.getSession(sessionId);
    }
    
    if (!session) {
      return errorResponse('会话不存在', 404);
    }

    monitor.mark('validation_complete');

    // 获取角色信息
    let character;
    if (env.DB) {
      const characterManager = new D1CharacterManager(env.DB);
      character = await characterManager.getCharacter(session.characterId);
    } else {
      character = roleManager.getCharacter(session.characterId);
    }
    
    if (!character) {
      console.error('角色不存在:', session.characterId);
      return errorResponse('角色不存在', 404);
    }

    // 预处理用户输入
    const processedInput = messageProcessor.preprocessInput(message);

    // 保存用户消息
    if (env.DB) {
      await sessionManager.addMessage(sessionId, {
        role: 'user',
        content: processedInput,
      });
    } else {
      sessionManager.addMessage(sessionId, {
        role: 'user',
        content: processedInput,
      });
    }

    // 获取最近的对话历史
    let recentMessages: any[];
    if (env.DB) {
      const sessionManager = new D1SessionManager(env.DB);
      recentMessages = await sessionManager.getRecentMessages(sessionId, CONFIG.MAX_CONTEXT_TURNS);
    } else {
      recentMessages = memorySessionManager.getRecentMessages(sessionId, CONFIG.MAX_CONTEXT_TURNS);
    }
    
    // 组装完整消息列表
    const messages = messageProcessor.assembleMessages(
      character.systemPrompt,
      recentMessages.slice(0, -1), // 排除刚添加的用户消息
      processedInput
    );

    monitor.mark('messages_assembled');

    // 初始化 Qwen 客户端
    if (!env.QWEN_API_KEY) {
      return errorResponse('未配置 QWEN_API_KEY', 500);
    }

    const qwenClient = new QwenClient(env.QWEN_API_KEY);

    // 检查并截断消息
    const { messages: finalMessages, truncated } = qwenClient.truncateMessages(
      messages,
      CONFIG.MAX_TOKENS * 2
    );

    logger.debug('消息统计', {
      totalMessages: finalMessages.length,
      truncated,
      estimatedTokens: qwenClient.estimateTokens(finalMessages),
    });

    monitor.mark('before_llm_call');

    // 流式响应
    if (stream) {
      return handleStreamChat(
        qwenClient,
        finalMessages,
        sessionId,
        logger,
        monitor,
        truncated,
        env
      );
    }

    // 非流式响应
    const response = await qwenClient.chat(finalMessages);
    monitor.mark('llm_response_received');

    // 验证响应
    const responseValidation = messageProcessor.validateResponse(response);
    if (!responseValidation.valid) {
      logger.error('响应验证失败', responseValidation.error);
      return errorResponse('生成回复失败', 500);
    }

    // 后处理响应
    const processedResponse = messageProcessor.postprocessResponse(response);

    // 保存助手回复
    if (env.DB) {
      await sessionManager.addMessage(sessionId, {
        role: 'assistant',
        content: processedResponse,
      });
    } else {
      sessionManager.addMessage(sessionId, {
        role: 'assistant',
        content: processedResponse,
      });
    }

    const metrics = monitor.getMetrics();
    logger.info('请求完成', {
      totalTime: monitor.getTotalTime(),
      metrics,
    });

    return jsonResponse({
      success: true,
      data: {
        message: processedResponse,
        metadata: {
          truncated,
          contextTurns: Math.floor(recentMessages.length / 2),
          responseTime: monitor.getTotalTime(),
        },
      },
    });
  } catch (error: any) {
    logger.error('聊天请求失败', error);
    return errorResponse(error.message || '服务器错误', 500);
  }
}

// 处理流式聊天
async function handleStreamChat(
  qwenClient: QwenClient,
  messages: any[],
  sessionId: string,
  logger: Logger,
  monitor: PerformanceMonitor,
  truncated: boolean,
  env: Env
): Promise<Response> {
  const encoder = new TextEncoder();
  let fullResponse = '';
  let tokenUsage: any = null;

  const stream = new ReadableStream({
    async start(controller) {
      try {
        // 发送元数据
        const metadata = {
          type: 'metadata',
          data: {
            truncated,
            contextTurns: Math.floor(messages.filter(m => m.role !== 'system').length / 2),
          },
        };
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(metadata)}\n\n`));

        // 流式获取响应
        for await (const chunk of qwenClient.chatStream(messages)) {
          if (chunk.content) {
            fullResponse += chunk.content;
            // 发送内容块
            const data = {
              type: 'chunk',
              data: { text: chunk.content },
            };
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
          }
          if (chunk.usage) {
            tokenUsage = chunk.usage;
          }
        }

        monitor.mark('llm_stream_complete');

        // 保存完整回复
        if (fullResponse) {
          const processedResponse = messageProcessor.postprocessResponse(fullResponse);
          
          if (env.DB) {
            const sessionManager = new D1SessionManager(env.DB);
            await sessionManager.addMessage(sessionId, {
              role: 'assistant',
              content: processedResponse,
            });
          } else {
            memorySessionManager.addMessage(sessionId, {
              role: 'assistant',
              content: processedResponse,
            });
          }
        }

        // 发送完成信号
        const doneData = {
          type: 'done',
          data: {
            responseTime: monitor.getTotalTime(),
            usage: tokenUsage || {
              prompt_tokens: qwenClient.estimateTokens(messages),
              completion_tokens: qwenClient.estimateTokens([{ role: 'assistant', content: fullResponse }]),
              total_tokens: qwenClient.estimateTokens(messages) + qwenClient.estimateTokens([{ role: 'assistant', content: fullResponse }]),
            },
          },
        };
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(doneData)}\n\n`));

        logger.info('流式响应完成', {
          totalTime: monitor.getTotalTime(),
          responseLength: fullResponse.length,
          tokenUsage,
        });

        controller.close();
      } catch (error: any) {
        logger.error('流式响应失败', error);
        
        const errorData = {
          type: 'error',
          data: { message: error.message },
        };
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(errorData)}\n\n`));
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      ...corsHeaders,
    },
  });
}

// 主路由处理
async function handleRequest(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;

  // 处理 CORS 预检请求
  if (method === 'OPTIONS') {
    return handleOptions();
  }

  // 路由分发
  if (path === '/api/roles' && method === 'GET') {
    return handleGetRoles(env);
  }

  if (path === '/api/roles' && method === 'POST') {
    return handleCreateRole(request, env);
  }

  if (path.startsWith('/api/roles/') && method === 'PUT') {
    const characterId = path.split('/').pop();
    if (characterId) {
      return handleUpdateRole(request, characterId, env);
    }
  }

  if (path.startsWith('/api/roles/') && method === 'DELETE') {
    const characterId = path.split('/').pop();
    if (characterId) {
      return handleDeleteRole(characterId, env);
    }
  }

  if (path === '/api/session/create' && method === 'POST') {
    return handleCreateSession(request, env);
  }

  if (path === '/api/session/history' && method === 'GET') {
    return handleGetHistory(env);
  }

  if (path === '/api/session/search' && method === 'GET') {
    const keyword = url.searchParams.get('q') || '';
    return handleSearchSessions(keyword, env);
  }

  if (path.startsWith('/api/session/') && path.split('/').length === 4 && method === 'GET') {
    const sessionId = path.split('/').pop();
    if (sessionId && sessionId !== 'create' && sessionId !== 'history' && sessionId !== 'clear' && sessionId !== 'search') {
      return handleGetSession(sessionId, env);
    }
  }

  if (path.startsWith('/api/session/') && path.split('/').length === 4 && method === 'DELETE') {
    const sessionId = path.split('/').pop();
    if (sessionId && sessionId !== 'create' && sessionId !== 'history' && sessionId !== 'clear' && sessionId !== 'search') {
      return handleDeleteSession(sessionId, env);
    }
  }

  if (path === '/api/session/clear' && method === 'POST') {
    return handleClearSession(request, env);
  }

  if (path === '/api/chat' && method === 'POST') {
    return handleChat(request, env);
  }

  // 健康检查
  if (path === '/api/health' && method === 'GET') {
    return jsonResponse({
      success: true,
      message: 'API is running',
      timestamp: new Date().toISOString(),
      database: env.DB ? 'D1' : 'Memory',
    });
  }

  // 404
  return errorResponse('Not Found', 404);
}

// Workers 主入口
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      return await handleRequest(request, env);
    } catch (error: any) {
      console.error('Unhandled error:', error);
      return errorResponse('Internal Server Error', 500);
    }
  },
};
