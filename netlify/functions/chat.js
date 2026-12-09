export default async (request) => {
  if (request.method === "OPTIONS") {
    return new Response("", {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Allow-Methods": "POST, OPTIONS"
      }
    });
  }

  if (request.method !== "POST") {
    return new Response(JSON.stringify({ error: "Backend is live! Send POST from the app." }), {
      status: 405,
      headers: { "Content-Type": "application/json" }
    });
  }

  const apiKey = (typeof Netlify !== "undefined" && Netlify.env?.get("GEMINI_API_KEY")) || process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return new Response(JSON.stringify({ error: "GEMINI_API_KEY is missing in Netlify environment variables." }), {
      status: 500,
      headers: { "Content-Type": "application/json" }
    });
  }

  try {
    const { contents, systemInstruction, generationConfig } = await request.json();
    const payload = { contents };
    if (systemInstruction) payload.systemInstruction = systemInstruction;
    if (generationConfig) payload.generationConfig = generationConfig;

    const models = ["gemini-3.8-flash", "gemini-3.8-flash-lite", "gemini-3-flash-preview"];
    let lastStatus = 500;
    let lastErr = "Gemini API request failed";

    for (const model of models) {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        }
      );
      const data = await res.json();
      if (res.ok) {
        return new Response(JSON.stringify(data), {
          status: 200,
          headers: { "Content-Type": "application/json" }
        });
      }
      lastStatus = res.status;
      lastErr = data?.error?.message || `HTTP ${res.status}`;
    }

    return new Response(JSON.stringify({ error: lastErr }), {
      status: lastStatus,
      headers: { "Content-Type": "application/json" }
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message || "Function crash" }), {
      status: 500,
      headers: { "Content-Type": "application/json" }
    });
  }
};
