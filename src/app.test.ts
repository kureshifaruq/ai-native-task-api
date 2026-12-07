
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import type { FastifyInstance, InjectOptions } from 'fastify';
import { buildApp } from './app.js';
import { pool } from './config/database.js';

describe('AI-native Task API', () => {
  let app: FastifyInstance;
  let authToken: string;

  const authHeaders = () => ({
    authorization: `Bearer ${authToken}`,
  });

  async function injectAsUser(options: InjectOptions) {
    return app.inject({
      ...options,
      headers: {
        ...options.headers,
        ...authHeaders(),
      },
    });
  }

  beforeEach(async () => {
    // Remove test data so every test starts with a clean database.
    await pool.query('TRUNCATE TABLE tasks, users CASCADE');

    app = await buildApp();

    // Register a test user and capture the JWT for protected routes.
    const registerResponse = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: {
        email: 'test-user@example.com',
        password: 'TestPassword123!',
      },
    });

    expect(registerResponse.statusCode).toBe(201);

    authToken = registerResponse.json().data.token;
    expect(authToken).toBeDefined();
  });

  afterEach(async () => {
    await app.close();
  });

  afterAll(async () => {
    await pool.end();
  });

  async function createTestTask(title = 'Test task') {
    const response = await injectAsUser({
      method: 'POST',
      url: '/tasks',
      payload: { title },
    });

    expect(response.statusCode).toBe(201);
    return response.json().data.id as string;
  }

  it('returns a healthy status', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/health',
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      status: 'ok',
      service: 'ai-native-task-api',
    });
  });

  it('creates a task with valid input', async () => {
    const response = await injectAsUser({
      method: 'POST',
      url: '/tasks',
      payload: {
        title: 'Learn AI agents',
        description: 'Build an AI-native API',
      },
    });

    expect(response.statusCode).toBe(201);
    expect(response.json().data.id).toBeDefined();
    expect(response.json().data.title).toBe('Learn AI agents');
    expect(response.json().data.status).toBe('pending');
  });

  it('rejects an empty title', async () => {
    const response = await injectAsUser({
      method: 'POST',
      url: '/tasks',
      payload: { title: '' },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('VALIDATION_ERROR');
  });

  it('lists created tasks', async () => {
    await createTestTask('Test task');

    const response = await injectAsUser({
      method: 'GET',
      url: '/tasks',
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().data).toHaveLength(1);
    expect(response.json().data[0].title).toBe('Test task');
  });

  it('gets a task by ID', async () => {
    const taskId = await createTestTask('Find this task');

    const response = await injectAsUser({
      method: 'GET',
      url: `/tasks/${taskId}`,
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().data.id).toBe(taskId);
    expect(response.json().data.title).toBe('Find this task');
  });

  it('returns 404 when a task does not exist', async () => {
    const response = await injectAsUser({
      method: 'GET',
      url: '/tasks/00000000-0000-4000-8000-000000000001',
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('TASK_NOT_FOUND');
  });

  it('rejects an invalid task ID', async () => {
    const response = await injectAsUser({
      method: 'GET',
      url: '/tasks/invalid-id',
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('VALIDATION_ERROR');
  });

  it('updates a task title', async () => {
    const taskId = await createTestTask();

    const response = await injectAsUser({
      method: 'PATCH',
      url: `/tasks/${taskId}`,
      payload: { title: 'Updated task title' },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().data.title).toBe('Updated task title');
  });

  it('updates a task status', async () => {
    const taskId = await createTestTask();

    const response = await injectAsUser({
      method: 'PATCH',
      url: `/tasks/${taskId}`,
      payload: { status: 'completed' },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().data.status).toBe('completed');
  });

  it('rejects an empty update request', async () => {
    const taskId = await createTestTask();

    const response = await injectAsUser({
      method: 'PATCH',
      url: `/tasks/${taskId}`,
      payload: {},
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects an invalid task status', async () => {
    const taskId = await createTestTask();

    const response = await injectAsUser({
      method: 'PATCH',
      url: `/tasks/${taskId}`,
      payload: { status: 'invalid' },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 404 when updating a nonexistent task', async () => {
    const response = await injectAsUser({
      method: 'PATCH',
      url: '/tasks/00000000-0000-4000-8000-000000000001',
      payload: { title: 'Updated title' },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('TASK_NOT_FOUND');
  });

  it('deletes an existing task', async () => {
    const taskId = await createTestTask();

    const response = await injectAsUser({
      method: 'DELETE',
      url: `/tasks/${taskId}`,
    });

    expect(response.statusCode).toBe(204);

    const getResponse = await injectAsUser({
      method: 'GET',
      url: `/tasks/${taskId}`,
    });

    expect(getResponse.statusCode).toBe(404);
  });

  it('returns 404 when deleting a nonexistent task', async () => {
    const response = await injectAsUser({
      method: 'DELETE',
      url: '/tasks/00000000-0000-4000-8000-000000000001',
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('TASK_NOT_FOUND');
  });

  it('deletes a task after explicit confirmation', async () => {
    const taskId = await createTestTask('Task to delete');

    const response = await injectAsUser({
      method: 'POST',
      url: '/ai/confirm-delete',
      payload: {
        taskId,
        confirm: true,
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().data.message).toBe(
      'Task deleted successfully.',
    );

    const getResponse = await injectAsUser({
      method: 'GET',
      url: `/tasks/${taskId}`,
    });

    expect(getResponse.statusCode).toBe(404);
  });

  it('rejects deletion without explicit confirmation', async () => {
    const taskId = await createTestTask('Task to keep');

    const response = await injectAsUser({
      method: 'POST',
      url: '/ai/confirm-delete',
      payload: {
        taskId,
        confirm: false,
      },
    });

    expect(response.statusCode).toBe(400);

    const getResponse = await injectAsUser({
      method: 'GET',
      url: `/tasks/${taskId}`,
    });

    expect(getResponse.statusCode).toBe(200);
  });

  it('returns 404 when confirming deletion of a nonexistent task', async () => {
    const response = await injectAsUser({
      method: 'POST',
      url: '/ai/confirm-delete',
      payload: {
        taskId: '00000000-0000-4000-8000-000000000001',
        confirm: true,
      },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('TASK_NOT_FOUND');
  });

  it('returns 429 when the AI delete confirmation rate limit is exceeded', async () => {
    let lastResponse = await injectAsUser({
      method: 'POST',
      url: '/ai/confirm-delete',
      payload: {
        taskId: '00000000-0000-4000-8000-000000000001',
        confirm: false,
      },
    });

    for (let i = 1; i < 11; i++) {
      lastResponse = await injectAsUser({
        method: 'POST',
        url: '/ai/confirm-delete',
        payload: {
          taskId: '00000000-0000-4000-8000-000000000001',
          confirm: false,
        },
      });
    }

    expect(lastResponse.statusCode).toBe(429);
    expect(lastResponse.json().error.code).toBe(
      'RATE_LIMIT_EXCEEDED',
    );
    expect(lastResponse.json().error.message).toBe(
      'Too many requests. Please try again later.',
    );
  });

  it('rejects request bodies larger than 1 MB', async () => {
    const response = await injectAsUser({
      method: 'POST',
      url: '/tasks',
      headers: {
        'content-type': 'application/json',
      },
      payload: JSON.stringify({
        title: 'Test task',
        description: 'a'.repeat(1_048_576),
      }),
    });

    expect(response.statusCode).toBe(413);
  });

  it('includes security headers in API responses', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/health',
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-frame-options']).toBe('SAMEORIGIN');
  });

  it('rejects requests to protected routes without a token', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/tasks',
    });

    expect(response.statusCode).toBe(401);
  });


  it('returns 429 when the registration rate limit is exceeded', async () => {
    for (let i = 1; i <= 5; i++) {
      const response = await app.inject({
        method: 'POST',
        url: '/auth/register',
        payload: {
          email: `rate-limit-${i}@example.com`,
          password: 'TestPassword123!',
        },
      });

      expect(response.statusCode).toBe(i <= 4 ? 201 : 429);
    }
  });

  it('returns 429 when the login rate limit is exceeded', async () => {
    let lastResponse;

    for (let i = 1; i <= 6; i++) {
      lastResponse = await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: {
          email: 'test-user@example.com',
          password: 'WrongPassword123!',
        },
      });
    }

    expect(lastResponse!.statusCode).toBe(429);
  });


  // Authentication tests

  it('registers a new user successfully', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: {
        email: 'new-user@example.com',
        password: 'NewPassword123!',
      },
    });

    expect(response.statusCode).toBe(201);
    expect(response.json().success).toBe(true);
    expect(response.json().data.user.email).toBe('new-user@example.com');
    expect(response.json().data.token).toBeDefined();
    expect(response.json().data.user.password).toBeUndefined();
  });

  it('rejects registration with an already registered email', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: {
        email: 'test-user@example.com',
        password: 'TestPassword123!',
      },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().message).toBe('Email is already registered');
  });

  it('rejects registration with invalid input', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: {
        email: 'invalid-email',
        password: '123',
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().message).toContain('body/email');
  });

  it('logs in an existing user successfully', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: {
        email: 'test-user@example.com',
        password: 'TestPassword123!',
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().success).toBe(true);
    expect(response.json().data.token).toBeDefined();
    expect(response.json().data.user.email).toBe('test-user@example.com');
  });

  it('rejects login with an incorrect password', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: {
        email: 'test-user@example.com',
        password: 'WrongPassword123!',
      },
    });

    expect(response.statusCode).toBe(401);
    expect(response.json().message).toBe('Invalid email or password');
  });

  it('returns the authenticated user from /auth/me', async () => {
    const response = await injectAsUser({
      method: 'GET',
      url: '/auth/me',
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().success).toBe(true);
    expect(response.json().data.email).toBe('test-user@example.com');
    expect(response.json().data.id).toBeDefined();
  });

  it('rejects an invalid JWT on /auth/me', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/auth/me',
      headers: {
        authorization: 'Bearer invalid-token',
      },
    });

    expect(response.statusCode).toBe(401);
  });

  it('prevents one user from accessing another user task', async () => {
    const taskId = await createTestTask('User A private task');

    const registerResponse = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: {
        email: 'user-b@example.com',
        password: 'UserBPassword123!',
      },
    });

    expect(registerResponse.statusCode).toBe(201);

    const userBToken = registerResponse.json().data.token as string;

    const response = await app.inject({
      method: 'GET',
      url: `/tasks/${taskId}`,
      headers: {
        authorization: `Bearer ${userBToken}`,
      },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('TASK_NOT_FOUND');
  });

});
