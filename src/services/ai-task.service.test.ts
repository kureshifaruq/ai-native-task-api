
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { executeAITaskCommand } from './ai-task.service.js';

import {
  createTask,
  getTasks,
  updateTask,
} from '../repositories/task.repository.js';

import { generateAIResponse } from './gemini.service.js';

vi.mock('../repositories/task.repository.js', () => ({
  createTask: vi.fn(),
  getTasks: vi.fn(),
  updateTask: vi.fn(),
}));

vi.mock('./gemini.service.js', () => ({
  generateAIResponse: vi.fn(),
}));

const userId = '11111111-1111-4111-8111-111111111111';
const taskId = 'dd934a4e-758a-4d64-a0eb-655b41a1cd50';

const mockTask = {
  id: taskId,
  title: 'Build my portfolio website',
  status: 'pending' as const,
  createdAt: '2026-11-18T07:33:23.735Z',
};

describe('AI Task Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getTasks).mockResolvedValue([mockTask]);
  });

  it('creates a task', async () => {
    vi.mocked(generateAIResponse).mockResolvedValue(
      JSON.stringify({
        action: 'create',
        title: 'Learn TypeScript',
      }),
    );

    vi.mocked(createTask).mockResolvedValue({
      ...mockTask,
      title: 'Learn TypeScript',
    });

    const result = await executeAITaskCommand(
      userId,
      'Create a task to learn TypeScript',
    );

    expect(getTasks).toHaveBeenCalledWith(userId);

    expect(createTask).toHaveBeenCalledWith(userId, {
      title: 'Learn TypeScript',
      description: undefined,
    });

    expect(result.message).toBe('Task created successfully.');
  });

  it('lists tasks', async () => {
    vi.mocked(generateAIResponse).mockResolvedValue(
      JSON.stringify({ action: 'list' }),
    );

    const result = await executeAITaskCommand(
      userId,
      'Show all tasks',
    );

    expect(getTasks).toHaveBeenCalledWith(userId);
    expect(result.data).toEqual([mockTask]);
    expect(result.message).toBe('Found 1 task(s).');
  });

  it('updates a task', async () => {
    vi.mocked(generateAIResponse).mockResolvedValue(
      JSON.stringify({
        action: 'update',
        taskId,
        status: 'completed',
      }),
    );

    vi.mocked(updateTask).mockResolvedValue({
      ...mockTask,
      status: 'completed',
    });

    const result = await executeAITaskCommand(
      userId,
      'Mark my portfolio task as completed',
    );

    expect(getTasks).toHaveBeenCalledWith(userId);

    expect(updateTask).toHaveBeenCalledWith(userId, taskId, {
      title: undefined,
      description: undefined,
      status: 'completed',
    });

    expect(result.message).toBe('Task updated successfully.');
  });

  it('requests confirmation before deleting a task', async () => {
    vi.mocked(generateAIResponse).mockResolvedValue(
      JSON.stringify({
        action: 'delete',
        taskId,
      }),
    );

    const result = await executeAITaskCommand(
      userId,
      'Delete my portfolio task',
    );

    expect(getTasks).toHaveBeenCalledWith(userId);
    expect(result.confirmationRequired).toBe(true);
    expect(result.data).toEqual({
      id: taskId,
      title: mockTask.title,
    });
  });

  it('returns a message when the task does not exist', async () => {
    vi.mocked(getTasks).mockResolvedValue([]);

    vi.mocked(generateAIResponse).mockResolvedValue(
      JSON.stringify({
        action: 'delete',
        taskId,
      }),
    );

    const result = await executeAITaskCommand(
      userId,
      'Delete a task',
    );

    expect(getTasks).toHaveBeenCalledWith(userId);
    expect(result.message).toBe('The requested task was not found.');
  });

  it('handles invalid AI responses', async () => {
    vi.mocked(generateAIResponse).mockResolvedValue(
      'This is not valid JSON',
    );

    await expect(
      executeAITaskCommand(userId, 'Do something'),
    ).rejects.toThrow('AI returned an invalid response');
  });

  it('handles unknown actions', async () => {
    vi.mocked(generateAIResponse).mockResolvedValue(
      JSON.stringify({ action: 'unknown' }),
    );

    const result = await executeAITaskCommand(
      userId,
      'Do something',
    );

    expect(result.message).toBe(
      'I could not understand that task request. Please try again.',
    );
  });


  it('rejects valid JSON with an invalid action schema', async () => {
    vi.mocked(generateAIResponse).mockResolvedValue(
      JSON.stringify({
        action: 'create',
        title: '',
      }),
    );

    const result = await executeAITaskCommand(
      userId,
      'Create a task',
    );

    expect(result.message).toBe(
      'I could not understand that task request. Please try again.',
    );
    expect(createTask).not.toHaveBeenCalled();
    expect(updateTask).not.toHaveBeenCalled();
  });

  it('propagates Gemini service errors', async () => {
    vi.mocked(generateAIResponse).mockRejectedValue(
      new Error('Gemini service unavailable'),
    );

    await expect(
      executeAITaskCommand(userId, 'Create a task'),
    ).rejects.toThrow('Gemini service unavailable');
  });

  it('returns not found when updating a nonexistent task', async () => {
    vi.mocked(getTasks).mockResolvedValue([]);

    vi.mocked(generateAIResponse).mockResolvedValue(
      JSON.stringify({
        action: 'update',
        taskId,
        status: 'completed',
      }),
    );

    const result = await executeAITaskCommand(
      userId,
      'Update my task',
    );

    expect(result.message).toBe(
      'The requested task was not found.',
    );
    expect(updateTask).not.toHaveBeenCalled();
  });

  it('creates a task with an optional description', async () => {
    vi.mocked(generateAIResponse).mockResolvedValue(
      JSON.stringify({
        action: 'create',
        title: 'Learn Fastify',
        description: 'Build a REST API',
      }),
    );

    vi.mocked(createTask).mockResolvedValue({
      ...mockTask,
      title: 'Learn Fastify',
    });

    await executeAITaskCommand(
      userId,
      'Create a Fastify task',
    );

    expect(createTask).toHaveBeenCalledWith(userId, {
      title: 'Learn Fastify',
      description: 'Build a REST API',
    });
  });

  it('returns an empty list when the user has no tasks', async () => {
    vi.mocked(getTasks).mockResolvedValue([]);

    vi.mocked(generateAIResponse).mockResolvedValue(
      JSON.stringify({ action: 'list' }),
    );

    const result = await executeAITaskCommand(
      userId,
      'Show all tasks',
    );

    expect(result.data).toEqual([]);
    expect(result.message).toBe('Found 0 task(s).');
  });

  it('does not write to the repository for an invalid AI response', async () => {
    vi.mocked(generateAIResponse).mockResolvedValue(
      JSON.stringify({
        action: 'update',
        taskId: 'invalid-id',
        status: 'completed',
      }),
    );

    const result = await executeAITaskCommand(
      userId,
      'Update a task',
    );

    expect(result.message).toBe(
      'I could not understand that task request. Please try again.',
    );
    expect(createTask).not.toHaveBeenCalled();
    expect(updateTask).not.toHaveBeenCalled();
  });

});
