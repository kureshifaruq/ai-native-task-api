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

const authRoutes: FastifyPluginAsync = async (app) => {
  // Register a new user
  app.post('/register', async (request, reply) => {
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
  });

  // Login an existing user
  app.post('/login', async (request, reply) => {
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
  });

  // Get the currently authenticated user
  app.get(
    '/me',
    {
      preHandler: authenticate,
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