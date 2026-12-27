// The finance_project* tools: big plans with stages, costs, notes, checklists, links and files.
// Files can come three ways: handed over by ChatGPT (openai/fileParams), as public https links or
// base64, or posted to the address finance_project_upload_link gives.
const { z } = require('zod');
const { InputError, RawContent } = require('./lib');
const pr = require('./financeProjects');
const { fetchFile, MAX_BYTES } = require('./fetchFile');

const id = z.string().min(1).max(200);
const name = z.string().min(1).max(200);
const text = z.string().max(10_000);
const ym = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).describe('YYYY-MM');
const ymd = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/);
const brl = z.number().min(0).max(1_000_000_000);

const note = z.object({ title: name.optional(), text: text.min(1) });
const list = z.object({
  listId: id.optional().describe('Adds the items to this existing list'),
  name: name.optional(),
  kind: z.enum(['check', 'plain']).optional().describe('check (default): tasks to tick, they make the progress; plain: a bullet list'),
  items: z.array(z.object({ text: z.string().min(1).max(500), due: ymd.optional(), done: z.boolean().optional() })).max(200).optional(),
});
const link = z.object({ url: z.string().max(2000), title: name.optional() });
const content = { notes: z.array(note).max(50).optional(), lists: z.array(list).max(30).optional(), links: z.array(link).max(50).optional() };
const costFields = {
  month: ym.nullable().optional().describe('When it is paid, YYYY-MM; without it, spread over the stage\'s months'),
  place: name.nullable().optional().describe('Where it is bought or who is paid: shop, supplier, contractor'),
  sourceId: id.nullable().optional().describe('Where the money comes from (one of the plan\'s sources)'),
  sourceName: name.optional().describe('Instead of sourceId: a source by name, created if new'),
  note: text.nullable().optional(),
  settled: z.boolean().optional().describe('true: nothing more to pay, even if under the estimate'),
};
const cost = z.object({ name, estimateBRL: brl, ...costFields });
const stageFields = {
  start: ym.nullable().optional(),
  end: ym.nullable().optional().describe('Last month, inclusive'),
  status: z.enum(['planned', 'doing', 'done']).optional(),
  description: text.nullable().optional(),
};
const stage = z.object({ name, ...stageFields, costs: z.array(cost).max(100).optional(), ...content });

// Exactly the file object ChatGPT documents for _meta["openai/fileParams"].
const openAIFile = z.object({
  download_url: z.string(),
  file_id: z.string(),
  mime_type: z.string().optional(),
  file_name: z.string().optional(),
});

function registerProjects({ tool, READ, WRITE, canWrite, backends, person, readFinance, financeWrite, now, uploads }) {
  const month = () => now().ym;
  const ctx = () => ({ date: now().date, by: person.id });
  const IDEMPOTENT = { ...WRITE, idempotentHint: true };
  const DESTRUCTIVE = { ...WRITE, destructiveHint: true };

  tool(
    'finance_projects',
    {
      title: 'Finança: big plans',
      description:
        'The household\'s big plans (building a house, a renovation, a trip) as roadmaps. Without projectId: every plan with its dates, progress and money. ' +
        'With it: the whole plan: stages, costs (when, where, from which money source), payments, notes, lists, links, files, and money per month. Separate from the budget and from finance_plans (recurring bills). BRL.',
      inputSchema: { projectId: id.optional() },
      annotations: READ,
    },
    async (a) => pr.projectsView(await readFinance(), a, month())
  );
  tool(
    'finance_project_view_image',
    { title: 'Finança: look at a plan\'s image', description: 'Returns one image attached to a big plan, to look at it. fileId from finance_projects.', inputSchema: { projectId: id, fileId: id }, annotations: READ },
    async (a) => {
      const row = pr.findFile(await readFinance(), a);
      if (!row.mime.startsWith('image/')) throw new InputError(`"${row.name}" is a ${row.mime} file, not an image`);
      const { body, mime } = await backends.readFile(person.id, 'finance', row.id);
      if (body.length > 5 * 1024 * 1024) throw new InputError('this image is too large to show here (over 5 MB); open it in the app');
      return new RawContent([
        { type: 'text', text: JSON.stringify({ name: row.name, caption: row.caption }) },
        { type: 'image', data: body.toString('base64'), mimeType: mime },
      ]);
    }
  );

  if (!canWrite) return;

  tool(
    'finance_save_project',
    {
      title: 'Finança: add or edit a big plan',
      description:
        'Without projectId creates a big plan, with all its stages, costs, checklists, notes and links at once if given; with it changes only the fields given, and adds the stages, sources, notes, lists and links given. ' +
        'null clears an optional field. Agree the stages and amounts with the person first; say which amounts are your own guesses.',
      inputSchema: {
        projectId: id.optional(), name: name.optional(), icon: z.string().min(1).max(8).optional().describe('One emoji'), color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
        description: text.nullable().optional(), budgetBRL: brl.nullable().optional().describe('The most the whole plan may cost'),
        reservePct: z.number().min(0).max(100).nullable().optional().describe('Kept for surprises, % of what is still to pay'),
        coverFileId: id.nullable().optional(), archived: z.boolean().optional(),
        sources: z.array(z.object({ sourceId: id.optional(), name: name.optional(), amountBRL: brl.nullable().optional(), note: text.nullable().optional() })).max(30).optional().describe('Where the money comes from: savings, salary, a loan'),
        stages: z.array(stage).max(60).optional(), ...content,
      },
      annotations: WRITE,
    },
    async (a) => financeWrite((data) => pr.saveProject(data, a, ctx()))
  );
  tool(
    'finance_save_project_stage',
    {
      title: 'Finança: add or edit a plan\'s stage',
      description: 'A stage of a big plan: months, status, description. Without stageId creates it; with it changes only the fields given. The costs, notes, lists and links given are added. null clears.',
      inputSchema: { projectId: id, stageId: id.optional(), name: name.optional(), ...stageFields, costs: z.array(cost).max(100).optional(), ...content },
      annotations: WRITE,
    },
    async (a) => financeWrite((data) => pr.saveStage(data, a, ctx()))
  );
  tool(
    'finance_save_project_house',
    {
      title: 'Finança: the house drawing of a big plan',
      description:
        'For a plan that builds a house: says which stage builds each part, and the app draws the house going up month by month from the stages\' dates. ' +
        'Changes only the parts given; stageId null takes a part out. One stage can build several parts. Parts: land (plot, surveys), design, permits, site (earthworks), foundation, structure, walls, roof, windows (and doors), ' +
        'utilities (water, sewage, power), climate (air conditioning), veranda (and barbecue), finish (floors, paint), driveway, fence (and gates), furniture, garden, carport (and workshop), pool.',
      inputSchema: { projectId: id, parts: z.array(z.object({ part: z.enum(pr.HOUSE_PARTS), stageId: id.nullable() })).min(1).max(pr.HOUSE_PARTS.length) },
      annotations: IDEMPOTENT,
    },
    async (a) => financeWrite((data) => pr.saveHouse(data, a))
  );
  tool(
    'finance_save_project_cost',
    {
      title: 'Finança: add or edit a plan\'s cost',
      description: 'What a stage of a big plan will cost: estimate, month, place, money source. Without costId adds it to stageId; with costId changes only the fields given (another stageId moves it). Never enters the budget.',
      inputSchema: { projectId: id, stageId: id.optional(), costId: id.optional(), name: name.optional(), estimateBRL: brl.optional(), ...costFields },
      annotations: WRITE,
    },
    async (a) => financeWrite((data) => pr.saveCost(data, a))
  );
  tool(
    'finance_pay_project_cost',
    {
      title: 'Finança: log a payment in a big plan',
      description: 'Logs money really paid for a cost of a big plan (partial payments add up). Only in the plan: the budget is not touched. If the person also wants it in the month\'s budget, that is a separate finance_add_spending: ask.',
      inputSchema: { projectId: id, costId: id, amountBRL: z.number().positive().max(1_000_000_000), date: ymd.optional().describe('Default today'), sourceId: id.optional(), sourceName: name.optional(), note: text.optional(), settled: z.boolean().optional().describe('true: that was the last payment') },
      annotations: WRITE,
    },
    async (a) => financeWrite((data) => pr.payCost(data, a, ctx()))
  );
  tool(
    'finance_add_project_content',
    {
      title: 'Finança: add notes, lists, links to a big plan',
      description: 'Adds notes, checklists or bullet lists (or items to an existing list, with listId) and links, to a stage (stageId) or to the plan itself.',
      inputSchema: { projectId: id, stageId: id.optional(), ...content },
      annotations: WRITE,
    },
    async (a) => financeWrite((data) => pr.addContent(data, a, ctx()))
  );
  tool(
    'finance_update_project_item',
    {
      title: 'Finança: edit or tick an item of a big plan',
      description: 'Changes one note (title, text), list (name), list item (text, due, done: tick or untick), link (title, url) or file (name, caption). null clears.',
      inputSchema: {
        projectId: id, kind: z.enum(Object.keys(pr.EDITABLE)), id, title: name.nullable().optional(), text: text.optional(), name: name.optional(), url: z.string().max(2000).optional(),
        due: ymd.nullable().optional(), done: z.boolean().optional(), caption: z.string().max(500).nullable().optional(),
      },
      annotations: IDEMPOTENT,
    },
    async (a) => financeWrite((data) => pr.updateItem(data, a))
  );
  tool(
    'finance_delete_project_item',
    {
      title: 'Finança: delete from a big plan',
      description: 'Deletes a stage (with its costs, notes and files), cost, payment, note, list, list item, link, file, money source, or the whole plan (kind plan). Confirm first.',
      inputSchema: { projectId: id, kind: z.enum(['plan', 'stage', 'cost', 'payment', 'source', 'note', 'list', 'item', 'link', 'file']), id: id.optional().describe('Not needed for kind plan') },
      annotations: DESTRUCTIVE,
    },
    async (a) => {
      if (a.kind !== 'plan' && !a.id) throw new InputError('id is needed');
      const { fileIds, ...result } = await financeWrite((data) => pr.deleteItem(data, a));
      for (const f of fileIds) await backends.deleteFile(person.id, 'finance', f).catch(() => undefined); // the row is gone already
      return result;
    }
  );
  tool(
    'finance_project_attach_files',
    {
      title: 'Finança: attach images to a big plan',
      description:
        'Attaches images (JPEG, PNG, WebP, GIF) or PDFs, up to 15 MB each, to a stage of a big plan or to the plan itself. Pass files the person put in the chat in `files`; ' +
        'or `urls` with public https addresses of images; or small `inline` base64 files. For files on a computer with a shell use finance_project_upload_link.',
      inputSchema: {
        projectId: id, stageId: id.optional(), caption: z.string().max(500).optional(),
        files: z.array(openAIFile).max(10).optional().describe('Files from the chat'),
        urls: z.array(z.string().max(4000)).max(10).optional(),
        inline: z.array(z.object({ name, base64: z.string().min(1) })).max(5).optional(),
      },
      _meta: { 'openai/fileParams': ['files'] },
      annotations: { ...WRITE, openWorldHint: true },
    },
    async ({ files = [], urls = [], inline = [], caption, ...where }) => {
      if (!files.length && !urls.length && !inline.length) throw new InputError('no files given: use files, urls or inline');
      pr.holderOf(pr.findProject(await readFinance(), where.projectId), where.stageId); // before downloading anything
      const fetchOne = backends.fetchFile || fetchFile;
      const nameOf = (url) => decodeURIComponent(new URL(url).pathname.split('/').pop() || '').slice(0, 200) || 'image';
      const jobs = [
        ...files.map((f) => ({ name: f.file_name || 'image', get: () => fetchOne(f.download_url) })),
        ...urls.map((u) => ({ name: safeName(() => nameOf(u)), get: () => fetchOne(u) })),
        ...inline.map((f) => ({ name: f.name, get: async () => Buffer.from(f.base64, 'base64') })),
      ];
      const saved = [];
      const failed = [];
      for (const job of jobs) {
        try {
          saved.push({ ...(await backends.addFile(person.id, 'finance', await job.get())), name: job.name, caption });
        } catch (err) {
          if (!(err instanceof InputError) && !err.status) throw err;
          failed.push({ name: job.name, error: err.message });
        }
      }
      if (!saved.length) throw new InputError(`nothing attached: ${failed.map((f) => `${f.name}: ${f.error}`).join('; ')}`);
      const result = await financeWrite((data) => pr.addFiles(data, where, saved, ctx()));
      return failed.length ? { ...result, failed } : result;
    }
  );
  tool(
    'finance_project_upload_link',
    {
      title: 'Finança: upload address for a big plan',
      description: `A temporary address to attach files from a computer: POST each file's raw bytes to it (up to ${MAX_BYTES / 1024 / 1024} MB each). Works for 15 minutes and 10 files; whoever has it can add files to that plan, so don't share it.`,
      inputSchema: { projectId: id, stageId: id.optional() },
      annotations: WRITE,
    },
    async (a) => {
      pr.holderOf(pr.findProject(await readFinance(), a.projectId), a.stageId);
      const url = uploads.create({ personId: person.id, projectId: a.projectId, stageId: a.stageId });
      return { url, example: `curl --data-binary @photo.jpg -H "Content-Type: image/jpeg" "${url}?name=photo.jpg&caption=Front"` };
    }
  );
}

function safeName(fn) {
  try {
    return fn();
  } catch {
    return 'image';
  }
}

module.exports = { registerProjects };
