import { pool } from '../config/database.js';

export interface User {
  id: string;
  email: string;
  password_hash: string;
  created_at: Date;
  updated_at: Date;
}

export async function createUser(
  email: string,
  passwordHash: string,
): Promise<User> {
  const result = await pool.query<User>(
    `INSERT INTO users (id, email, password_hash)
     VALUES (gen_random_uuid(), $1, $2)
     RETURNING id, email, password_hash, created_at, updated_at`,
    [email, passwordHash],
  );

  return result.rows[0];
}

export async function findUserByEmail(
  email: string,
): Promise<User | null> {
  const result = await pool.query<User>(
    `SELECT id, email, password_hash, created_at, updated_at
     FROM users
     WHERE LOWER(email) = LOWER($1)
     LIMIT 1`,
    [email],
  );

  return result.rows[0] ?? null;
}

export async function findUserById(
  id: string,
): Promise<User | null> {
  const result = await pool.query<User>(
    `SELECT id, email, password_hash, created_at, updated_at
     FROM users
     WHERE id = $1
     LIMIT 1`,
    [id],
  );

  return result.rows[0] ?? null;
}