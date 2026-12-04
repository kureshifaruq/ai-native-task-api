
import { z } from 'zod';

const envSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),

    PORT: z.coerce.number().int().min(1).max(65535).default(3000),

    CORS_ORIGIN: z.string().url(),

    JWT_SECRET: z
      .string()
      .regex(
        /^[a-fA-F0-9]{128}$/,
        'JWT_SECRET must be a 64-byte hexadecimal secret',
      ),

    DB_HOST: z.string().min(1),
    DB_PORT: z.coerce.number().int().min(1).max(65535).default(5432),
    DB_NAME: z.string().min(1),
    DB_USER: z.string().min(1),
    DB_PASSWORD: z.string().min(1),
    DB_MAX_CONNECTIONS: z.coerce.number().int().positive().default(10),

    GEMINI_API_KEY: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    if (
      data.NODE_ENV === 'production' &&
      !data.CORS_ORIGIN.startsWith('https://')
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['CORS_ORIGIN'],
        message: 'Production CORS_ORIGIN must use HTTPS',
      });
    }
  });

const result = envSchema.safeParse(process.env);

if (!result.success) {
  console.error('Invalid environment configuration:');
  console.error(z.treeifyError(result.error));
  throw new Error('Application environment validation failed');
}

export const env = result.data;
