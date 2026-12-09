export default async (request) => {
  const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "POST, OPTIONS"
  };

  if (request.method === "OPTIONS") {
    return new Response("", { status: 204, headers: corsHeaders });
  }

  if (request.method !== "POST") {
    return new Response(
      JSON.stringify({ error: "Backend is live! Send POST from the app." }),
      { status: 405, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  const rawKey =
    (typeof Netlify !== "undefined" && Netlify.env?.get("GEMINI_API_KEY")) ||
    process.env.GEMINI_API_KEY ||
    "";
  const apiKey = rawKey.trim();

  if (!apiKey) {
    return new Response(
      JSON.stringify({ error: "GEMINI_API_KEY is missing in Netlify environment variables." }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  try {
    const body = await request.json();
    const payload = {
      contents: Array.isArray(body.contents)
        ? body.contents
        : [{ role: "user", parts: [{ text: String(body.prompt || "Hello") }] }]
    };

    if (body.systemInstruction) {
      payload.systemInstruction =
        typeof body.systemInstruction === "string"
          ? { parts: [{ text: body.systemInstruction }] }
          : body.systemInstruction;
    }

    if (body.generationConfig) {
      payload.generationConfig = body.generationConfig;
    }

    const candidateModels = [
      "gemini-3.8-flash",
      "gemini-3.8-flash-lite",
      "gemini-3-flash-preview"
    ];

    let lastStatus = 500;
    let lastErr = "Gemini API request failed";

    const tryGenerate = async (modelName) => {
      const cleanName = modelName.replace(/^models\//, "");
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${cleanName}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        }
      );
      const data = await res.json().catch(() => ({}));
      return { res, data };
    };

    for (const model of candidateModels) {
      const { res, data } = await tryGenerate(model);
      if (res.ok) {
        return new Response(JSON.stringify(data), {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        });
      }
      lastStatus = res.status;
      lastErr = data?.error?.message || `HTTP ${res.status}`;
      if (res.status === 400 || res.status === 401 || res.status === 403) break;
    }

    // Auto-discover a live Flash model if all hardcoded names returned 404
    if (lastStatus === 404) {
      const listRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`
      );
      if (listRes.ok) {
        const listData = await listRes.json();
        const liveFlash = (listData.models || []).find(
          (m) =>
            m.name?.includes("flash") &&
            Array.isArray(m.supportedGenerationMethods) &&
            m.supportedGenerationMethods.includes("generateContent")
        );
        if (liveFlash) {
          const { res, data } = await tryGenerate(liveFlash.name);
          if (res.ok) {
            return new Response(JSON.stringify(data), {
              status: 200,
              headers: { ...corsHeaders, "Content-Type": "application/json" }
            });
          }
          lastStatus = res.status;
          lastErr = data?.error?.message || lastErr;
        }
      }
    }

    return new Response(JSON.stringify({ error: lastErr }), {
      status: lastStatus,
      headers: { ...corsHeaders, "Content-Type": "application/json" }
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err.message || "Function crash" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
};
