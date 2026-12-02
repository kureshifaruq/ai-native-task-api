import { FastifyInstance } from 'fastify';
import {
  createUser,
  findUserByEmail,
} from '../repositories/user.repository.js';
import {
  hashPassword,
  verifyPassword,
} from './password.service.js';

export async function registerUser(
  app: FastifyInstance,
  email: string,
  password: string,
) {
  const normalizedEmail = email.trim().toLowerCase();

  const existingUser = await findUserByEmail(normalizedEmail);

  if (existingUser) {
    throw new Error('Email is already registered');
  }

  const passwordHash = await hashPassword(password);

  const user = await createUser(normalizedEmail, passwordHash);

  const token = app.jwt.sign({
    sub: user.id,
    email: user.email,
  });

  return {
    user: {
      id: user.id,
      email: user.email,
      createdAt: user.created_at,
    },
    token,
  };
}

export async function loginUser(
  app: FastifyInstance,
  email: string,
  password: string,
) {
  const normalizedEmail = email.trim().toLowerCase();

  const user = await findUserByEmail(normalizedEmail);

  if (!user) {
    throw new Error('Invalid email or password');
  }

  const isPasswordValid = await verifyPassword(
    password,
    user.password_hash,
  );

  if (!isPasswordValid) {
    throw new Error('Invalid email or password');
  }

  const token = app.jwt.sign({
    sub: user.id,
    email: user.email,
  });

  return {
    user: {
      id: user.id,
      email: user.email,
      createdAt: user.created_at,
    },
    token,
  };
}