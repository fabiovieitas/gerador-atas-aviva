import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Não autorizado" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;

    // Verifica o usuário autenticado via JWT
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: userError } = await userClient.auth.getUser();
    if (userError || !user) {
      return new Response(JSON.stringify({ error: "Não autorizado" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const contentType = req.headers.get("Content-Type") || "";

    // Tratamento de transcrição de áudio (multipart/form-data)
    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("file") as File | null;
      const language = (formData.get("language") as string) || "pt";
      const model = (formData.get("model") as string) || "whisper-large-v3-turbo";

      if (!file) {
        return new Response(JSON.stringify({ error: "Arquivo de áudio não fornecido" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const groqApiKey = Deno.env.get("GROQ_API_KEY");
      if (!groqApiKey) {
        return new Response(JSON.stringify({ error: "Chave de IA não configurada no servidor" }), {
          status: 503,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const audioBuffer = await file.arrayBuffer();
      const audioBlob = new Blob([audioBuffer], { type: file.type || "audio/wav" });

      const transcribeFormData = new FormData();
      transcribeFormData.append("file", audioBlob, file.name);
      transcribeFormData.append("model", model);
      transcribeFormData.append("language", language);

      const groqResponse = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${groqApiKey}`,
        },
        body: transcribeFormData,
      });

      if (!groqResponse.ok) {
        const errorText = await groqResponse.text();
        return new Response(JSON.stringify({ error: "Falha na transcrição", details: errorText }), {
          status: groqResponse.status,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const transcribeData = await groqResponse.json();
      return new Response(JSON.stringify(transcribeData), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Tratamento de chat (application/json)
    if (contentType.includes("application/json")) {
      const body = await req.json();
      const { action, messages, model, temperature, max_tokens } = body;

      if (action !== "chat") {
        return new Response(JSON.stringify({ error: "Ação inválida" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      if (!messages || !Array.isArray(messages) || messages.length === 0) {
        return new Response(JSON.stringify({ error: "Mensagens são obrigatórias" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const groqApiKey = Deno.env.get("GROQ_API_KEY");
      const lovableApiKey = Deno.env.get("LOVABLE_API_KEY");

      // Tenta usar Groq primeiro
      if (groqApiKey) {
        const groqModel = model || "qwen/qwen3.8-27b";
        const groqResponse = await fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${groqApiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: groqModel,
            messages: messages,
            temperature: temperature ?? 0.7,
            max_tokens: max_tokens ?? 2048,
          }),
        });

        if (groqResponse.ok) {
          const groqData = await groqResponse.json();
          const content = groqData.choices?.[0]?.message?.content || "";
          return new Response(JSON.stringify({ content }), {
            status: 200,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
        // Se Groq falhar, tenta Lovable
      }

      // Tenta usar Lovable como fallback
      if (lovableApiKey) {
        const lovableModel = "google/gemini-2.5-flash";
        const lovableResponse = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${lovableApiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: lovableModel,
            messages: messages,
            temperature: temperature ?? 0.7,
            max_tokens: max_tokens ?? 2048,
          }),
        });

        if (lovableResponse.ok) {
          const lovableData = await lovableResponse.json();
          const content = lovableData.choices?.[0]?.message?.content || "";
          return new Response(JSON.stringify({ content }), {
            status: 200,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
      }

      // Nenhuma chave configurada ou todas falharam
      return new Response(JSON.stringify({ error: "Nenhuma chave de IA configurada no servidor." }), {
        status: 503,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ error: "Tipo de conteúdo não suportado" }), {
      status: 415,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: "Erro interno" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
