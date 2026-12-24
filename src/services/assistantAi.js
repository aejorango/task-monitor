// src/services/assistantAi.js — the assistant's questions to the AI. Every one
// goes through services/ai.js like the rest of the app; the wording and the
// checking of the answers are the pure services/assistant.js.
import { askAI, askAIJson } from './ai';
import { preparePrompt, readEmail, readPrepared, rewritePrompt } from './assistant';

/** Read one task's whole history and come back with its next step, written. */
export async function prepareWork({ task, project, history, dossier, directory = [], me, now = new Date() }) {
  const { system, user } = preparePrompt({ dossier, people: directory.map((p) => p.name), me, now });
  const { data } = await askAIJson(system, user, { maxTokens: 4000, meta: { kind: 'assistant-prepare', taskId: task.id } });
  // Names went to the model; the addresses behind them never left the app.
  const item = readPrepared(data, { task, project, people: directory, dossier, history, now });
  if (!item) throw new Error('The AI did not return something you could approve. Please try again.');
  return item;
}

/** Change a draft as asked. Throws when nothing usable came back, so the old words stay. */
export async function rewriteDraft(item, instruction, dossier = '') {
  const { system, user } = rewritePrompt(item, instruction, dossier);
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
