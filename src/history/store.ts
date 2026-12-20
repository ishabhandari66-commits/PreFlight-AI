import crypto from 'crypto';
import type {
  HistoricalCorrectionPayload,
  HistoricalIssueRecord,
  IssueRunState,
} from '../shared/types';
import {
  HistoricalIssueRecordSchema,
  IssueRunStateSchema,
} from '../shared/types';

export const HISTORICAL_ENTITY_NAME = 'historical-record';

export interface StoredHistoricalEntityRow {
  record_id: string;
  issue_key: string;
  product_area: string;
  problem_category: string;
  outcome_status: string;
  provenance_type: string;
  recorded_at: string;
  payload: HistoricalIssueRecord;
}

export interface StorageBackend {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<void>;
  entitySet(entityName: string, key: string, value: StoredHistoricalEntityRow): Promise<void>;
  entityGet(entityName: string, key: string): Promise<StoredHistoricalEntityRow | undefined>;
  entityQuery(
    entityName: string,
    indexName: string,
    partition?: string[],
    limit?: number
  ): Promise<StoredHistoricalEntityRow[]>;
}

/**
 * In-memory StorageBackend for unit, integration, and end-to-end tests.
 */
export class InMemoryStorageBackend implements StorageBackend {
  private kv = new Map<string, unknown>();
  private entities = new Map<string, Map<string, StoredHistoricalEntityRow>>();

  async get(key: string): Promise<unknown> {
    return this.kv.get(key);
  }

  async set(key: string, value: unknown): Promise<void> {
    this.kv.set(key, JSON.parse(JSON.stringify(value)));
  }

  async delete(key: string): Promise<void> {
    this.kv.delete(key);
  }

  async entitySet(
    entityName: string,
    key: string,
    value: StoredHistoricalEntityRow
  ): Promise<void> {
    let bucket = this.entities.get(entityName);
    if (!bucket) {
      bucket = new Map();
      this.entities.set(entityName, bucket);
    }
    bucket.set(key, JSON.parse(JSON.stringify(value)));
  }

  async entityGet(
    entityName: string,
    key: string
  ): Promise<StoredHistoricalEntityRow | undefined> {
    const val = this.entities.get(entityName)?.get(key);
    return val ? JSON.parse(JSON.stringify(val)) : undefined;
  }

  async entityQuery(
    entityName: string,
    indexName: string,
    partition?: string[],
    limit = 25
  ): Promise<StoredHistoricalEntityRow[]> {
    const bucket = this.entities.get(entityName);
    if (!bucket) return [];

    let rows = Array.from(bucket.values());
    if (indexName === 'by-product-area' && partition?.[0]) {
      const target = partition[0].toLowerCase();
      rows = rows.filter((r) => r.product_area.toLowerCase() === target);
    } else if (indexName === 'by-category' && partition?.[0]) {
      const target = partition[0].toLowerCase();
      rows = rows.filter((r) => r.problem_category.toLowerCase() === target);
    } else if (indexName === 'by-outcome' && partition?.[0]) {
      const target = partition[0].toLowerCase();
      rows = rows.filter((r) => r.outcome_status.toLowerCase() === target);
    }

    rows.sort((a, b) => b.recorded_at.localeCompare(a.recorded_at));
    return rows.slice(0, limit).map((r) => JSON.parse(JSON.stringify(r)));
  }
}

/**
 * Production Forge KVS + Custom Entity Store backend.
 * Lazily imports @forge/kvs so tests can run cleanly outside the Forge runtime.
 */
export class ForgeKvsStorageBackend implements StorageBackend {
  private async getKvs() {
    const mod = await import('@forge/kvs');
    return mod.kvs ?? mod.default;
  }

  async get(key: string): Promise<unknown> {
    const kvs = await this.getKvs();
    return kvs.get(key);
  }

  async set(key: string, value: unknown): Promise<void> {
    const kvs = await this.getKvs();
    await kvs.set(key, value);
  }

  async delete(key: string): Promise<void> {
    const kvs = await this.getKvs();
    await kvs.delete(key);
  }

  async entitySet(
    entityName: string,
    key: string,
    value: StoredHistoricalEntityRow
  ): Promise<void> {
    const kvs = await this.getKvs();
    await kvs.entity(entityName).set(key, value);
  }

  async entityGet(
    entityName: string,
    key: string
  ): Promise<StoredHistoricalEntityRow | undefined> {
    const kvs = await this.getKvs();
    const row = await kvs.entity(entityName).get(key);
    return row as StoredHistoricalEntityRow | undefined;
  }

  async entityQuery(
    entityName: string,
    indexName: string,
    partition?: string[],
    limit = 25
  ): Promise<StoredHistoricalEntityRow[]> {
    const mod = await import('@forge/kvs');
    const kvs = mod.kvs ?? mod.default;
    const Sort = mod.Sort;

    let queryBuilder = kvs
      .entity(entityName)
      .query()
      .index(indexName, partition && partition.length > 0 ? { partition } : undefined);

    if (Sort?.DESC) {
      queryBuilder = queryBuilder.sort(Sort.DESC);
    }

    const res = await queryBuilder.limit(limit).getMany();
    return (res?.results ?? []).map(
      (item: { value: unknown }) => item.value as StoredHistoricalEntityRow
    );
  }
}

export interface FeedbackIdempotencyEntry {
  feedbackId: string;
  issueId: string;
  issueKey: string;
  createdAt: string;
}

export interface AnalysisLockEntry {
  issueId: string;
  issueKey: string;
  correlationId: string;
  status: string;
  startedAt: string;
  updatedAt: string;
}

export class PreFlightStore {
  constructor(private readonly backend: StorageBackend = new ForgeKvsStorageBackend()) {}

  private static sanitizeKey(raw: string): string {
    const clean = raw.replace(/[^a-zA-Z0-9:._-]/g, '_');
    if (clean.length <= 80) return clean;
    const hash = crypto.createHash('sha256').update(raw).digest('hex').slice(0, 16);
    return `${clean.slice(0, 60)}_${hash}`;
  }

  // ---- Feedback Intake Idempotency ----
  async getFeedbackMapping(feedbackId: string): Promise<FeedbackIdempotencyEntry | null> {
    const key = `feedback:idemp:${PreFlightStore.sanitizeKey(feedbackId)}`;
    const value = await this.backend.get(key);
    return (value as FeedbackIdempotencyEntry | undefined) ?? null;
  }

  async setFeedbackMapping(entry: FeedbackIdempotencyEntry): Promise<void> {
    const key = `feedback:idemp:${PreFlightStore.sanitizeKey(entry.feedbackId)}`;
    await this.backend.set(key, entry);
  }

  // ---- Analysis Trigger Idempotency Lock ----
  async getAnalysisLock(issueId: string): Promise<AnalysisLockEntry | null> {
    const key = `analysis:lock:${PreFlightStore.sanitizeKey(issueId)}`;
    const value = await this.backend.get(key);
    return (value as AnalysisLockEntry | undefined) ?? null;
  }

  async setAnalysisLock(entry: AnalysisLockEntry): Promise<void> {
    const key = `analysis:lock:${PreFlightStore.sanitizeKey(entry.issueId)}`;
    await this.backend.set(key, entry);
  }

  async clearAnalysisLock(issueId: string): Promise<void> {
    const key = `analysis:lock:${PreFlightStore.sanitizeKey(issueId)}`;
    await this.backend.delete(key);
  }

  // ---- Issue Run State ----
  async getIssueRunState(issueId: string): Promise<IssueRunState | null> {
    const key = `run:issue:${PreFlightStore.sanitizeKey(issueId)}`;
    const raw = await this.backend.get(key);
    if (!raw) return null;
    const parsed = IssueRunStateSchema.safeParse(raw);
    return parsed.success ? parsed.data : null;
  }

  async saveIssueRunState(state: IssueRunState): Promise<IssueRunState> {
    const validated = IssueRunStateSchema.parse(state);
    const key = `run:issue:${PreFlightStore.sanitizeKey(validated.issueId)}`;
    await this.backend.set(key, validated);
    return validated;
  }

  // ---- Abuse Control / Sliding Rate Limit ----
  async checkAndIncrementRateLimit(
    bucketId: string,
    maxRequests = 30,
    windowMs = 60_000
  ): Promise<{ allowed: boolean; remaining: number; resetAt: string }> {
    const key = `rate:intake:${PreFlightStore.sanitizeKey(bucketId)}`;
    const now = Date.now();
    const existing = (await this.backend.get(key)) as
      | { count: number; windowStart: number }
      | undefined;

    if (!existing || now - existing.windowStart >= windowMs) {
      await this.backend.set(key, { count: 1, windowStart: now });
      return {
        allowed: true,
        remaining: Math.max(0, maxRequests - 1),
        resetAt: new Date(now + windowMs).toISOString(),
      };
    }

    if (existing.count >= maxRequests) {
      return {
        allowed: false,
        remaining: 0,
        resetAt: new Date(existing.windowStart + windowMs).toISOString(),
      };
    }

    const nextCount = existing.count + 1;
    await this.backend.set(key, { count: nextCount, windowStart: existing.windowStart });
    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - nextCount),
      resetAt: new Date(existing.windowStart + windowMs).toISOString(),
    };
  }

  // ---- Historical Issue & Solution Repository (Custom Entity Store) ----
  async saveHistoricalRecord(record: HistoricalIssueRecord): Promise<HistoricalIssueRecord> {
    const validated = HistoricalIssueRecordSchema.parse(record);
    const row: StoredHistoricalEntityRow = {
      record_id: validated.recordId,
      issue_key: validated.issueKey,
      product_area: validated.productArea.toLowerCase(),
      problem_category: validated.problemCategory.toLowerCase(),
      outcome_status: validated.outcome.status.toLowerCase(),
      provenance_type: validated.provenance.provenanceType,
      recorded_at: validated.outcome.recordedAt,
      payload: validated,
    };
    await this.backend.entitySet(HISTORICAL_ENTITY_NAME, validated.recordId, row);
    return validated;
  }

  async getHistoricalRecord(recordId: string): Promise<HistoricalIssueRecord | null> {
    const row = await this.backend.entityGet(HISTORICAL_ENTITY_NAME, recordId);
    if (!row?.payload) return null;
    const parsed = HistoricalIssueRecordSchema.safeParse(row.payload);
    return parsed.success ? parsed.data : null;
  }

  async queryHistoricalCandidates(options: {
    productArea?: string;
    problemCategory?: string;
    limit?: number;
  }): Promise<HistoricalIssueRecord[]> {
    const limit = options.limit ?? 20;
    const seen = new Map<string, HistoricalIssueRecord>();

    const collect = (rows: StoredHistoricalEntityRow[]) => {
      for (const row of rows) {
        const parsed = HistoricalIssueRecordSchema.safeParse(row.payload);
        if (parsed.success && !seen.has(parsed.data.recordId)) {
          seen.set(parsed.data.recordId, parsed.data);
        }
      }
    };

    if (options.productArea) {
      const areaRows = await this.backend.entityQuery(
        HISTORICAL_ENTITY_NAME,
        'by-product-area',
        [options.productArea.toLowerCase()],
        limit
      );
      collect(areaRows);
    }

    if (options.problemCategory && seen.size < limit) {
      const catRows = await this.backend.entityQuery(
        HISTORICAL_ENTITY_NAME,
        'by-category',
        [options.problemCategory.toLowerCase()],
        limit
      );
      collect(catRows);
    }

    if (seen.size < limit) {
      const recentRows = await this.backend.entityQuery(
        HISTORICAL_ENTITY_NAME,
        'by-recorded-at',
        undefined,
        limit
      );
      collect(recentRows);
    }

    return Array.from(seen.values()).slice(0, limit);
  }

  async correctHistoricalRecord(
    payload: HistoricalCorrectionPayload,
    updatedBy: string
  ): Promise<HistoricalIssueRecord | null> {
    const existing = await this.getHistoricalRecord(payload.recordId);
    if (!existing) return null;

    const now = new Date().toISOString();
    const updated: HistoricalIssueRecord = {
      ...existing,
      updatedAt: now,
      outcome: {
        ...existing.outcome,
        status: payload.outcome,
        summary: payload.summary ?? existing.outcome.summary,
        recordedAt: now,
      },
      provenance: {
        ...existing.provenance,
        provenanceType: payload.markUnverified ? 'ai-inferred' : 'human-confirmed',
        verified: !payload.markUnverified,
        corrections: [
          ...existing.provenance.corrections,
          {
            updatedBy,
            updatedAt: now,
            previousOutcome: existing.outcome.status,
            newOutcome: payload.outcome,
            note: payload.note,
          },
        ],
      },
    };

    return this.saveHistoricalRecord(updated);
  }
}
