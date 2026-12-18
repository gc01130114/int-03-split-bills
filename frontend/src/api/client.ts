export interface User {
  id: string;
  name: string;
  email: string;
}

export interface GroupSummary {
  id: string;
  name: string;
  members: User[];
  expenseCount: number;
  totalSpent: number;
  myBalance: number;
  createdBy: string;
  createdAt: string;
}

export interface MemberBalance {
  userId: string;
  name: string;
  email: string;
  balance: number; // integer paise
}

export interface ExpenseShareView {
  userId: string;
  userName: string;
  amount: number;
}

export interface ExpenseView {
  id: string;
  description: string;
  amount: number;
  paidBy: string;
  paidByName: string;
  shares: ExpenseShareView[];
  createdAt: string;
}

export interface SettlementView {
  id: string;
  fromUserId: string;
  fromUserName: string;
  toUserId: string;
  toUserName: string;
  amount: number;
  note: string;
  createdAt: string;
}

export interface DebtSuggestionView {
  fromUserId: string;
  fromUserName: string;
  toUserId: string;
  toUserName: string;
  amount: number;
}

export interface GroupDetailResponse {
  group: {
    id: string;
    name: string;
    members: User[];
    createdBy: string;
    createdAt: string;
  };
  balances: MemberBalance[];
  expenses: ExpenseView[];
  settlements: SettlementView[];
  suggestions: DebtSuggestionView[];
}

export class ApiError extends Error {
  public readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, '') || 'http://localhost:4000';

async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers,
    });
  } catch {
    throw new ApiError(0, 'Unable to reach server. Make sure the backend is running.');
  }

  const data = (await response.json().catch(() => ({}))) as { error?: string };

  if (!response.ok) {
    throw new ApiError(
      response.status,
      data.error || `Request failed with status ${response.status}`
    );
  }

  return data as T;
}

export const api = {
  login(email: string, password: string): Promise<{ token: string; user: User }> {
    return request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },

  listUsers(token: string): Promise<{ users: User[] }> {
    return request('/users', { method: 'GET' }, token);
  },

  listGroups(token: string): Promise<{ groups: GroupSummary[] }> {
    return request('/groups', { method: 'GET' }, token);
  },

  createGroup(
    token: string,
    payload: { name: string; memberIds: string[] }
  ): Promise<{ group: GroupSummary }> {
    return request(
      '/groups',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      token
    );
  },

  getGroupDetail(token: string, groupId: string): Promise<GroupDetailResponse> {
    return request(`/groups/${groupId}`, { method: 'GET' }, token);
  },

  addExpense(
    token: string,
    groupId: string,
    payload: { description: string; amount: number; paidBy: string }
  ): Promise<{ expense: ExpenseView }> {
    return request(
      `/groups/${groupId}/expenses`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      token
    );
  },

  addSettlement(
    token: string,
    groupId: string,
    payload: { fromUserId: string; toUserId: string; amount: number; note?: string }
  ): Promise<{ settlement: SettlementView }> {
    return request(
      `/groups/${groupId}/settlements`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      token
    );
  },
};
