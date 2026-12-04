import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

export async function authenticate(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  try {
    await request.jwtVerify();
  } catch {
    return reply.code(401).send({
      success: false,
      message: 'Unauthorized. Please log in to continue.',
    });
  }
}