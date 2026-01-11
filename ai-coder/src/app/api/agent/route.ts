import { NextResponse } from "next/server";

const SUPPORTED_MODELS = new Set([
  "gpt-4o-mini",
  "gpt-4o",
  "gpt-4.1-mini",
  "o3-mini",
]);

type IncomingMessage = {
  role: "user" | "assistant" | "system";
  content: string;
};

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      apiKey?: string;
      model?: string;
      systemPrompt?: string;
      temperature?: number;
      messages?: IncomingMessage[];
    };

    if (!body.apiKey || !body.apiKey.trim()) {
      return NextResponse.json(
        { error: "Missing OpenAI API key." },
        { status: 400 },
      );
    }

    const model = SUPPORTED_MODELS.has(body.model ?? "")
      ? (body.model as string)
      : "gpt-4o-mini";

    const temperature =
      typeof body.temperature === "number"
        ? Math.min(1.5, Math.max(0, body.temperature))
        : 0.4;

    const messages = (body.messages ?? []).filter(
      (message): message is IncomingMessage =>
        typeof message?.role === "string" && typeof message?.content === "string",
    );

    const systemPrompt =
      typeof body.systemPrompt === "string" && body.systemPrompt.trim().length > 0
        ? body.systemPrompt
        : undefined;

    const augmentedMessages: IncomingMessage[] = systemPrompt
      ? [{ role: "system", content: systemPrompt }, ...messages]
      : messages;

    if (augmentedMessages.length === 0) {
      return NextResponse.json(
        { error: "You must provide at least one message." },
        { status: 400 },
      );
    }

    const openaiResponse = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${body.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature,
        messages: augmentedMessages,
      }),
    });

    if (!openaiResponse.ok) {
      const problem = await openaiResponse.json().catch(() => null);
      const errorMessage =
        problem?.error?.message ??
        problem?.error ??
        `OpenAI request failed with status ${openaiResponse.status}`;
      return NextResponse.json({ error: errorMessage }, { status: 500 });
    }

    const data = await openaiResponse.json();
    const choice = data?.choices?.[0]?.message;

    if (!choice) {
      return NextResponse.json(
        { error: "OpenAI returned an unexpected response." },
        { status: 500 },
      );
    }

    return NextResponse.json(
      {
        message: {
          role: choice.role ?? "assistant",
          content: choice.content ?? "",
        },
      },
      { status: 200 },
    );
  } catch (error) {
    console.error(error);
    return NextResponse.json(
      { error: "Something went wrong while generating a response." },
      { status: 500 },
    );
  }
}
