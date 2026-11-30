// Optional read-only assistant panel. Model text is inserted with textContent only.
const style = document.createElement('style');
style.textContent = `
  .assistant-toggle{position:fixed;right:22px;bottom:22px;z-index:40;min-height:46px;padding:0 18px;border:0;border-radius:999px;background:var(--ink,#171717);color:var(--cream,#fff);font:700 13px system-ui,sans-serif;cursor:pointer;box-shadow:0 10px 30px #0005}
  .assistant-dialog{width:min(540px,calc(100vw - 32px));max-height:min(80vh,720px);padding:0;border:1px solid var(--line,#333);border-radius:18px;background:var(--panel,#161616);color:var(--cream,#fff);box-shadow:0 24px 70px #0009}
  .assistant-dialog::backdrop{background:#0009}
  .assistant-head{display:flex;align-items:center;justify-content:space-between;padding:16px 20px;border-bottom:1px solid var(--line,#333)}
  .assistant-close{border:0;background:none;color:inherit;font-size:22px;cursor:pointer}
  .assistant-body{display:flex;flex-direction:column;gap:12px;padding:16px 20px 20px}
  .assistant-note{margin:0;color:var(--muted,#aaa);font:12px/1.4 system-ui,sans-serif}
  .assistant-log{display:flex;flex-direction:column;gap:10px;max-height:44vh;overflow:auto;padding-right:4px}
  .assistant-turn{padding:10px 12px;border-radius:12px;background:var(--panel-2,#222);font:13px/1.5 system-ui,sans-serif;white-space:pre-wrap;overflow-wrap:anywhere}
  .assistant-turn.you{background:var(--accent,#a85);color:#111}
  .assistant-actions{margin:6px 0 0;color:var(--muted,#aaa);font:11px system-ui,sans-serif}
  .assistant-form{display:flex;flex-direction:column;gap:8px}
  .assistant-form select,.assistant-form textarea{width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid var(--line,#333);border-radius:10px;background:var(--panel-2,#222);color:inherit;font:13px system-ui,sans-serif}
  .assistant-form button{align-self:flex-end;min-height:38px;padding:0 16px;border:0;border-radius:999px;background:var(--cream,#fff);color:#111;font:700 13px system-ui,sans-serif;cursor:pointer}
  .assistant-form button:disabled{opacity:.5;cursor:not-allowed}
`;
document.head.append(style);

const button = document.createElement('button');
button.type = 'button';
button.className = 'assistant-toggle';
button.textContent = 'Assistant';
button.setAttribute('aria-label', 'Open video assistant');

const dialog = document.createElement('dialog');
dialog.className = 'assistant-dialog';
dialog.innerHTML = `<div class="assistant-head"><strong>Video assistant</strong><button type="button" class="assistant-close" aria-label="Close">×</button></div>
  <div class="assistant-body">
    <p class="assistant-note">Read-only: it can inspect your projects, never render, approve, publish or spend.</p>
    <div class="assistant-log" aria-live="polite"></div>
    <form class="assistant-form">
      <select class="assistant-project" aria-label="Project"><option value="">No project selected</option></select>
      <textarea class="assistant-message" rows="3" maxlength="2000" placeholder="Ask about this project…" required></textarea>
      <button type="submit">Send</button>
    </form>
  </div>`;
document.body.append(button, dialog);

const log = dialog.querySelector('.assistant-log');
const form = dialog.querySelector('.assistant-form');
const select = dialog.querySelector('.assistant-project');
const input = dialog.querySelector('.assistant-message');
const send = form.querySelector('button');
const note = dialog.querySelector('.assistant-note');
let history = [], enabled = false;

function turn(role, text, actions) {
  const node = document.createElement('div');
  node.className = `assistant-turn ${role}`;
  node.textContent = text;
  if (Array.isArray(actions) && actions.length) {
    const line = document.createElement('p');
    line.className = 'assistant-actions';
    line.textContent = `Used: ${actions.map(action => action.label ?? action.tool).join(', ')}`;
    node.append(line);
  }
  log.append(node);
  log.scrollTop = log.scrollHeight;
}

async function loadProjects() {
  try {
    const response = await fetch('/api/projects');
    if (!response.ok) return;
    const projects = await response.json();
    for (const project of projects) {
      const name = typeof project === 'string' ? project : project?.name;
      if (typeof name !== 'string' || !/^[a-z0-9-]+$/.test(name)) continue;
      const option = document.createElement('option');
      option.value = name;
      option.textContent = (typeof project === 'object' && project.title) ? `${project.title} (${name})` : name;
      select.append(option);
    }
  } catch { /* the assistant simply works without a selected project */ }
}

button.addEventListener('click', () => dialog.showModal());
dialog.querySelector('.assistant-close').addEventListener('click', () => dialog.close());
dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });

form.addEventListener('submit', async event => {
  event.preventDefault();
  const message = input.value.trim();
  if (!message || !enabled) return;
  input.value = '';
  turn('you', message);
  send.disabled = true;
  try {
    const response = await fetch('/api/agent', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({message, project: select.value || undefined, history})});
    const data = await response.json();
    if (!response.ok) throw Error(data.error ?? `Assistant failed (${response.status}).`);
    turn('assistant', data.reply, data.actions);
    history.push({role: 'user', content: message}, {role: 'assistant', content: data.reply});
    history = history.slice(-12);
  } catch (error) {
    turn('assistant', error.message);
  } finally {
    send.disabled = false;
  }
});

try {
  const response = await fetch('/api/agent');
  const status = await response.json();
  enabled = Boolean(status.configured);
  note.textContent = enabled ? `Read-only: it can inspect your projects, never render, approve, publish or spend. (${status.provider}, ${status.model})` : 'Assistant is not configured on this server. Set CONTENTSKILLS_AGENT_API_KEY and CONTENTSKILLS_AGENT_FREE_TIER_ONLY=1 to enable it.';
  if (enabled) await loadProjects();
  else send.disabled = true;
} catch {
  note.textContent = 'Assistant status could not be loaded.';
  send.disabled = true;
}
