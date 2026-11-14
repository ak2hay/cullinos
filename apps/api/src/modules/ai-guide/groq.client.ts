import { Injectable, Logger, ServiceUnavailableException } from "@nestjs/common";
import { PlatformConfigService } from "../platform-config/platform-config.service";

export type GroqChatMessage = {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_call_id?: string;
  tool_calls?: GroqToolCall[];
  name?: string;
};

export type GroqToolCall = {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
};

export type GroqToolDef = {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
};

export type GroqChatCompletion = {
  id: string;
  model: string;
  choices: Array<{
    message: {
      role: string;
      content: string | null;
      tool_calls?: GroqToolCall[];
    };
    finish_reason: string | null;
  }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
};

@Injectable()
export class GroqClient {
  private readonly logger = new Logger(GroqClient.name);

  constructor(private readonly platformConfig: PlatformConfigService) {}

  async getConfig() {
    const [apiKey, baseUrl, model, fastModel, voiceEnabled] = await Promise.all([
      this.platformConfig.getAsync("GROQ_API_KEY"),
      this.platformConfig.getAsync("GROQ_BASE_URL"),
      this.platformConfig.getAsync("GROQ_MODEL"),
      this.platformConfig.getAsync("GROQ_FAST_MODEL"),
      this.platformConfig.getAsync("AI_ENABLE_VOICE"),
    ]);
    return {
      apiKey: apiKey?.trim() || "",
      baseUrl: (baseUrl?.trim() || "https://api.groq.com/openai/v1").replace(/\/$/, ""),
      model: model?.trim() || "openai/gpt-oss-120b",
      fastModel: fastModel?.trim() || "openai/gpt-oss-20b",
      voiceEnabled: voiceEnabled === "true",
    };
  }

  async health(): Promise<{ ok: boolean; model?: string; error?: string }> {
    try {
      const cfg = await this.getConfig();
      if (!cfg.apiKey) return { ok: false, error: "GROQ_API_KEY not configured" };
      const res = await fetch(`${cfg.baseUrl}/models`, {
        headers: { Authorization: `Bearer ${cfg.apiKey}` },
        signal: AbortSignal.timeout(8_000),
      });
      if (!res.ok) return { ok: false, error: `Groq models HTTP ${res.status}` };
      return { ok: true, model: cfg.model };
    } catch (err) {
      const message = err instanceof Error ? err.message : "Groq unreachable";
      return { ok: false, error: message };
    }
  }

  async chat(input: {
    messages: GroqChatMessage[];
    tools?: GroqToolDef[];
    model?: string;
    temperature?: number;
  }): Promise<GroqChatCompletion> {
    const cfg = await this.getConfig();
    if (!cfg.apiKey) {
      throw new ServiceUnavailableException(
        "AI Guide is unavailable: GROQ_API_KEY is not configured.",
      );
    }
    const body: Record<string, unknown> = {
      model: input.model || cfg.model,
      messages: input.messages,
      temperature: input.temperature ?? 0.2,
    };
    if (input.tools?.length) {
      body.tools = input.tools;
      body.tool_choice = "auto";
    }
    let res: Response;
    try {
      res = await fetch(`${cfg.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${cfg.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(60_000),
      });
    } catch (err) {
      this.logger.warn(`Groq chat failed: ${err instanceof Error ? err.message : "unknown"}`);
      throw new ServiceUnavailableException(
        "AI Guide is temporarily unavailable. You can keep using Cullinos without it.",
      );
    }
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      this.logger.warn(`Groq chat HTTP ${res.status}: ${text.slice(0, 200)}`);
      throw new ServiceUnavailableException(
        "AI Guide is temporarily unavailable. You can keep using Cullinos without it.",
      );
    }
    return (await res.json()) as GroqChatCompletion;
  }

  async transcribe(audio: Buffer, filename: string, mimeType: string): Promise<string> {
    const cfg = await this.getConfig();
    if (!cfg.apiKey) {
      throw new ServiceUnavailableException("GROQ_API_KEY is not configured.");
    }
    if (!cfg.voiceEnabled) {
      throw new ServiceUnavailableException("Voice transcription is disabled.");
    }
    const form = new FormData();
    form.append(
      "file",
      new Blob([new Uint8Array(audio)], { type: mimeType || "audio/webm" }),
      filename || "audio.webm",
    );
    form.append("model", "whisper-large-v3-turbo");
    form.append("response_format", "json");
    const res = await fetch(`${cfg.baseUrl}/audio/transcriptions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.apiKey}` },
      body: form,
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      this.logger.warn(`Groq STT HTTP ${res.status}: ${text.slice(0, 200)}`);
      throw new ServiceUnavailableException("Voice transcription failed.");
    }
    const json = (await res.json()) as { text?: string };
    return json.text?.trim() || "";
  }
}
