import { apiRequest } from './api';

export type TicketStatus = 'open' | 'in_progress' | 'waiting_customer' | 'resolved' | 'closed';
export type TicketPriority = 'low' | 'normal' | 'high' | 'urgent';
export type Attachment = { name: string; url: string };

export const STATUS_LABELS: Record<TicketStatus, string> = {
  open: 'New',
  in_progress: 'In progress',
  waiting_customer: 'Waiting on you',
  resolved: 'Resolved',
  closed: 'Closed',
};

export const CATEGORY_LABELS: Record<string, string> = {
  general: 'General question',
  billing: 'Billing & subscription',
  pos: 'POS',
  kds: 'Kitchen display (KDS)',
  menu: 'Menu',
  orders: 'Orders',
  payments: 'Payments',
  inventory: 'Inventory',
  integrations: 'Integrations',
  account: 'Account & login',
  bug: 'Something is broken',
  feature_request: 'Feature request',
};

export type SupportTicket = {
  id: string;
  ref: string;
  seq: number;
  subject: string;
  category: string;
  priority: TicketPriority;
  status: TicketStatus;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  satisfaction: number | null;
  replyCount: number;
  isMine: boolean;
};

export type SupportTicketDetail = {
  id: string;
  ref: string;
  subject: string;
  description: string;
  category: string;
  priority: TicketPriority;
  status: TicketStatus;
  channel: string;
  requesterName: string | null;
  requesterEmail: string | null;
  assigneeName: string | null;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  satisfaction: number | null;
  satisfactionComment: string | null;
  isMine: boolean;
  comments: {
    id: string;
    body: string;
    attachments: Attachment[] | null;
    createdAt: string;
    fromCustomer: boolean;
    authorName: string;
  }[];
};

export type SupportArticle = {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  body: string;
  category: string;
  published: boolean;
  viewCount: number;
  updatedAt: string;
};

export type SupportArticleSummary = Pick<SupportArticle, 'id' | 'slug' | 'title' | 'summary' | 'category' | 'updatedAt'>;

function qs(params: Record<string, string | number | boolean | undefined | null>) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '' || v === false) continue;
    sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

function json(method: string, body?: unknown): RequestInit {
  return { method, body: body === undefined ? '{}' : JSON.stringify(body) };
}

export const supportApi = {
  tickets: (f: { status?: 'open' | 'closed'; q?: string; mine?: boolean } = {}) =>
    apiRequest<SupportTicket[]>(`/support/tickets${qs(f)}`),
  ticket: (id: string) => apiRequest<SupportTicketDetail>(`/support/tickets/${id}`),
  create: (b: {
    subject: string;
    description: string;
    category?: string;
    priority?: 'low' | 'normal' | 'high';
    requesterPhone?: string;
  }) => apiRequest<SupportTicketDetail>('/support/tickets', json('POST', b)),
  comment: (id: string, b: { body: string; attachments?: Attachment[] }) =>
    apiRequest<SupportTicketDetail>(`/support/tickets/${id}/comments`, json('POST', b)),
  setStatus: (id: string, action: 'close' | 'reopen', reason?: string) =>
    apiRequest<SupportTicketDetail>(`/support/tickets/${id}/status`, json('POST', { action, reason })),
  rate: (id: string, rating: number, comment?: string) =>
    apiRequest<SupportTicketDetail>(`/support/tickets/${id}/rating`, json('POST', { rating, comment })),
  articles: (f: { q?: string; category?: string } = {}) =>
    apiRequest<SupportArticleSummary[]>(`/support/articles${qs(f)}`),
  article: (slug: string) => apiRequest<SupportArticle>(`/support/articles/${slug}`),
};

/** Splits "name | https://url" lines into attachment objects. */
export function parseAttachmentLines(text: string): Attachment[] {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const [a, b] = line.split('|').map((s) => s.trim());
      const url = b ?? a;
      const name = b ? a : url.replace(/^https?:\/\//, '').slice(0, 80);
      return { name, url };
    })
    .filter((x) => /^https?:\/\//i.test(x.url));
}
