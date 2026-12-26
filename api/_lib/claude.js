// One question to the Claude API that's answered in a fixed JSON shape. Off until ANTHROPIC_API_KEY is set in Vercel.
const isConfigured = () => Boolean(process.env.ANTHROPIC_API_KEY);

async function askClaude({ what, model, system, content, schema, maxTokens = 8000 }) {
  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    signal: AbortSignal.timeout(50000),
    body: JSON.stringify({ model, max_tokens: maxTokens, ...(system ? { system } : {}), output_config: { format: { type: 'json_schema', schema } }, messages: [{ role: 'user', content }] })
  });
  if (!response.ok) throw new Error(`${what} failed (${response.status})`);
  const message = await response.json();
  if (message.stop_reason !== 'end_turn') throw new Error(`${what} stopped early`);
  return JSON.parse((message.content || []).filter(block => block.type === 'text').map(block => block.text).join(''));
}

module.exports = { askClaude, isConfigured };
