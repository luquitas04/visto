import { Controller, Get, HttpStatus, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DocumentBuilder, type OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import { INVALID_SESSION_MESSAGE } from '../guards/jwt-auth.guard.js';
import { SERVICE_TIMEOUT_MESSAGE } from '../../rpc/rpc.constants.js';
import { ApiErrorResponses } from './api-error-responses.decorator.js';

@Controller('samples')
class SampleController {
  @Get('defaults')
  @ApiErrorResponses(HttpStatus.UNAUTHORIZED, HttpStatus.SERVICE_UNAVAILABLE)
  getWithDefaults(): void {}

  @Get('custom')
  @ApiErrorResponses(
    { status: HttpStatus.CONFLICT, description: 'Ya existe.', message: 'Ya existe una cuenta.' },
    { status: HttpStatus.NOT_FOUND, description: 'No está.' },
  )
  getWithCustom(): void {}
}

type ResponseObject = {
  description: string;
  content: { 'application/json': { schema: { $ref: string }; example: unknown } };
};

function getResponses(document: OpenAPIObject, path: string): Record<string, ResponseObject> {
  const operation = document.paths[path]?.get as { responses: Record<string, ResponseObject> };
  return operation.responses;
}

describe('ApiErrorResponses', () => {
  let app: INestApplication;
  let document: OpenAPIObject;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ controllers: [SampleController] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
  });

  afterAll(async () => {
    await app.close();
  });

  it('documents each status with the shared error schema and default texts', () => {
    const responses = getResponses(document, '/samples/defaults');
    expect(Object.keys(responses)).toEqual(expect.arrayContaining(['401', '503']));
    expect(responses['401']).toEqual({
      description: 'Sesión inválida o vencida.',
      content: {
        'application/json': {
          schema: { $ref: '#/components/schemas/ErrorResponseDto' },
          example: { statusCode: 401, message: INVALID_SESSION_MESSAGE, error: 'Unauthorized' },
        },
      },
    });
    expect(responses['503']?.content['application/json'].example).toEqual({
      statusCode: 503,
      message: SERVICE_TIMEOUT_MESSAGE,
      error: 'Service Unavailable',
    });
  });

  it('uses the custom description and message when given', () => {
    const responses = getResponses(document, '/samples/custom');
    expect(responses['409']?.description).toBe('Ya existe.');
    expect(responses['409']?.content['application/json'].example).toEqual({
      statusCode: 409,
      message: 'Ya existe una cuenta.',
      error: 'Conflict',
    });
  });

  it('uses the custom description as the example message when no message is given', () => {
    const responses = getResponses(document, '/samples/custom');
    expect(responses['404']?.content['application/json'].example).toEqual({
      statusCode: 404,
      message: 'No está.',
      error: 'Not Found',
    });
  });

  it('registers the error schema in the document components', () => {
    expect(document.components?.schemas?.ErrorResponseDto).toMatchObject({
      required: ['statusCode', 'message', 'error'],
    });
  });
});
