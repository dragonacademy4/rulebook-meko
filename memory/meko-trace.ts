// Records a multi-agent workflow in Meko as one conversation: each step is a message with
// its reasoning and plan (Meko's decision trace), token usage is tracked per step, and
// outputs worth keeping (design notes, reviews, reports) are stored as artifacts.

import { MekoClient } from './meko-client.ts';

export class MekoTrace {
  private client: MekoClient;
  private datapackId: string;
  conversationId = '';

  constructor(datapackId: string, client = new MekoClient()) {
    this.client = client;
    this.datapackId = datapackId;
  }

  async start(title: string, metadata: Record<string, unknown> = {}): Promise<string> {
    const c = await this.client.call('conversation_create', { datapack_id: this.datapackId, agent_id: 'rulebook:lifecycle', title, metadata });
    this.conversationId = c.id;
    return c.id;
  }

  async step(s: { agent: string; input: string; output: string; reasoning?: string; plan?: string[]; metadata?: Record<string, unknown> }): Promise<void> {
    await this.client.call('conversation_add_message', {
      // Meko ties a conversation to the agent id that created it, so the acting agent goes in metadata.
      datapack_id: this.datapackId, conversation_id: this.conversationId, agent_id: 'rulebook:lifecycle',
      input: `[${s.agent}] ${s.input}`.slice(0, 8000), output: s.output.slice(0, 8000),
      reasoning: s.reasoning, plan: s.plan, metadata: { actingAgent: s.agent, ...(s.metadata ?? {}) },
    });
  }

  // track_token_usage exists on Meko Cloud only. Returns false where the server lacks it;
  // callers also put token counts in each step's metadata, so nothing is lost locally.
  async tokens(name: string, model: string, inputTokens: number, outputTokens: number): Promise<boolean> {
    try {
      await this.client.call('track_token_usage', {
        datapack_id: this.datapackId, conversation_id: this.conversationId, name, model,
        input_tokens: inputTokens, output_tokens: outputTokens, total_tokens: inputTokens + outputTokens,
      });
      return true;
    } catch (err) {
      if (/unknown tool/.test(String(err))) return false;
      throw err;
    }
  }

  async artifact(filename: string, content: string, contentType = 'text/markdown'): Promise<string> {
    const r = await this.client.call('artifact_put', {
      datapack_id: this.datapackId, conversation_id: this.conversationId, agent_id: 'rulebook:lifecycle',
      filename, content_type: contentType, content_base64: Buffer.from(content).toString('base64'),
    });
    return r.content_hash ?? r.hash ?? '';
  }

  async metrics(): Promise<unknown> {
    return this.client.call('datapack_metrics', { datapack_id: this.datapackId, conversation_id: this.conversationId });
  }
}
