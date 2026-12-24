"use server";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { db, schema } from "@/db";
import { asUser } from "@/lib/auth";
import { chatTurn, type ChatTurnResult } from "@/agent/chat";
import { dbChatStore, dbAiBlocked } from "@/agent/chat-db";
import { dbAgentData } from "@/agent/data";
import { openAiLlm } from "@/agent/llm";
import { consoleToolLogger } from "@/agent/log";


export async function sendChatMessage(text: string): Promise<ChatTurnResult> {
  return asUser(async () => {
    const res = await chatTurn(String(text ?? ""), { llm: openAiLlm(), data: dbAgentData, store: dbChatStore, aiBlocked: dbAiBlocked, log: consoleToolLogger(randomUUID().slice(0, 8)) });
    revalidatePath("/chat");
    return res;
  });
}

export async function clearChat() {
  return asUser(async () => {
    await db.delete(schema.chatMessages);
    revalidatePath("/chat");
  });
}
