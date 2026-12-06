import type { ZodError } from 'zod';

export function firstZodIssueMessage(error: ZodError): string {
  const issue = error.issues[0];
  if (!issue) return 'Invalid value';
  const path = issue.path.join('.');
  return path ? `${path}: ${issue.message}` : issue.message;
}
