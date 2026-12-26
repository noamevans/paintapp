// One question to the Claude API that's answered in a fixed JSON shape. Off until ANTHROPIC_API_KEY is set in Vercel.
// Every request is counted with its price (ai-usage.js). `use` says what it's for: flyer, page or templates.
const { record, overBudget } = require('./ai-usage');

const isConfigured = () => Boolean(process.env.ANTHROPIC_API_KEY);

async function askClaude({ what, use, businessId, model, system, content, schema, maxTokens = 8000 }) {
  if (await overBudget()) throw new Error(`${what} stopped: this month's budget is used up`);
  const started = Date.now(), done = { use, businessId, model, status: 'failed' };
  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
      signal: AbortSignal.timeout(50000),
      body: JSON.stringify({ model, max_tokens: maxTokens, ...(system ? { system } : {}), output_config: { format: { type: 'json_schema', schema } }, messages: [{ role: 'user', content }] })
    });
    Object.assign(done, { http: response.status, headers: response.headers });
    if (!response.ok) {
      const { error } = await response.json().catch(() => ({}));
      if (error?.details?.error_code === 'enforced_spend_limit_reached' || /API usage limits/.test(error?.message || '')) done.status = 'spend-limit';
      else if (response.status === 429) done.status = 'rate-limit';
      throw new Error(`${what} failed (${response.status})`);
    }
    const message = await response.json();
    done.usage = message.usage;
    if (message.stop_reason !== 'end_turn') throw new Error(`${what} stopped early`);
    const answer = JSON.parse((message.content || []).filter(block => block.type === 'text').map(block => block.text).join(''));
    done.status = 'ok';
    return answer;
  } catch (err) {
    if (err.name === 'TimeoutError') done.status = 'timeout';
    throw err;
  } finally {
    await record({ ...done, ms: Date.now() - started });
  }
}

module.exports = { askClaude, isConfigured };
