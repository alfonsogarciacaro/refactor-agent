import axios, { AxiosInstance, AxiosError } from 'axios';
import axiosRetry from 'axios-retry';
import type { LLMConfig, LLMMessage, LLMResponse } from '../../types/agent.js';
import { AuditLogger } from '../audit/logger.js';

export interface LLMClientOptions {
  config: LLMConfig;
  auditLogger?: AuditLogger;
}

export class LLMClient {
  private client: AxiosInstance;
  private config: LLMConfig;
  private auditLogger?: AuditLogger;

  constructor(options: LLMClientOptions) {
    this.config = options.config;
    this.auditLogger = options.auditLogger;

    // Create axios instance with default config
    this.client = axios.create({
      baseURL: this.config.endpoint,
      timeout: this.config.timeout || 60000, // Default 60s timeout
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.config.apiKey}`,
      },
    });

    // Configure retry logic
    axiosRetry(this.client, {
      retries: this.config.maxRetries || 3,
      retryDelay: axiosRetry.exponentialDelay,
      retryCondition: (error: AxiosError) => {
        // Retry on network errors or 5xx server errors
        return axiosRetry.isNetworkOrIdempotentRequestError(error) ||
               (error.response?.status ? error.response.status >= 500 : false);
      },
      onRetry: (retryCount, error, requestConfig) => {
        this.auditLogger?.log({
          type: 'llm_request',
          timestamp: new Date().toISOString(),
          details: {
            event: 'retry',
            attempt: retryCount,
            error: error.message,
            url: requestConfig.url,
          },
        });
      },
    });
  }

  /**
   * Send a chat completion request to the LLM endpoint
   */
  async chatCompletion(messages: LLMMessage[]): Promise<LLMResponse> {
    const requestBody = {
      model: this.config.model,
      messages: messages,
      temperature: this.config.temperature ?? 0.7,
      max_tokens: this.config.maxTokens,
    };

    const startTime = Date.now();

    try {
      this.auditLogger?.log({
        type: 'llm_request',
        timestamp: new Date().toISOString(),
        details: {
          model: this.config.model,
          messageCount: messages.length,
          endpoint: this.config.endpoint,
        },
      });

      const response = await this.client.post('', requestBody);
      const duration = Date.now() - startTime;

      // Extract response content
      const content = response.data.choices?.[0]?.message?.content || '';
      const usage = response.data.usage;

      this.auditLogger?.log({
        type: 'llm_response',
        timestamp: new Date().toISOString(),
        details: {
          duration,
          tokensUsed: usage?.total_tokens,
          promptTokens: usage?.prompt_tokens,
          completionTokens: usage?.completion_tokens,
          responseLength: content.length,
        },
      });

      return {
        content,
        model: this.config.model,
        usage: usage ? {
          promptTokens: usage.prompt_tokens,
          completionTokens: usage.completion_tokens,
          totalTokens: usage.total_tokens,
        } : undefined,
      };
    } catch (error) {
      const duration = Date.now() - startTime;

      if (axios.isAxiosError(error)) {
        this.auditLogger?.log({
          type: 'llm_request',
          timestamp: new Date().toISOString(),
          details: {
            event: 'error',
            duration,
            status: error.response?.status,
            statusText: error.response?.statusText,
            error: error.message,
          },
        });

        // Provide helpful error messages
        if (error.response?.status === 401) {
          throw new Error('LLM API authentication failed. Check your API key.');
        } else if (error.response?.status === 429) {
          throw new Error('LLM API rate limit exceeded. Please try again later.');
        } else if (error.response?.status === 400) {
          throw new Error(`LLM API request invalid: ${error.response.data?.error?.message || error.message}`);
        } else if (error.code === 'ECONNABORTED') {
          throw new Error(`LLM API request timed out after ${this.config.timeout}ms`);
        }
      }

      throw new Error(`LLM API request failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Send a streaming chat completion request (for future use)
   * Currently returns non-streaming response
   */
  async chatCompletionStream(messages: LLMMessage[]): Promise<AsyncIterable<string>> {
    // For now, return the full response as a single-item async iterable
    // Can be enhanced later to support true streaming
    const response = await this.chatCompletion(messages);

    async function* generator() {
      yield response.content;
    }

    return generator();
  }

  /**
   * Test the connection to the LLM endpoint
   */
  async testConnection(): Promise<boolean> {
    try {
      const testMessages: LLMMessage[] = [
        { role: 'user', content: 'Hello' }
      ];

      await this.chatCompletion(testMessages);
      return true;
    } catch (error) {
      return false;
    }
  }
}
