import { useEffect, useState } from 'react';
import { CheckCircle2, ExternalLink, Heart, KeyRound, Loader2, Search, XCircle, X } from 'lucide-react';
import { api } from '../api/client';
import { LearningPanel } from './LearningPanel';
import type { GeminiSettings, GeminiTestResult, SearchEngine } from '../types';
import { t } from '../i18n';

interface Props {
  onClose: () => void;
}

export function SettingsModal({ onClose }: Props) {
  const [settings, setSettings] = useState<GeminiSettings | null>(null);
  const [test, setTest] = useState<GeminiTestResult | null>(null);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [projectIdInput, setProjectIdInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [likesInput, setLikesInput] = useState('');
  const [dislikesInput, setDislikesInput] = useState('');
  const [savingPreferences, setSavingPreferences] = useState(false);
  const [preferencesSaved, setPreferencesSaved] = useState(false);

  const [openaiReady, setOpenaiReady] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    api
      .getSettings()
      .then((s) => {
        setSettings(s);
        setOpenaiReady(s.openaiConfigured !== false);
        setProjectIdInput(s.geminiProjectId ?? '');
        setLikesInput(s.preferences.likes);
        setDislikesInput(s.preferences.dislikes);
      })
      // Without this the modal stayed on "Carregando..." forever.
      .catch(() => setLoadFailed(true));
  }, []);

  const keyFromEnv = settings?.geminiApiKeySource === 'env';

  async function handleSave() {
    if (!apiKeyInput.trim() && !settings?.geminiApiKeySet) return;
    setSaving(true);
    setError(null);
    try {
      const result = await api.saveGeminiSettings({
        ...(apiKeyInput.trim() ? { geminiApiKey: apiKeyInput.trim() } : {}),
        geminiProjectId: projectIdInput.trim() || null,
      });
      setSettings(result);
      if (result.test) setTest(result.test);
      setApiKeyInput('');
    } catch {
      setError(t('settings.err.save'));
    } finally {
      setSaving(false);
    }
  }

  async function handleEngine(searchEngine: SearchEngine) {
    setError(null);
    try {
      setSettings(await api.saveGeminiSettings({ searchEngine }));
    } catch {
      setError(t('settings.err.save'));
    }
  }

  async function handleSavePreferences() {
    setSavingPreferences(true);
    setError(null);
    try {
      const result = await api.saveGeminiSettings({
        preferences: { likes: likesInput.trim(), dislikes: dislikesInput.trim() },
      });
      setSettings(result);
      setPreferencesSaved(true);
      setTimeout(() => setPreferencesSaved(false), 2000);
    } catch {
      setError(t('settings.err.savePrefs'));
    } finally {
      setSavingPreferences(false);
    }
  }

  async function handleTest() {
    setTesting(true);
    setError(null);
    try {
      const result = await api.testGeminiSettings();
      setSettings(result);
      setTest(result.test);
    } catch {
      setError(t('settings.err.test'));
    } finally {
      setTesting(false);
    }
  }

  async function handleRemove() {
    setSaving(true);
    setError(null);
    try {
      setSettings(await api.clearGeminiApiKey());
      setTest(null);
    } catch {
      setError(t('settings.err.remove'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50" onClick={onClose}>
      <div
        className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-xl max-w-lg w-full p-5 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <KeyRound size={18} className="text-indigo-600 dark:text-indigo-400" /> {t('settings.title')}
          </h2>
          <button onClick={onClose} aria-label={t('common.close')} className="text-slate-400 dark:text-slate-500 hover:text-slate-600 hover:dark:text-slate-300">
            <X size={18} />
          </button>
        </div>

        <p className="text-sm text-slate-500 dark:text-slate-400 mb-4">
          {t('settings.intro')}{' '}
          <a
            href="https://aistudio.google.com/app/apikey"
            target="_blank"
            rel="noreferrer"
            className="text-indigo-600 dark:text-indigo-400 hover:underline"
          >
            aistudio.google.com/app/apikey
          </a>
          .
        </p>

        {loadFailed ? (
          <p className="text-sm text-rose-600 dark:text-rose-400 py-4">
            {t('settings.loadFailed')}
          </p>
        ) : !settings ? (
          <div className="flex items-center gap-2 text-sm text-slate-400 dark:text-slate-500 py-4">
            <Loader2 size={16} className="animate-spin" /> {t('settings.loading')}
          </div>
        ) : (
          <div className="space-y-3">
            {settings.geminiApiKeySet && (
              <div className="flex items-center justify-between bg-slate-50 dark:bg-slate-800/50 text-slate-600 dark:text-slate-300 text-sm px-3 py-2 rounded-lg">
                <span>
                  {keyFromEnv ? t('settings.keyFromEnv') : t('settings.keySaved')}: {settings.geminiApiKeyPreview}
                </span>
                {/* An .env key always wins, so there's nothing here to remove. */}
                {!keyFromEnv && (
                  <button
                    onClick={handleRemove}
                    disabled={saving}
                    className="text-xs font-medium text-rose-600 dark:text-rose-400 underline hover:no-underline disabled:opacity-50"
                  >
                    {t('settings.remove')}
                  </button>
                )}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                {settings.geminiApiKeySet ? t('settings.replaceKey') : t('settings.apiKey')}
              </label>
              {keyFromEnv && (
                <p className="text-xs text-slate-400 dark:text-slate-500 mb-1">
                  {t('settings.envWins')}
                </p>
              )}
              <input
                type="password"
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder={t('settings.keyPlaceholder')}
                className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                {t('settings.projectId')}
              </label>
              <input
                value={projectIdInput}
                onChange={(e) => setProjectIdInput(e.target.value)}
                placeholder={t('settings.projectPlaceholder')}
                className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm dark:bg-slate-800 dark:text-slate-100"
              />
              <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
                {t('settings.projectHint')}
              </p>
            </div>

            {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}

            {test && (
              <div
                className={`text-sm px-3 py-2.5 rounded-lg ${
                  test.ok
                    ? 'bg-emerald-50 dark:bg-emerald-400/10 text-emerald-700 dark:text-emerald-400'
                    : 'bg-amber-50 dark:bg-amber-400/10 text-amber-700 dark:text-amber-400'
                }`}
              >
                <div className="flex items-start gap-2">
                  {test.ok ? (
                    <CheckCircle2 size={16} className="shrink-0 mt-0.5" />
                  ) : (
                    <XCircle size={16} className="shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-1.5">
                    <p>{test.message}</p>
                    {test.links.map((link) => (
                      <a
                        key={link.url}
                        href={link.url}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center gap-1 text-xs font-medium underline hover:no-underline"
                      >
                        <ExternalLink size={12} /> {link.label}
                      </a>
                    ))}
                  </div>
                </div>
              </div>
            )}

            <div className="flex justify-between items-center gap-2 pt-1">
              <button
                onClick={handleTest}
                disabled={testing || !settings.geminiApiKeySet}
                className="text-sm px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800/50 disabled:opacity-40 transition-colors flex items-center gap-1.5"
              >
                {testing && <Loader2 size={14} className="animate-spin" />} {t('settings.retest')}
              </button>
              <div className="flex gap-2">
                <button
                  onClick={onClose}
                  className="text-sm px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800/50 transition-colors"
                >
                  {t('common.close')}
                </button>
                <button
                  onClick={handleSave}
                  disabled={saving || (!apiKeyInput.trim() && !settings.geminiApiKeySet)}
                  className="text-sm px-4 py-2 rounded-lg bg-indigo-600 text-white font-medium hover:bg-indigo-700 disabled:opacity-50 transition-colors flex items-center gap-1.5"
                >
                  {saving && <Loader2 size={14} className="animate-spin" />} {t('common.save')}
                </button>
              </div>
            </div>

            <fieldset className="pt-4 mt-1 border-t border-slate-100 dark:border-slate-800 space-y-2">
              <legend className="sr-only">{t('settings.engine.title')}</legend>
              <h3 className="text-sm font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <Search size={14} className="text-indigo-500" /> {t('settings.engine.title')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t('settings.engine.hint')}</p>
              <div className="flex flex-wrap gap-2">
                {(['both', 'gemini', 'openai'] as const).map((engine) => (
                  <label
                    key={engine}
                    className={`cursor-pointer rounded-lg border px-3 py-1.5 text-sm ${
                      settings.searchEngine === engine
                        ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <input type="radio" name="search-engine" className="sr-only" checked={settings.searchEngine === engine} onChange={() => handleEngine(engine)} />
                    {t(`settings.engine.${engine}`)}
                  </label>
                ))}
              </div>
              {!openaiReady && settings.searchEngine !== 'gemini' && (
                <p className="text-xs text-amber-600 dark:text-amber-400">{t('settings.engine.noKey')}</p>
              )}
            </fieldset>

            <div className="pt-4 mt-1 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <h3 className="text-sm font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <Heart size={14} className="text-rose-500" /> {t('settings.prefs.title')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('settings.prefs.hint')}
              </p>

              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">{t('settings.prefs.likes')}</label>
                <textarea
                  value={likesInput}
                  onChange={(e) => setLikesInput(e.target.value)}
                  rows={2}
                  placeholder={t('settings.prefs.likesPlaceholder')}
                  className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm resize-none dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">{t('settings.prefs.dislikes')}</label>
                <textarea
                  value={dislikesInput}
                  onChange={(e) => setDislikesInput(e.target.value)}
                  rows={2}
                  placeholder={t('settings.prefs.dislikesPlaceholder')}
                  className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm resize-none dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <div className="flex justify-end">
                <button
                  onClick={handleSavePreferences}
                  disabled={savingPreferences}
                  className="text-sm px-4 py-2 rounded-lg bg-indigo-600 text-white font-medium hover:bg-indigo-700 disabled:opacity-50 transition-colors flex items-center gap-1.5"
                >
                  {savingPreferences && <Loader2 size={14} className="animate-spin" />}
                  {preferencesSaved ? t('settings.prefs.saved') : t('settings.prefs.save')}
                </button>
              </div>
            </div>

            <div className="pt-4 mt-1 border-t border-slate-100 dark:border-slate-800">
              <LearningPanel />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
