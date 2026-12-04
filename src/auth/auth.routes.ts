
import { FastifyPluginAsync } from 'fastify';
import {
  registerSchema,
  loginSchema,
} from './auth.schemas.js';
import {
  registerUser,
  loginUser,
} from './auth.service.js';
import { authenticate } from '../plugins/authenticate.js';

const errorResponseSchema = {
  type: 'object',
  properties: {
    success: { type: 'boolean' },
    message: { type: 'string' },
    errors: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: true,
      },
    },
  },
};

const authRoutes: FastifyPluginAsync = async (app) => {
  // Register a new user
  app.post(
    '/register',
    {
      config: {
        rateLimit: {
          max: 5,
          timeWindow: '15 minutes',
        },
      },
      schema: {
        tags: ['Authentication'],
        security: [],
        summary: 'Register a new user',
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['email', 'password'],
          properties: {
            email: { type: 'string', format: 'email', maxLength: 255 },
            password: { type: 'string', minLength: 8, maxLength: 128 },
          },
        },
        response: {
          201: {
            type: 'object',
            properties: {
              success: { type: 'boolean' },
              message: { type: 'string' },
              data: {
                type: 'object',
                properties: {
                  user: {
                    type: 'object',
                    properties: {
                      id: { type: 'string' },
                      email: { type: 'string' },
                      createdAt: { type: 'string' },
                    },
                  },
                  token: { type: 'string' },
                },
              },
            },
          },
          400: errorResponseSchema,
          409: errorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const result = registerSchema.safeParse(request.body);

      if (!result.success) {
        return reply.code(400).send({
          success: false,
          message: 'Validation failed',
          errors: result.error.issues,
        });
      }

      try {
        const data = await registerUser(
          app,
          result.data.email,
          result.data.password,
        );

        return reply.code(201).send({
          success: true,
          message: 'Registration successful',
          data,
        });
      } catch (error) {
        if (
          error instanceof Error &&
          error.message === 'Email is already registered'
        ) {
          return reply.code(409).send({
            success: false,
            message: error.message,
          });
        }

        throw error;
      }
    },
  );

  // Login an existing user
  app.post(
    '/login',
    {
      config: {
        rateLimit: {
          max: 5,
          timeWindow: '15 minutes',
        },
      },
      schema: {
        tags: ['Authentication'],
        security: [],
        summary: 'Login an existing user',
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['email', 'password'],
          properties: {
            email: { type: 'string', format: 'email', maxLength: 255 },
            password: { type: 'string', minLength: 1, maxLength: 128 },
          },
        },
        response: {
          200: {
            type: 'object',
            properties: {
              success: { type: 'boolean' },
              message: { type: 'string' },
              data: {
                type: 'object',
                properties: {
                  user: {
                    type: 'object',
                    properties: {
                      id: { type: 'string' },
                      email: { type: 'string' },
                      createdAt: { type: 'string' },
                    },
                  },
                  token: { type: 'string' },
                },
              },
            },
          },
          400: errorResponseSchema,
          401: errorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const result = loginSchema.safeParse(request.body);

      if (!result.success) {
        return reply.code(400).send({
          success: false,
          message: 'Validation failed',
          errors: result.error.issues,
        });
      }

      try {
        const data = await loginUser(
          app,
          result.data.email,
          result.data.password,
        );

        return reply.code(200).send({
          success: true,
          message: 'Login successful',
          data,
        });
      } catch (error) {
        if (
          error instanceof Error &&
          error.message === 'Invalid email or password'
        ) {
          return reply.code(401).send({
            success: false,
            message: 'Invalid email or password',
          });
        }

        throw error;
      }
    },
  );

  // Get the currently authenticated user
  app.get(
    '/me',
    {
      preHandler: authenticate,
      schema: {
        tags: ['Authentication'],
        summary: 'Get the currently authenticated user',
        security: [{ bearerAuth: [] }],
        response: {
          200: {
            type: 'object',
            properties: {
              success: { type: 'boolean' },
              data: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  email: { type: 'string' },
                },
              },
            },
          },
          401: errorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      return reply.code(200).send({
        success: true,
        data: {
          id: request.user.sub,
          email: request.user.email,
        },
      });
    },
  );
};

export default authRoutes;
