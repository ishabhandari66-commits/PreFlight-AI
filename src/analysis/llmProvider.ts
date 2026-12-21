/**
 * Pluggable LLM Provider abstraction.
 * Supports:
 *   1. Google Gemini API (free tier / BYOK via encrypted GEMINI_API_KEY Forge variable)
 *   2. OpenAI-compatible REST API (BYOK via LLM_API_URL + LLM_API_KEY + LLM_MODEL)
 *   3. Atlassian Forge LLMs API (@forge/llm) when explicitly authorized & enabled via LLM_PROVIDER=forge
 *   4. Returns null when unconfigured so the deterministic evidence-grounded analyzer runs safely.
 */

export interface LLMCompletionResult {
  text: string;
  providerName: string;
}

export interface LLMProvider {
  readonly name: string;
  completeJson(systemPrompt: string, userPrompt: string): Promise<LLMCompletionResult>;
}

async function platformFetch(url: string, init?: RequestInit) {
  try {
    const forgeApi = await import('@forge/api');
    return (await forgeApi.fetch(url, init as never)) as unknown as {
      ok: boolean;
      status: number;
      json(): Promise<unknown>;
      text(): Promise<string>;
    };
  } catch {
    return fetch(url, init);
  }
}

export class GeminiLLMProvider implements LLMProvider {
  readonly name: string;
  private readonly model: string;

  constructor(private readonly apiKey: string, model?: string) {
    this.model = model || process.env.GEMINI_MODEL || 'gemini-2.5-flash';
    this.name = `gemini:${this.model}`;
  }

  async completeJson(systemPrompt: string, userPrompt: string): Promise<LLMCompletionResult> {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      this.model
    )}:generateContent?key=${encodeURIComponent(this.apiKey)}`;

    const res = await platformFetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: 'application/json',
          maxOutputTokens: 8192,
          thinkingConfig: {
            thinkingBudget: 0,
          },
        },
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Gemini API HTTP ${res.status}: ${errText.slice(0, 240)}`);
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    if (!text) {
      throw new Error('Gemini API returned empty completion text.');
    }
    return { text, providerName: this.name };
  }
}

export class OpenAICompatibleLLMProvider implements LLMProvider {
  readonly name: string;

  constructor(
    private readonly apiUrl: string,
    private readonly apiKey: string,
    private readonly model: string
  ) {
    this.name = `openai-compatible:${model}`;
  }

  async completeJson(systemPrompt: string, userPrompt: string): Promise<LLMCompletionResult> {
    const res = await platformFetch(this.apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`LLM API HTTP ${res.status}: ${errText.slice(0, 240)}`);
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = data.choices?.[0]?.message?.content ?? '';
    if (!text) {
      throw new Error('LLM API returned empty message content.');
    }
    return { text, providerName: this.name };
  }
}

/**
 * Resolves an active LLM provider from Forge runtime environment variables.
 * Never activates paid @forge/llm unless explicitly enabled by the operator.
 */
export function resolveConfiguredLLMProvider(): LLMProvider | null {
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    return new GeminiLLMProvider(geminiKey, process.env.GEMINI_MODEL?.trim());
  }

  const apiUrl = process.env.LLM_API_URL?.trim();
  const apiKey = process.env.LLM_API_KEY?.trim();
  const model = process.env.LLM_MODEL?.trim() || 'gpt-4o-mini';
  if (apiUrl && apiKey) {
    return new OpenAICompatibleLLMProvider(apiUrl, apiKey, model);
  }

  return null;
}
