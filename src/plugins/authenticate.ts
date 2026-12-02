import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

export async function authenticate(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  try {
    await request.jwtVerify();
  } catch {
    reply.code(401).send({
      success: false,
      message: 'Unauthorized. Please log in to continue.',
    });
  }
}

export async function registerAuthDecorators(
  app: FastifyInstance,
): Promise<void> {
  app.decorate('authenticate', async function (
    request: FastifyRequest,
    reply: FastifyReply,
  ) {
    await authenticate(request, reply);
  });
}