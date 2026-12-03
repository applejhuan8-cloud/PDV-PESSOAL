import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        details: err.details,
      },
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Dados de entrada inválidos.',
        details: err.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      },
    });
    return;
  }

  // Handle PostgreSQL constraint errors surfaced by PGLite/Drizzle
  if (typeof err === 'object' && err !== null && 'code' in err) {
    const pgErr = err as { code?: string; message?: string; detail?: string };
    if (pgErr.code === '23505') {
      res.status(409).json({
        error: {
          code: 'CONFLICT',
          message: 'Registro duplicado: um valor único informado já existe.',
          details: pgErr.detail ?? pgErr.message,
        },
      });
      return;
    }
    if (pgErr.code === '23503') {
      res.status(400).json({
        error: {
          code: 'FOREIGN_KEY_VIOLATION',
          message: 'Referência inválida entre registros.',
          details: pgErr.detail ?? pgErr.message,
        },
      });
      return;
    }
    if (pgErr.code === '23514') {
      res.status(400).json({
        error: {
          code: 'CHECK_VIOLATION',
          message: 'Operação viola uma restrição de integridade do banco de dados.',
          details: pgErr.detail ?? pgErr.message,
        },
      });
      return;
    }
  }

  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json({
      error: {
        code: 'INVALID_JSON',
        message: 'Corpo JSON inválido na requisição.',
      },
    });
    return;
  }

  const message =
    err instanceof Error ? err.message : 'Erro interno inesperado no servidor.';
  console.error('[PDV API Error]', err);
  res.status(500).json({
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message,
    },
  });
}
