import { supabase, SUPABASE_URL } from "@/integrations/supabase/client";

/**
 * Verifica se o host atual é um ambiente de desenvolvimento local.
 */
export function isLocalDevHost(): boolean {
  if (typeof window === "undefined") return false;
  const hostname = window.location.hostname;
  return hostname === "localhost" || hostname === "127.0.0.1";
}

/**
 * Retorna a chave de API opcional salva pelo usuário no localStorage ou
 * a variável de ambiente de desenvolvimento local (VITE_GROQ_API_KEY).
 * Nenhuma chave secreta fica hardcoded no código fonte.
 */
export function getUserGroqApiKey(): string {
  try {
    const saved = localStorage.getItem("aviva_groq_key");
    if (saved && saved.trim().length > 10) {
      return saved.trim();
    }
    
    if (isLocalDevHost()) {
      const envKey = import.meta.env.VITE_GROQ_API_KEY;
      if (envKey && envKey.trim().length > 10) {
        return envKey.trim();
      }
    }
  } catch {
    // Ignora erros de acesso ao localStorage
  }
  
  return "";
}

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface AiChatOptions {
  messages: ChatMessage[];
  temperature?: number;
  maxTokens?: number;
  geminiApiKey?: string | null;
}

/**
 * Executa uma chamada de chat de IA utilizando uma estratégia de múltiplos tiers (fallback em cascata).
 */
export async function callAiChatWithFallback(options: AiChatOptions): Promise<string> {
  const { messages, temperature = 0.7, maxTokens = 2048, geminiApiKey } = options;
  const errors: string[] = [];

  // Tier 1: FreeLLMAPI local (apenas em desenvolvimento local)
  if (isLocalDevHost()) {
    try {
      const freeLlmUrl = import.meta.env.VITE_FREELLMAPI_URL || "http://127.0.0.1:3001/v1";
      const response = await fetch(`${freeLlmUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${import.meta.env.VITE_FREELLMAPI_KEY || "local-dev"}`,
        },
        body: JSON.stringify({
          model: "claude-sonnet-4-5",
          messages,
          temperature,
          max_tokens: maxTokens,
        }),
      });

      if (response.ok) {
        const data = await response.json();
        const content = data.choices?.[0]?.message?.content;
        if (content) return content;
      } else {
        errors.push(`Tier 1 (FreeLLMAPI): HTTP ${response.status}`);
      }
    } catch (err: unknown) {
      errors.push(`Tier 1 (FreeLLMAPI): ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // Tier 2: Supabase Edge Function (produção segura)
  try {
    const { data, error } = await supabase.functions.invoke("ai-assistant", {
      body: {
        action: "chat",
        messages,
        temperature,
        max_tokens: maxTokens,
      },
    });

    if (!error && data) {
      const resultText = data.content || data.result || data.text;
      if (typeof resultText === "string" && resultText.trim().length > 0) {
        return resultText;
      }
    } else if (error) {
      errors.push(`Tier 2 (Edge Function): ${error.message}`);
    }
  } catch (err: unknown) {
    errors.push(`Tier 2 (Edge Function): ${err instanceof Error ? err.message : String(err)}`);
  }

  // Tier 3: Chave Groq própria opcional (localStorage ou env local)
  const groqKey = getUserGroqApiKey();
  if (groqKey) {
    try {
      const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${groqKey}`,
        },
        body: JSON.stringify({
          model: "llama-3.3-70b-versatile",
          messages,
          temperature,
          max_tokens: maxTokens,
        }),
      });

      if (response.ok) {
        const data = await response.json();
        const content = data.choices?.[0]?.message?.content;
        if (content) return content;
      } else {
        errors.push(`Tier 3 (Groq API): HTTP ${response.status}`);
      }
    } catch (err: unknown) {
      errors.push(`Tier 3 (Groq API): ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // Tier 4: Chave Gemini fornecida opcionalmente
  if (geminiApiKey && geminiApiKey.trim().length > 10) {
    try {
      const geminiModel = "gemini-1.5-flash";
      const systemMsgs = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
      const formattedContents = messages
        .filter((m) => m.role !== "system")
        .map((m) => ({
          role: m.role === "assistant" ? "model" : "user",
          parts: [{ text: m.content }],
        }));

      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${geminiModel}:generateContent?key=${geminiApiKey.trim()}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...(systemMsgs ? { systemInstruction: { parts: [{ text: systemMsgs }] } } : {}),
            contents: formattedContents,
            generationConfig: {
              temperature,
              maxOutputTokens: maxTokens,
            },
          }),
        }
      );

      if (response.ok) {
        const data = await response.json();
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text) return text;
      } else {
        errors.push(`Tier 4 (Gemini API): HTTP ${response.status}`);
      }
    } catch (err: unknown) {
      errors.push(`Tier 4 (Gemini API): ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  throw new Error(
    `Falha em todas as tentativas de comunicação com a Inteligência Artificial. Detalhes: ${errors.join(" | ")}`
  );
}

/**
 * Transcreve arquivos de áudio utilizando estratégias de fallback (Edge Function autenticada e Groq Whisper).
 */
export async function transcribeAudioWithFallback(
  file: File | Blob,
  filename = "gravacao_assembleia.webm"
): Promise<string> {
  const errors: string[] = [];
  const supabaseUrl = SUPABASE_URL;

  // Tier 1: Supabase Edge Function autenticada (Produção segura)
  try {
    const sessionResponse = await supabase.auth.getSession();
    const session = sessionResponse.data?.session;

    if (session?.access_token) {
      const formData = new FormData();
      formData.append("file", file, filename);
      formData.append("action", "transcribe");

      const response = await fetch(`${supabaseUrl}/functions/v1/ai-assistant`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
        body: formData,
      });

      if (response.ok) {
        const data = await response.json();
        const transcription = data.text || data.transcription || data.content;
        if (typeof transcription === "string" && transcription.trim().length > 0) {
          return transcription;
        }
      } else {
        errors.push(`Tier 1 (Edge Function Transcribe): HTTP ${response.status}`);
      }
    } else {
      errors.push("Tier 1 (Edge Function Transcribe): Usuário não autenticado");
    }
  } catch (err: unknown) {
    errors.push(`Tier 1 (Edge Function Transcribe): ${err instanceof Error ? err.message : String(err)}`);
  }

  // Tier 2: Chave Groq própria opcional (whisper-large-v3-turbo)
  const groqKey = getUserGroqApiKey();
  if (groqKey) {
    try {
      const formData = new FormData();
      // Garante que o arquivo tenha o nome adequado para a API da Groq
      const audioFile = file instanceof File ? file : new File([file], filename, { type: file.type || "audio/webm" });
      formData.append("file", audioFile);
      formData.append("model", "whisper-large-v3-turbo");
      formData.append("language", "pt");
      formData.append("response_format", "json");

      const response = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${groqKey}`,
        },
        body: formData,
      });

      if (response.ok) {
        const data = await response.json();
        const text = data.text;
        if (typeof text === "string" && text.trim().length > 0) {
          return text;
        }
      } else {
        errors.push(`Tier 2 (Groq Whisper): HTTP ${response.status}`);
      }
    } catch (err: unknown) {
      errors.push(`Tier 2 (Groq Whisper): ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  throw new Error(
    "Não foi possível realizar a transcrição do áudio. É necessário configurar a chave Groq no servidor (Edge Function) ou nas configurações do navegador (chave pessoal Groq)."
  );
}
