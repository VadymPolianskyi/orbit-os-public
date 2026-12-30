// Files a tool receives: handed over by ChatGPT (openai/fileParams), as public https links, or as small
// base64 ones. Used by the big plans (toolsProjects.js) and by the goals (toolsApps.js).
const { z } = require('zod');
const { InputError, RawContent } = require('./lib');
const { fetchFile } = require('./fetchFile');

// Exactly the file object ChatGPT documents for _meta["openai/fileParams"].
const openAIFile = z.object({
  download_url: z.string(),
  file_id: z.string(),
  mime_type: z.string().optional(),
  file_name: z.string().optional(),
});
const FILE_INPUTS = {
  files: z.array(openAIFile).max(10).optional().describe('Files from the chat'),
  urls: z.array(z.string().max(4000)).max(10).optional(),
  inline: z.array(z.object({ name: z.string().min(1).max(200), base64: z.string().min(1) })).max(5).optional(),
};
const FILE_META = { 'openai/fileParams': ['files'] };

function nameOf(url, otherwise) {
  try {
    return decodeURIComponent(new URL(url).pathname.split('/').pop() || '').slice(0, 200) || otherwise;
  } catch {
    return otherwise;
  }
}

/** Refuses before anything is downloaded. */
function checkGiven({ files = [], urls = [], inline = [] }) {
  if (!files.length && !urls.length && !inline.length) throw new InputError('no files given: use files, urls or inline');
}

/** Stores them on sync-server as `personId`'s → what was saved and what failed. Throws when nothing was. */
async function saveFiles(backends, personId, app, { files = [], urls = [], inline = [] }, otherwise = 'image') {
  const fetchOne = backends.fetchFile || fetchFile;
  const jobs = [
    ...files.map((f) => ({ name: f.file_name || otherwise, get: () => fetchOne(f.download_url) })),
    ...urls.map((u) => ({ name: nameOf(u, otherwise), get: () => fetchOne(u) })),
    ...inline.map((f) => ({ name: f.name, get: async () => Buffer.from(f.base64, 'base64') })),
  ];
  const saved = [];
  const failed = [];
  for (const job of jobs) {
    try {
      saved.push({ ...(await backends.addFile(personId, app, await job.get())), name: job.name });
    } catch (err) {
      if (!(err instanceof InputError) && !err.status) throw err;
      failed.push({ name: job.name, error: err.message });
    }
  }
  if (!saved.length) throw new InputError(`nothing attached: ${failed.map((f) => `${f.name}: ${f.error}`).join('; ')}`);
  return { saved, failed };
}

/** One stored image as a tool answer, to look at it. */
async function showImage(backends, personId, app, { id, mime, ...about }) {
  if (!mime?.startsWith('image/')) throw new InputError(`"${about.name}" is not an image${mime ? ` (${mime})` : ''}`);
  const file = await backends.readFile(personId, app, id);
  // The stored type counts, not the one written next to it.
  if (!file.mime?.startsWith('image/')) throw new InputError(`"${about.name}" is not an image`);
  if (file.body.length > 5 * 1024 * 1024) throw new InputError('this image is too large to show here (over 5 MB); open it in the app');
  return new RawContent([
    { type: 'text', text: JSON.stringify(about) },
    { type: 'image', data: file.body.toString('base64'), mimeType: file.mime },
  ]);
}

module.exports = { FILE_INPUTS, FILE_META, checkGiven, saveFiles, showImage };
