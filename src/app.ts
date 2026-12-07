import cors from '@fastify/cors';
import { env } from './config/env.js';
import rateLimit from '@fastify/rate-limit';
import helmet from '@fastify/helmet';
import Fastify from 'fastify';
import { z } from 'zod';
import jwt from '@fastify/jwt';
import {
  createTask,
  getTasks,
  getTaskById,
  updateTask,
  deleteTask,
} from './repositories/task.repository.js';
import {
  authenticate
} from './plugins/authenticate.js';
import authRoutes from './auth/auth.routes.js';

import { executeAITaskCommand } from './services/ai-task.service.js';
import swagger from '@fastify/swagger';
import swaggerUI from '@fastify/swagger-ui';

export async function buildApp() {
  const app = Fastify({
    logger: true,
    bodyLimit: 1_048_576, // 1 MB
  });

  await app.register(cors, {
    origin: env.CORS_ORIGIN,
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
  });

  await app.register(helmet);

  await app.register(jwt, {
    secret: env.JWT_SECRET,
    sign: {
      algorithm: 'HS256',
      expiresIn: '1h',
    },
  });

  await app.register(rateLimit, {
    max: 100,
    timeWindow: '1 minute',
  });


  if (env.NODE_ENV !== 'production') {
    await app.register(swagger, {
      openapi: {
        info: {
          title: 'AI-native Task API',
          description:
            'Task management API with AI-powered natural language commands',
          version: '1.0.0',
        },
        security: [{ bearerAuth: [] }],
        components: {
          securitySchemes: {
            bearerAuth: {
              type: 'http',
              scheme: 'bearer',
              bearerFormat: 'JWT',
              description: 'Enter your JWT access token',
            },
          },
        },
      },
    });

    await app.register(swaggerUI, {
      routePrefix: '/docs',
    });
  }

  await app.register(authRoutes, {
    prefix: '/auth',
  });

  const taskIdSchema = z.string().uuid();
  const createTaskSchema = z.object({
    title: z.string().trim().min(1).max(200),
    description: z.string().trim().max(1000).optional(),
  });


  const updateTaskSchema = z
    .object({
      title: z.string().trim().min(1).max(200).optional(),
      description: z.string().trim().max(1000).optional(),
      status: z.enum(['pending', 'in_progress', 'completed']).optional(),
    })
    .refine(
      data => Object.keys(data).length > 0,
      { message: 'At least one field must be provided' },
    );

  // Centralized error handler*
  app.setErrorHandler((error, request, reply) => {
    request.log.error(error);
    const statusCode =
      typeof error === 'object' &&
        error !== null &&
        'statusCode' in error &&
        typeof error.statusCode === 'number' &&
        Number.isInteger(error.statusCode) &&
        error.statusCode >= 400 &&
        error.statusCode <= 599
        ? error.statusCode
        : 500;

    // Fastify JSON Schema validation errors*
    const isValidationError =
      typeof error === 'object' &&
      error !== null &&
      'validation' in error &&
      Array.isArray(error.validation);

    return reply.code(statusCode).send({
      error: {
        code:
          statusCode === 429
            ? 'RATE_LIMIT_EXCEEDED'
            : statusCode >= 500
              ? 'INTERNAL_SERVER_ERROR'
              : isValidationError
                ? 'VALIDATION_ERROR'
                : 'REQUEST_ERROR',
        message:
          statusCode === 429
            ? 'Too many requests. Please try again later.'
            : statusCode >= 500
              ? 'An unexpected error occurred'
              : isValidationError
                ? 'Request body is invalid'
                : 'Request could not be processed',
      },
    });
  });


  // Health endpoint*
  app.get(
    '/health',
    {
      schema: {
        tags: ['Health'],
        security: [],
        summary: 'Check API health',
        response: {
          200: {
            type: 'object',
            properties: {
              status: { type: 'string' },
              service: { type: 'string' },
            },
          },
        },
      },
    },
    async () => ({
      status: 'ok',
      service: 'ai-native-task-api',
    }),
  );


  // Create task endpoint*
  app.post(
    '/tasks',
    {
      preHandler: authenticate,
      schema: {
        tags: ['Tasks'],
        summary: 'Create a new task',
        description: 'Creates a task and stores it in PostgreSQL.',
        body: {
          type: 'object',
          required: ['title'],
          additionalProperties: false,
          properties: {
            title: {
              type: 'string',
              minLength: 1,
              maxLength: 200,
              description: 'Title of the task',
            },
            description: {
              type: 'string',
              maxLength: 1000,
              description: 'Optional task description',
            },
          },
        },
        response: {
          201: {
            type: 'object',
            properties: {
              data: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  title: { type: 'string' },
                  description: { type: 'string' },
                  status: { type: 'string' },
                  createdAt: { type: 'string' },
                },
              },
            },
          },
          400: {
            type: 'object',
            properties: {
              error: {
                type: 'object',
                properties: {
                  code: { type: 'string' },
                  message: { type: 'string' },
                  details: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        field: { type: 'string' },
                        message: { type: 'string' },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },

    async (request, reply) => {
      const result = createTaskSchema.safeParse(request.body);
      if (!result.success) {
        return reply.code(400).send({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Request body is invalid',
            details: result.error.issues.map(issue => ({
              field: issue.path.join('.'),
              message: issue.message,
            })),
          },
        });
      }

      const task = await createTask(request.user.sub, result.data);
      return reply.code(201).send({ data: task });
    },
  );


  // Get all tasks
  app.get(
    '/tasks',
    {
      preHandler: authenticate,
      schema: {
        tags: ['Tasks'],
        summary: 'Get all tasks',
        description: 'Retrieves all tasks stored in PostgreSQL.',
        response: {
          200: {
            type: 'object',
            properties: {
              data: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string', format: 'uuid' },
                    title: { type: 'string' },
                    description: { type: 'string' },
                    status: {
                      type: 'string',
                      enum: ['pending', 'in_progress', 'completed'],
                    },
                    createdAt: { type: 'string' },
                  },
                },
              },
            },
          },
          500: {
            type: 'object',
            properties: {
              error: {
                type: 'object',
                properties: {
                  code: { type: 'string' },
                  message: { type: 'string' },
                },
              },
            },
          },
        },
      },
    },
    async request => {
      const tasks = await getTasks(request.user.sub);
      return { data: tasks };
    },
  );

  // Get task by ID
  app.get(
    '/tasks/:id',
    {
      preHandler: authenticate,
      schema: {
        tags: ['Tasks'],
        summary: 'Get task by ID',
        description: 'Retrieves a single task using its UUID.',
        params: {
          type: 'object',
          required: ['id'],
          properties: {
            id: {
              type: 'string',
              format: 'uuid',
              description: 'Unique ID of the task',
            },
          },
        },
        response: {
          200: {
            type: 'object',
            properties: {
              data: {
                type: 'object',
                properties: {
                  id: { type: 'string', format: 'uuid' },
                  title: { type: 'string' },
                  description: { type: 'string' },
                  status: {
                    type: 'string',
                    enum: ['pending', 'in_progress', 'completed'],
                  },
                  createdAt: { type: 'string' },
                },
              },
            },
          },
          400: {
            type: 'object',
            properties: {
              error: {
                type: 'object',
                properties: {
                  code: { type: 'string' },
                  message: { type: 'string' },
                },
              },
            },
          },
          404: {
            type: 'object',
            properties: {
              error: {
                type: 'object',
                properties: {
                  code: { type: 'string' },
                  message: { type: 'string' },
                },
              },
            },
          },
          500: {
            type: 'object',
            properties: {
              error: {
                type: 'object',
                properties: {
                  code: { type: 'string' },
                  message: { type: 'string' },
                },
              },
            },
          },
        },
      },
    },
    async (request, reply) => {
      const params = z.object({ id: taskIdSchema }).safeParse(request.params);

      if (!params.success) {
        return reply.code(400).send({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Task ID must be a valid UUID',
          },
        });
      }

      const task = await getTaskById(request.user.sub, params.data.id);

      if (!task) {
        return reply.code(404).send({
          error: {
            code: 'TASK_NOT_FOUND',
            message: 'Task not found',
          },
        });
      }

      return { data: task };
    },
  );

  // Update task
  app.patch(
    '/tasks/:id',
    {
      preHandler: authenticate,
      schema: {
        tags: ['Tasks'],
        summary: 'Update a task',
        description: 'Updates one or more fields of an existing task.',
        params: {
          type: 'object',
          required: ['id'],
          properties: {
            id: {
              type: 'string',
              format: 'uuid',
              description: 'Unique ID of the task',
            },
          },
        },
        body: {
          type: 'object',
          additionalProperties: false,
          properties: {
            title: {
              type: 'string',
              minLength: 1,
              maxLength: 200,
              description: 'Updated task title',
            },
            description: {
              type: 'string',
              maxLength: 1000,
              description: 'Updated task description',
            },
            status: {
              type: 'string',
              enum: ['pending', 'in_progress', 'completed'],
              description: 'Updated task status',
            },
          },
          anyOf: [
            { required: ['title'] },
            { required: ['description'] },
            { required: ['status'] },
          ],
        },
        response: {
          200: {
            type: 'object',
            properties: {
              data: {
                type: 'object',
                properties: {
                  id: { type: 'string', format: 'uuid' },
                  title: { type: 'string' },
                  description: { type: 'string' },
                  status: {
                    type: 'string',
                    enum: ['pending', 'in_progress', 'completed'],
                  },
                  createdAt: { type: 'string' },
                },
              },
            },
          },
          400: {
            type: 'object',
            properties: {
              error: {
                type: 'object',
                properties: {
                  code: { type: 'string' },
                  message: { type: 'string' },
                  details: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        field: { type: 'string' },
                        message: { type: 'string' },
                      },
                    },
                  },
                },
              },
            },
          },
          404: {
            type: 'object',
            properties: {
              error: {
                type: 'object',
                properties: {
                  code: { type: 'string' },
                  message: { type: 'string' },
                },
              },
            },
          },
          500: {
            type: 'object',
            properties: {
              error: {
                type: 'object',
                properties: {
                  code: { type: 'string' },
                  message: { type: 'string' },
                },
              },
            },
          },
        },
      },
    },
    async (request, reply) => {
      const params = z.object({ id: taskIdSchema }).safeParse(request.params);

      if (!params.success) {
        return reply.code(400).send({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Task ID must be a valid UUID',
          },
        });
      }

      const body = updateTaskSchema.safeParse(request.body);

      if (!body.success) {
        return reply.code(400).send({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Request body is invalid',
            details: body.error.issues.map(issue => ({
              field: issue.path.join('.'),
              message: issue.message,
            })),
          },
        });
      }

      const task = await updateTask(
        request.user.sub,
        params.data.id,
        body.data,
      );

      if (!task) {
        return reply.code(404).send({
          error: {
            code: 'TASK_NOT_FOUND',
            message: 'Task not found',
          },
        });
      }

      return { data: task };
    },
  );

  // Delete task
  app.delete(
    '/tasks/:id',
    {
      preHandler: authenticate,
      schema: {
        tags: ['Tasks'],
        summary: 'Delete a task',
        description: 'Permanently deletes a task using its UUID.',
        params: {
          type: 'object',
          required: ['id'],
          properties: {
            id: {
              type: 'string',
              format: 'uuid',
              description: 'Unique ID of the task to delete',
            },
          },
        },
        response: {
          204: {
            type: 'null',
            description: 'Task deleted successfully.',
          },
          400: {
            type: 'object',
            properties: {
              error: {
                type: 'object',
                properties: {
                  code: { type: 'string' },
                  message: { type: 'string' },
                },
              },
            },
          },
          404: {
            type: 'object',
            properties: {
              error: {
                type: 'object',
                properties: {
                  code: { type: 'string' },
                  message: { type: 'string' },
                },
              },
            },
          },
          500: {
            type: 'object',
            properties: {
              error: {
                type: 'object',
                properties: {
                  code: { type: 'string' },
                  message: { type: 'string' },
                },
              },
            },
          },
        },
      },
    },
    async (request, reply) => {
      const params = z.object({ id: taskIdSchema }).safeParse(request.params);

      if (!params.success) {
        return reply.code(400).send({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Task ID must be a valid UUID',
          },
        });
      }

      const deleted = await deleteTask(
        request.user.sub,
        params.data.id,
      );

      if (!deleted) {
        return reply.code(404).send({
          error: {
            code: 'TASK_NOT_FOUND',
            message: 'Task not found',
          },
        });
      }

      return reply.code(204).send();
    },
  );

  // AI assistant endpoint*

  app.post(

    '/ai/ask',

    {
      preHandler: authenticate,
      config: {
        rateLimit: {
          max: 10,
          timeWindow: '1 minute',
        },
      },

      schema: {
        tags: ['AI Assistant'],
        summary: 'Execute a natural-language task command',
        description:
          'Use natural language to create, list, update, or request deletion of tasks.',
        body: {
          type: 'object',
          required: ['prompt'],
          properties: {
            prompt: {
              type: 'string',
              description: 'Natural-language task instruction',
              default: 'Create a task to learn Docker',
            },
          },
        },
      },
    },

    async (request, reply) => {
      const schema = z.object({
        prompt: z.string().trim().min(1).max(2000),
      });

      const result = schema.safeParse(request.body);
      if (!result.success) {
        return reply.code(400).send({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'A valid prompt is required',
          },
        });
      }

      const response = await executeAITaskCommand(
        request.user.sub,
        result.data.prompt,
      );
      return reply.send({
        data: response,
      });
    },
  );

  // Confirm task deletion*
  app.post(
    '/ai/confirm-delete',
    {
      preHandler: authenticate,
      config: {
        rateLimit: {
          max: 10,
          timeWindow: '1 minute',
        },
      },
      schema: {
        tags: ['AI Assistant'],
        summary: 'Confirm task deletion',
        description:
          'Permanently delete a task after explicit confirmation.',
        body: {
          type: 'object',
          required: ['taskId', 'confirm'],
          properties: {
            taskId: {
              type: 'string',
              format: 'uuid',
              description: 'ID of the task to delete',
              default: 'bcdfed45-4ba0-4522-a522-0135ccd75be5',
            },
            confirm: {
              type: 'boolean',
              description: 'Must be true to confirm deletion',
              default: true,
            },
          },
        },
      },
    },

    async (request, reply) => {
      const schema = z.object({
        taskId: z.string().uuid(),
        confirm: z.literal(true),
      });

      const result = schema.safeParse(request.body);

      if (!result.success) {
        return reply.code(400).send({
          error: {
            code: 'VALIDATION_ERROR',
            message:
              'A valid task ID and confirmation are required',
          },
        });
      }

      const task = await getTaskById(
        request.user.sub,
        result.data.taskId,
      );

      if (!task) {
        return reply.code(404).send({
          error: {
            code: 'TASK_NOT_FOUND',
            message: 'The requested task was not found',
          },
        });
      }


      const deleted = await deleteTask(
        request.user.sub,
        result.data.taskId,
      );
      if (!deleted) {
        return reply.code(404).send({
          error: {
            code: 'TASK_NOT_FOUND',
            message: 'The requested task was not found',
          },
        });
      }

      return reply.send({
        data: {
          message: 'Task deleted successfully.',
          task: {
            id: task.id,
            title: task.title,
          },
        },
      });
    },
  );
  return app;
}
