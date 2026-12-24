// src/services/assistantAi.js — the assistant's questions to the AI. Every one
// goes through services/ai.js like the rest of the app; the wording and the
// checking of the answers are the pure services/assistant.js.
import { askAI, askAIJson } from './ai';
import { generateClaudePromptFull } from './anthropic';
import { emailPrompt, normalizePicks, pickPrompt, readEmail, rewritePrompt } from './assistant';

/** Choose the day's work. Short on purpose: the drafts are written one by one after it. */
export async function pickWork(ctx) {
  const { system, user } = pickPrompt(ctx);
  const { data } = await askAIJson(system, user, { maxTokens: 1500, meta: { kind: 'assistant-plan' } });
  // Names went to the model; the addresses behind them never left the app.
  return normalizePicks(data, { ...ctx, people: ctx.directory || [] });
}

/** The words for one item: { subject, body }, or {} for a kind that needs none. */
export async function writeDraft(item, { task = null, project = null, me = '' } = {}) {
  if (item.kind === 'email') {
    const { system, user } = emailPrompt(item, { task, me });
    const { data } = await askAIJson(system, user, { maxTokens: 900, meta: { kind: 'assistant-email', taskId: item.taskId } });
    return readEmail(data) || {};
  }
  if (item.kind === 'document') {
    const out = await generateClaudePromptFull({
      task: task || { id: null, title: item.title, description: item.why },
      projectName: project?.name, projectDescription: project?.description,
      subtasks: (task?.subtasks || []).filter(Boolean),
    });
    // A stand-in answer is not a draft: leave it blank and let the pop-up say so.
    return out.degraded ? {} : { body: out.text };
  }
  return {};
}

/** Change a draft as asked. Throws when nothing usable came back, so the old words stay. */
export async function rewriteDraft(item, instruction) {
  const { system, user } = rewritePrompt(item, instruction);
  const meta = { kind: 'assistant-rewrite', taskId: item.taskId };
  if (item.kind === 'email') {
    const { data } = await askAIJson(system, user, { maxTokens: 1200, meta });
    const next = readEmail(data);
    if (!next) throw new Error('The AI did not return a message. Try saying it another way.');
    return { body: next.body, subject: next.subject || item.subject };
  }
  const out = await askAI(system, user, { maxTokens: 1600, meta });
  const body = String(out.text || '').trim();
  if (out.degraded || !body) {
    const e = new Error('The AI could not change it just now. Your text is as it was.');
    e.code = out.code;
    e.detail = out.operatorHint;
    throw e;
  }
  return { body };
}
