// Krikbuzz Live — frontend API client for the edge functions.

export interface User {
  id: string;
  email: string;
  display_name: string;
  role: 'fan' | 'admin';
}

export interface Match {
  id: string;
  name: string;
  team_a: string;
  team_b: string;
  total_overs: number;
  status: 'scheduled' | 'live' | 'completed';
  current_innings_no: number;
  simulator_enabled: boolean;
}

export interface Innings {
  innings_no: number;
  batting_team: string;
  bowling_team: string;
  runs: number;
  wickets: number;
  legal_balls: number;
  extras: number;
  status: 'live' | 'completed';
}

export interface Ball {
  seq: number;
  innings_no: number;
  over_no: number;
  ball_in_over: number | null;
  delivery_type: 'legal' | 'wide' | 'no_ball' | 'bye' | 'leg_bye';
  runs_off_bat: number;
  extra_runs: number;
  extra_type: string | null;
  is_wicket: boolean;
  wicket_type: string | null;
  batter: string;
  bowler: string;
  commentary: string | null;
  scoreboard: {
    runs: number;
    wickets: number;
    overs: number;
    run_rate: number;
    batting_team: string;
  };
  created_at: string;
}

export interface LeaderboardRow {
  user_id: string;
  display_name: string;
  total_points: number;
  correct_overs: number;
  overs_predicted: number;
}

export interface ChatMessage {
  id: number;
  author_name: string;
  message: string;
  created_at: string;
}

const TOKEN_KEY = 'krikbuzz_token';
const USER_KEY = 'krikbuzz_user';

function baseUrl(): string {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  if (!url) throw new Error('API URL not configured');
  return `${url.replace(/\/+$/, '')}/functions/v1`;
}

function anonKey(): string {
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
  if (!key) throw new Error('API key not configured');
  return key;
}

// ---------- auth token ----------

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function getStoredUser(): User | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

export function storeSession(token: string, user: User): void {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearSession(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

// ---------- request helper ----------

async function request<T>(
  path: string,
  options: { method?: string; body?: unknown } = {}
): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    apikey: anonKey(),
    // Server verifies the user JWT here when signed in; falls back to the anon
    // key (which is never a valid user JWT) for public endpoints.
    Authorization: `Bearer ${token ?? anonKey()}`,
  };

  const res = await fetch(`${baseUrl()}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    /* empty body */
  }

  if (!res.ok) {
    const message =
      data && typeof data === 'object' && 'error' in data
        ? String((data as { error: unknown }).error)
        : `Request failed (${res.status})`;
    throw new Error(message);
  }
  return data as T;
}

// ---------- auth ----------

export async function signUp(email: string, password: string, displayName: string): Promise<{ token: string; user: User }> {
  return request('/auth/signup', { method: 'POST', body: { email, password, display_name: displayName } });
}

export async function logIn(email: string, password: string): Promise<{ token: string; user: User }> {
  return request('/auth/login', { method: 'POST', body: { email, password } });
}

// ---------- matches ----------

export async function getMatches(): Promise<Match[]> {
  const data = await request<{ matches: Match[] }>('/api/matches');
  return data.matches;
}

export async function getMatch(id: string): Promise<{ match: Match; innings: Innings[] }> {
  return request(`/api/matches/${encodeURIComponent(id)}`);
}

export async function getBalls(matchId: string, since: number): Promise<{ balls: Ball[] }> {
  return request(`/api/matches/${encodeURIComponent(matchId)}/balls?since=${since}`);
}

// ---------- predictions ----------

export async function submitPrediction(
  matchId: string,
  payload: { innings: number; over: number; bucket: '0-5' | '6-10' | '11+' }
): Promise<{ ok: boolean }> {
  return request(`/api/matches/${encodeURIComponent(matchId)}/predictions`, {
    method: 'POST',
    body: payload,
  });
}

export async function getLeaderboard(matchId: string): Promise<LeaderboardRow[]> {
  const data = await request<{ leaderboard: LeaderboardRow[] }>(
    `/api/matches/${encodeURIComponent(matchId)}/leaderboard`
  );
  return data.leaderboard;
}

// ---------- chat ----------

export async function getChat(matchId: string): Promise<ChatMessage[]> {
  const data = await request<{ messages: ChatMessage[] }>(
    `/api/matches/${encodeURIComponent(matchId)}/chat`
  );
  return data.messages;
}

export async function sendChat(matchId: string, text: string): Promise<ChatMessage> {
  const data = await request<{ message: ChatMessage }>(
    `/api/matches/${encodeURIComponent(matchId)}/chat`,
    { method: 'POST', body: { text } }
  );
  return data.message;
}

// ---------- ask ----------

export async function askQuestion(matchId: string, question: string): Promise<string> {
  const data = await request<{ answer: string }>(
    `/api/matches/${encodeURIComponent(matchId)}/ask`,
    { method: 'POST', body: { question } }
  );
  return data.answer;
}

// ---------- live real matches ----------

export interface RealMatch {
  id: string;
  name: string;
  team_a: string;
  team_b: string;
  status: 'scheduled' | 'live' | 'completed';
  starts_at: string | null;
  live_scores: {
    payload: {
      runs: number | null;
      wickets: number | null;
      overs: string;
      run_rate: string | null;
      status: string;
      state: string;
      teams: { a: string; b: string; a_short: string; b_short: string };
      format: string;
      description: string;
      series: string;
    };
    commentary: string[];
    external_updated_at: string | null;
  } | null;
}

export async function getRealMatches(): Promise<RealMatch[]> {
  const data = await request<{ matches: RealMatch[] }>('/api/live');
  return data.matches;
}

// ---------- live feed (SSE) ----------

export function openLiveFeed(
  matchId: string,
  since: number,
  onBall: (ball: Ball) => void,
  onError?: () => void
): () => void {
  const url = `${baseUrl()}/ws?matchId=${encodeURIComponent(matchId)}&since=${since}`;
  const es = new EventSource(url);
  es.addEventListener('ball', (ev) => {
    try {
      onBall(JSON.parse((ev as MessageEvent).data) as Ball);
    } catch {
      /* malformed event */
    }
  });
  es.onerror = () => onError?.();
  return () => es.close();
}
