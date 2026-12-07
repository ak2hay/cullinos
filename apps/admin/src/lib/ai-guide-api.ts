import { apiRequest } from './api';

export type AiPendingAction = {
  actionId: string;
  approvalId: string;
  summary: string;
  risk: string;
  toolName: string;
  before?: unknown;
  after?: unknown;
  expiresAt: string;
};

export type AiChatResponse = {
  conversationId: string;
  reply: string;
  pendingAction: AiPendingAction | null;
  sources: Array<{ title: string; module: string; sourceUri?: string | null }>;
  correlationId: string;
};

export type AiProgressResponse = {
  roleHint: string;
  lessons: Array<{
    id: string;
    title: string;
    objective: string;
    routeHint?: string;
    steps: string[];
    status: string;
    completedAt: string | null;
  }>;
};

export function aiChat(body: {
  message: string;
  conversationId?: string;
  channel?: string;
  language?: string;
  route?: string;
  module?: string;
}) {
  return apiRequest<AiChatResponse>('/ai/chat', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function aiApprove(actionId: string) {
  return apiRequest<{ status: string; actionId: string; result?: unknown }>(
    `/ai/actions/${actionId}/approve`,
    { method: 'POST', body: '{}' },
  );
}

export function aiReject(actionId: string) {
  return apiRequest<{ status: string; actionId: string }>(`/ai/actions/${actionId}/reject`, {
    method: 'POST',
    body: '{}',
  });
}

export function aiProgress() {
  return apiRequest<AiProgressResponse>('/ai/progress');
}

export function aiCompleteLesson(lessonId: string) {
  return apiRequest(`/ai/progress/${lessonId}/complete`, {
    method: 'POST',
    body: JSON.stringify({ evidence: { confirmedByUser: true } }),
  });
}

export function aiFeedback(body: { conversationId?: string; helpful: boolean; comment?: string }) {
  return apiRequest('/ai/feedback', { method: 'POST', body: JSON.stringify(body) });
}
