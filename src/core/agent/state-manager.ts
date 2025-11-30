import * as fs from 'fs/promises';
import * as path from 'path';
import type { AgentState, AgentCheckpoint } from '../../types/agent';
import type { Config } from '../../types/config';

/**
 * Manages agent state persistence and checkpointing
 */
export class StateManager {
  private stateDir: string;
  private checkpointPath: string;

  constructor(config: Config) {
    this.stateDir = config.orchestration.stateDir;
    this.checkpointPath = config.orchestration.checkpointPath;
  }

  /**
   * Initialize state directory
   */
  async initialize(): Promise<void> {
    await fs.mkdir(this.stateDir, { recursive: true });
    await fs.mkdir(path.dirname(this.checkpointPath), { recursive: true });
  }

  /**
   * Save agent state to file
   */
  async saveState(agentId: string, state: AgentState): Promise<void> {
    const statePath = path.join(this.stateDir, `${agentId}.json`);
    await fs.writeFile(statePath, JSON.stringify(state, null, 2), 'utf-8');
  }

  /**
   * Load agent state from file
   */
  async loadState(agentId: string): Promise<AgentState | null> {
    const statePath = path.join(this.stateDir, `${agentId}.json`);

    try {
      const content = await fs.readFile(statePath, 'utf-8');
      const state = JSON.parse(content);

      // Convert date strings back to Date objects
      state.createdAt = new Date(state.createdAt);
      if (state.startedAt) state.startedAt = new Date(state.startedAt);
      if (state.completedAt) state.completedAt = new Date(state.completedAt);

      // Convert message timestamps
      if (state.messages) {
        state.messages = state.messages.map((m: any) => ({
          ...m,
          timestamp: new Date(m.timestamp),
        }));
      }

      return state;
    } catch (error: any) {
      if (error.code === 'ENOENT') {
        return null;
      }
      throw error;
    }
  }

  /**
   * Delete agent state file
   */
  async deleteState(agentId: string): Promise<void> {
    const statePath = path.join(this.stateDir, `${agentId}.json`);

    try {
      await fs.unlink(statePath);
    } catch (error: any) {
      if (error.code !== 'ENOENT') {
        throw error;
      }
    }
  }

  /**
   * Create a checkpoint of multiple agent states
   */
  async createCheckpoint(batchId: string, states: AgentState[]): Promise<string> {
    const checkpointId = `${batchId}-${Date.now()}`;

    const checkpoint: AgentCheckpoint = {
      id: checkpointId,
      batchId,
      timestamp: new Date(),
      states,
    };

    await fs.writeFile(
      this.checkpointPath,
      JSON.stringify(checkpoint, null, 2),
      'utf-8'
    );

    return checkpointId;
  }

  /**
   * Load the latest checkpoint
   */
  async loadCheckpoint(): Promise<AgentCheckpoint | null> {
    try {
      const content = await fs.readFile(this.checkpointPath, 'utf-8');
      const checkpoint = JSON.parse(content);

      // Convert date strings back to Date objects
      checkpoint.timestamp = new Date(checkpoint.timestamp);

      checkpoint.states = checkpoint.states.map((state: any) => ({
        ...state,
        createdAt: new Date(state.createdAt),
        startedAt: state.startedAt ? new Date(state.startedAt) : undefined,
        completedAt: state.completedAt ? new Date(state.completedAt) : undefined,
        messages: state.messages?.map((m: any) => ({
          ...m,
          timestamp: new Date(m.timestamp),
        })),
      }));

      return checkpoint;
    } catch (error: any) {
      if (error.code === 'ENOENT') {
        return null;
      }
      throw error;
    }
  }

  /**
   * Delete checkpoint file
   */
  async deleteCheckpoint(): Promise<void> {
    try {
      await fs.unlink(this.checkpointPath);
    } catch (error: any) {
      if (error.code !== 'ENOENT') {
        throw error;
      }
    }
  }

  /**
   * List all saved agent states
   */
  async listStates(): Promise<string[]> {
    try {
      const files = await fs.readdir(this.stateDir);
      return files
        .filter(f => f.endsWith('.json'))
        .map(f => f.replace('.json', ''));
    } catch (error: any) {
      if (error.code === 'ENOENT') {
        return [];
      }
      throw error;
    }
  }

  /**
   * Clear all saved states
   */
  async clearAllStates(): Promise<void> {
    const states = await this.listStates();

    for (const agentId of states) {
      await this.deleteState(agentId);
    }
  }

  /**
   * Check if a checkpoint exists
   */
  async hasCheckpoint(): Promise<boolean> {
    try {
      await fs.access(this.checkpointPath);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Get checkpoint info without loading full data
   */
  async getCheckpointInfo(): Promise<{ id: string; batchId: string; timestamp: Date; stateCount: number } | null> {
    try {
      const content = await fs.readFile(this.checkpointPath, 'utf-8');
      const checkpoint = JSON.parse(content);

      return {
        id: checkpoint.id,
        batchId: checkpoint.batchId,
        timestamp: new Date(checkpoint.timestamp),
        stateCount: checkpoint.states.length,
      };
    } catch (error: any) {
      if (error.code === 'ENOENT') {
        return null;
      }
      throw error;
    }
  }
}
