import { NSDatabase } from '@sqltools/types';

// One request may contain multiple result tabs. Preserve each result by its own ID.
const retainedQueryResults = new Map<string, Map<string, Map<string, NSDatabase.IResult>>>();
export function retainResults(connId: string, requestId: string, results: NSDatabase.IResult): NSDatabase.IResult {
  let conn = retainedQueryResults.get(connId);
  if (!conn) { conn = new Map(); retainedQueryResults.set(connId, conn); }
  let request = conn.get(requestId);
  if (!request) { request = new Map(); conn.set(requestId, request); }
  request.set(results.resultId, results);
  return results;
}
export function releaseConnectionResults(connId: string) { retainedQueryResults.delete(connId); }
export function releaseResults(connId: string, requestId: string) { retainedQueryResults.get(connId)?.delete(requestId); }
export function getRetainedResults(connId: string, requestId: string, resultId?: string) {
  const results = retainedQueryResults.get(connId)?.get(requestId);
  if (resultId) return results?.get(resultId);
  return results ? Array.from(results.values()).pop() : undefined;
}
