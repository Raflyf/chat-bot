export interface AuthStateResponse {
  success: boolean;
  is_locked?: boolean;
  has_active_otp?: boolean;
  target_email_masked?: string;
  remaining_attempts?: number;
  message?: string;
}

export interface KeyDetailItem {
  suffix: string;
  used: number;
  cap: number;
  remaining: number | null;
  percent: number;
  tokensUsed?: number;
  tokenCap?: number;
  tokenPercent?: number;
  bindingPercent?: number;
  bindingMetric?: 'requests' | 'tokens';
  status: 'healthy' | 'warning' | 'capped';
  satuanToken?: 'token' | 'neuron';
  neuronUsed?: number;
  balasanTersisa?: number;
  isLiveSynced?: boolean;
  isRealTokenData?: boolean;
  limitIsLive?: boolean;
  officialLimitLabel?: string;
  liveUserName?: string;
  liveUserEmail?: string;
  liveUsageUsd?: number;
  liveDailyUsageUsd?: number;
  liveRemainingTokens?: number | null;
  cooldownAlasan?: string | null;
  cooldownSampai?: string | null;
}

export interface ProviderPoolItem {
  kind: string;
  displayName: string;
  primaryModel?: string;
  backupModel?: string;
  tokenLimitLabel?: string;
  resetCycle?: string;
  keyCount: number;
  capPerKey: number;
  totalCap: number;
  usedToday?: number;
  usedTodayDaily?: number;
  usedPeriod?: number;
  percent: number;
  totalTokenCap?: number;
  totalTokensUsed?: number;
  satuanToken?: 'token' | 'neuron';
  cappedKeys?: number;
  tokenPercent?: number;
  isLiveSynced?: boolean;
  lastUsedAt?: string | null;
  keys: KeyDetailItem[];
}

export interface ModelCatalogItem {
  id: string;
  model: string;
  provider: string;
  tier: number;
  capabilities: string[];
  desc: string;
}

export interface StatsResponse {
  ok: boolean;
  botName?: string;
  serverTime: string;
  range: string;
  rangeLabel: string;
  platform: string;
  isDatabaseConnected?: boolean;
  version?: string;
  activeModel?: string | null;
  recentModels?: string[];
  modelsBreakdown?: Array<{ name: string; count: number }>;
  modelCatalog?: ModelCatalogItem[];
  pools?: ProviderPoolItem[];
  providers?: ProviderPoolItem[];
  mediaCounts?: {
    voice?: number;
    document?: number;
    image?: number;
    sticker?: number;
    video?: number;
    text?: number;
  };
  webSearch?: {
    unlimited?: boolean;
    keysTotal?: number;
    keysAvailable?: number;
    keysCoolingDown?: number;
    capPerKey?: number;
    capTotal?: number;
    usedToday?: number;
    usedPercent?: number;
    remainingToday?: number;
    usedSource?: string;
    nextRecoveryAt?: string;
    note?: string;
  };
  summary: {
    totalMessagesAllTime?: number;
    totalMessagesPeriod?: number;
    totalMessagesToday?: number;
    whatsappPeriod?: number;
    whatsappToday?: number;
    telegramPeriod?: number;
    telegramToday?: number;
    totalKeys?: number;
    totalCallsPeriod?: number;
    totalCallsToday?: number;
    totalTokensPeriod?: number;
    totalTokensToday?: number;
    whatsappMonthlySessions?: {
      used: number;
      limit: number;
      remaining: number;
      percent: number;
      monthLabel: string;
      uniqueUsers?: number;
    };
  };
}

export interface VpsKeepaliveView {
  enabled: boolean;
  enabledUpdatedAt: number | null;
  enabledUpdatedBy: string | null;
  lastPingAt: number | null;
  lastPingOk: boolean | null;
  lastPingHttpStatus: number | null;
  lastPingMessage: string | null;
  pingCount: number;
  consecutiveFailures: number;
  activeLease: boolean;
  leaseRemainingSecs: number | null;
  idleElapsedSecs: number | null;
  idleRemainingBeforePauseSecs: number | null;
  nextPingInSecs: number | null;
  intervalSecs: number;
  leaseTtlSecs: number;
  idleWindowSecs: number;
}

export interface VpsEventItem {
  ts: number;
  source: string;
  message: string;
}

export interface VpsSnapshotView {
  instaboxConfigured: boolean;
  aiEndpointConfigured?: boolean;
  liveFetchError?: boolean;
  vpsState: string;
  vpsAvailability: 'running' | 'down' | 'transient' | 'unknown';
  machineName?: string | null;
  machineId?: string | null;
  runtimeRemainingMinutes?: number | null;
  autoResumeEnabled: boolean;
  cooldownUntilEpoch: number | null;
  cooldownRemainingSecs?: number;
  keepalive?: VpsKeepaliveView;
  webChecksCount?: number;
  recentEvents?: VpsEventItem[];
  serverTimeEpoch: number;
  installerReleaseUrl?: string;
  desktopOnline?: boolean;
  failoverActiveNow?: boolean;
  desktop?: {
    appVersion?: string;
    appPid?: number;
    childNodePid: number;
    appPrivateKb: number;
    appWorkingKb: number;
    nodePrivateKb: number;
    uptimeSecs: number;
    totalChecks: number;
    failoverCount: number;
    autoStartEnabled: boolean;
    trayRegistered: boolean;
  } | null;
}

export interface DatasetPairItem {
  id: number;
  platform: string;
  chatIdMasked: string;
  chatId: string;
  isGroup?: boolean;
  chatScope?: 'group' | 'private';
  userPrompt: string;
  botReply: string;
  via: string;
  createdAt: string;
  dateStr?: string;
  timeStr?: string;
  fullLocalStr?: string;
  promptTokens: number;
  completionTokens: number;
  contextTokens: number;
  totalTokens: number;
  isRealUsage?: boolean;
}

export type Mem0Transport = 'direct' | 'bridge';

export interface Mem0MemoryItem {
  id: string;
  memory: string;
  hash?: string | null;
  user_id?: string | null;
  agent_id?: string | null;
  run_id?: string | null;
  actor_id?: string | null;
  role?: string | null;
  attributed_to?: string | null;
  score?: number | null;
  created_at?: string | null;
  updated_at?: string | null;
  metadata?: Record<string, unknown> | null;
}

export interface Mem0FacetItem {
  id: string;
  count: number;
}

export interface Mem0HistoryItem {
  id: string;
  memory_id: string;
  old_memory?: string | null;
  new_memory?: string | null;
  event: string;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface Mem0ServerInfo {
  status: string;
  online: boolean;
  backend: string;
  version: string | null;
  keys: number;
  models: string[];
  collection: string | null;
  embedder: string | null;
  embeddingDims: number | null;
}

export interface Mem0OverviewPayload {
  ok: boolean;
  via?: Mem0Transport;
  server: Mem0ServerInfo;
  stats: {
    total: number;
    sampled?: number;
    users: Mem0FacetItem[];
    agents: Mem0FacetItem[];
    runs: Mem0FacetItem[];
    latest_at?: string | null;
  };
  history: Mem0HistoryItem[];
}

export interface Mem0ListPayload {
  ok: boolean;
  via?: Mem0Transport;
  mode: 'list' | 'search';
  query?: string | null;
  count: number;
  total: number;
  memories: Mem0MemoryItem[];
}
