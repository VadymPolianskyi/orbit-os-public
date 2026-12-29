// The consent page shown after an Orbit sign-in, in the person's own language.
const TEXT = {
  en: {
    title: 'Connect to Orbit',
    lead: (client, name) => `<b>${client}</b> wants to access Orbit as <b>${name}</b>.`,
    reads: 'It will be able to read Finança, Investments, Saúde, Events, and the Fitness and Goals of everyone in the household.',
    goesTo: (host) => `Access goes to <b>${host}</b>. If you did not just start this yourself, press Cancel.`,
    write: 'Also allow it to make changes: log a spending, food or weight, mark habits and tasks.',
    allow: 'Allow',
    deny: 'Cancel',
  },
  pt: {
    title: 'Conectar ao Orbit',
    lead: (client, name) => `<b>${client}</b> quer acessar o Orbit como <b>${name}</b>.`,
    reads: 'Poderá ler Finança, Investimentos, Saúde, Eventos, e o Fitness e as Metas de todos da casa.',
    goesTo: (host) => `O acesso vai para <b>${host}</b>. Se não foi você que começou isto agora, toque em Cancelar.`,
    write: 'Permitir também fazer alterações: registrar gastos, refeições ou peso, marcar hábitos e tarefas.',
    allow: 'Permitir',
    deny: 'Cancelar',
  },
};

const escape = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function renderConsent({ pendingId, person, clientName, destination }) {
  const t = TEXT[person.lang] || TEXT.en;
  return `<!doctype html>
<html lang="${person.lang === 'pt' ? 'pt-BR' : 'en'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${t.title}</title>
<style>
  :root { color-scheme: light dark; }
  body { font-family: system-ui, sans-serif; margin: 0; min-height: 100vh; display: grid; place-items: center; background: #f1f5f9; color: #0f172a; }
  @media (prefers-color-scheme: dark) { body { background: #0f172a; color: #e2e8f0; } .card { background: #1e293b !important; } }
  .card { background: #fff; padding: 2rem; border-radius: 1rem; max-width: 26rem; box-shadow: 0 10px 30px rgb(0 0 0 / .12); }
  h1 { font-size: 1.25rem; margin: 0 0 1rem; }
  label { display: flex; gap: .6rem; align-items: flex-start; margin: 1.2rem 0; }
  .row { display: flex; gap: .75rem; justify-content: flex-end; }
  button { font: inherit; padding: .6rem 1.2rem; border-radius: .6rem; border: 0; cursor: pointer; }
  .allow { background: #4f46e5; color: #fff; }
  .deny { background: transparent; color: inherit; border: 1px solid #94a3b8; }
</style>
</head>
<body>
<form class="card" method="post" action="/oauth/consent">
  <h1>${t.title}</h1>
  <p>${t.lead(escape(clientName), escape(person.name))}</p>
  <p>${t.goesTo(escape(destination))}</p>
  <p>${t.reads}</p>
  <label><input type="checkbox" name="write" checked> <span>${t.write}</span></label>
  <input type="hidden" name="pending" value="${escape(pendingId)}">
  <div class="row">
    <button class="deny" name="decision" value="deny">${t.deny}</button>
    <button class="allow" name="decision" value="allow">${t.allow}</button>
  </div>
</form>
</body>
</html>`;
}

module.exports = { renderConsent };
